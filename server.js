const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),clean=require('./filter'),{WebSocketServer}=require('ws');
const DIR=process.env.DATA_DIR||path.join(__dirname,'data'),DB=path.join(DIR,'db.json');
fs.mkdirSync(path.join(DIR,'games'),{recursive:true});
const db=fs.existsSync(DB)?JSON.parse(fs.readFileSync(DB)):{users:{},sessions:{},games:{}};
db.pending||={};
const ADMIN='u_urielsandbox',ADMIN_PASSWORD=process.env.ADMIN_PASSWORD||'',rooms=new Map();
const isAdmin=k=>k===ADMIN&&!!db.users[k]?.admin,isMod=k=>isAdmin(k)||!!db.users[k]?.mod;
const role=k=>isAdmin(k)?'Admin':db.users[k].mod?'Moderator':'Player';
const image=(d,max)=>typeof d==='string'&&d.length<max&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(d)?d:fail('Use a smaller PNG or JPG picture');
const save=()=>{fs.writeFileSync(DB+'.tmp',JSON.stringify(db));fs.renameSync(DB+'.tmp',DB)};
const own=(o,k)=>Object.hasOwn(o,k)?o[k]:undefined,fail=(msg,code=400)=>{throw Object.assign(Error(msg),{code})};
const hash=(p,salt)=>crypto.scryptSync(p,salt,32).toString('hex'),tries=new Map();
const session=k=>{const t=crypto.randomBytes(24).toString('hex');db.sessions[t]=k;save();return{token:t}};
const read=req=>new Promise((ok,no)=>{let n=0;const a=[];req.on('data',d=>{n+=d.length;if(n>15e6){req.destroy();no(Error('File too big (10 MB max)'))}else a.push(d)});req.on('end',()=>{try{ok(JSON.parse(Buffer.concat(a)||'{}'))}catch{no(Error('Bad request'))}})});

async function api(req,url){
  const p=url.pathname,post=req.method==='POST',b=post?await read(req):{};
  if(post&&(p==='/api/signup'||p==='/api/login')){
    const ip=req.socket.remoteAddress,now=Date.now(),hits=(tries.get(ip)||[]).filter(t=>now-t<60000);
    if(hits.length>=30)fail('Too many tries, wait a minute',429);tries.set(ip,[...hits,now]);
    const name=String(b.name||''),pass=String(b.password||''),k='u_'+name.toLowerCase();
    if(p==='/api/signup'){
      if(!/^\w{3,20}$/.test(name)||clean(name)!==name)fail('Pick another name (3-20 letters, numbers, _)');
      if(pass.length<8||pass.length>100)fail('Password needs 8-100 characters');
      if(own(db.users,k))fail('Name is taken');
      if(k===ADMIN&&(!ADMIN_PASSWORD||pass!==ADMIN_PASSWORD))fail('This name is reserved for the owner');
      const salt=crypto.randomBytes(16).toString('hex');
      db.users[k]={name,salt,hash:hash(pass,salt),avatar:{},friends:[],requests:[],admin:k===ADMIN};save();return session(k);
    }
    const u=own(db.users,k);
    if(!u||hash(pass.slice(0,100),u.salt)!==u.hash)fail('Wrong name or password');
    if(k===ADMIN&&ADMIN_PASSWORD&&pass===ADMIN_PASSWORD)u.admin=true;
    return session(k);
  }
  const key=own(db.sessions,req.headers.authorization||''),me=key&&db.users[key];
  const file=p.match(/^\/api\/games\/(\w+)\/file$/);
  if(file){const g=own(db.games,file[1]);if(!g)fail('Not found',404);return{raw:fs.readFileSync(path.join(DIR,'games',file[1]))}}
  if(p==='/api/games'&&!post)return Object.entries(db.games).map(([id,g])=>({id,title:g.title,by:g.by,file:g.file,thumb:g.thumb||'',likes:Object.values(g.votes).filter(v=>v===1).length,dislikes:Object.values(g.votes).filter(v=>v===-1).length,mine:own(g.votes,key)||0}));
  if(!me)fail('Log in first',401);
  const queue=(type,data,game)=>{for(const[i,x]of Object.entries(db.pending))if(x.owner===key&&x.type===type&&x.game===game)delete db.pending[i];
    db.pending[crypto.randomBytes(6).toString('hex')]={type,data,game,owner:key}};
  if(p==='/api/users')return Object.entries(db.users).map(([k,u])=>({name:u.name,role:role(k),avatar:u.avatar,friend:me.friends.includes(k)}));
  if(p==='/api/pending'){if(!isMod(key))fail('Moderators only',403);return Object.entries(db.pending).map(([id,x])=>({id,type:x.type,data:x.data,by:db.users[x.owner].name,title:db.games[x.game]?.title||''}))}
  if(p==='/api/room'){
    const g=String(url.searchParams.get('game'));if(g!=='home'&&!own(db.games,g))fail('Game not found',404);
    const code=g.toUpperCase(),r=rooms.get('ueosandbox-'+code),host=!r||(!r.ws&&Date.now()-r.at>30000);
    if(host)rooms.set('ueosandbox-'+code,{at:Date.now()});return{code,host};
  }
  if(p==='/api/me')return{role:role(key),name:me.name,avatar:me.avatar,friends:me.friends.map(f=>db.users[f].name),requests:me.requests.map(f=>db.users[f].name)};
  if(!post)fail('Not found',404);
  if(p==='/api/avatar'){for(const part of['head','torso','larm','rarm','legs'])if(/^#[0-9a-f]{6}$/i.test(b[part]))me.avatar[part]=b[part];
    if(['default','sad','angry','shocked','female'].includes(b.face))me.avatar.face=b.face;
    if(['boy','girl'].includes(b.body))me.avatar.body=b.body;
    if(b.noclothes)me.avatar.shirt=me.avatar.pants=''}
  else if(p==='/api/clothes'){if(!['shirt','pants'].includes(b.type))fail('Bad type');queue(b.type,image(b.data,7e5),'')}
  else if(p==='/api/thumb'){const g=own(db.games,String(b.id));if(!g||g.by!==me.name)fail('Only the creator can set a thumbnail',403);queue('thumb',image(b.data,4e5),String(b.id))}
  else if(p==='/api/review'){
    if(!isMod(key))fail('Moderators only',403);const x=own(db.pending,String(b.id));if(!x)fail('Already reviewed',404);
    if(b.ok===true){if(x.type==='thumb'){if(db.games[x.game])db.games[x.game].thumb=x.data}else db.users[x.owner].avatar[x.type]=x.data}
    delete db.pending[b.id];
  }else if(p==='/api/mod'){
    if(!isAdmin(key))fail('Admin only',403);const u=own(db.users,'u_'+String(b.name||'').toLowerCase());if(!u)fail('No such player');u.mod=!!b.mod}
  else if(p==='/api/games'){
    const ext=String(b.file||'').toLowerCase().match(/\.(brk|rbxl|rbxlx)$/);
    if(!ext||typeof b.data!=='string'||!b.data)fail('Choose a .brk, .rbxl or .rbxlx file');
    if(Object.values(db.games).filter(g=>g.by===me.name).length>=20)fail('Limit is 20 games');
    const data=Buffer.from(b.data,'base64');if(data.length>10e6)fail('File too big (10 MB max)');
    const id=crypto.randomBytes(6).toString('hex');fs.writeFileSync(path.join(DIR,'games',id),data);
    db.games[id]={title:clean(String(b.title||'Untitled').slice(0,50)),by:me.name,file:'place'+ext[0],votes:{}};
  }else if(p==='/api/vote'){
    const g=own(db.games,String(b.id));if(!g)fail('Not found',404);
    if(b.vote===1||b.vote===-1)g.votes[key]=b.vote;else delete g.votes[key];
  }else if(p==='/api/friend'){
    const k='u_'+String(b.name||'').toLowerCase(),o=own(db.users,k);if(!o||k===key)fail('No such player');
    const drop=(a,v)=>a.filter(x=>x!==v);
    if(b.action==='remove'){me.friends=drop(me.friends,k);o.friends=drop(o.friends,key);me.requests=drop(me.requests,k)}
    else if(me.requests.includes(k)){me.requests=drop(me.requests,k);o.requests=drop(o.requests,key);me.friends.push(k);o.friends.push(key)}
    else if(!me.friends.includes(k)&&!o.requests.includes(key))o.requests.push(key);
  }else fail('Not found',404);
  save();return{ok:true};
}
const server=http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://x');
    if(url.pathname.startsWith('/api/')){
      const out=await api(req,url);
      res.writeHead(200,{'content-type':out.raw?'application/octet-stream':'application/json'});return res.end(out.raw||JSON.stringify(out));
    }
    const name=url.pathname==='/game.html'?'game.html':'index.html';
    res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end(fs.readFileSync(path.join(__dirname,'public',name)));
  }catch(e){if(!res.headersSent)res.writeHead(typeof e.code==='number'?e.code:400,{'content-type':'application/json'});res.end(JSON.stringify({error:e.message}))}
});
/* multiplayer: the server passes messages between players */
const socks=new Map(),wss=new WebSocketServer({server,path:'/ws',maxPayload:8e6});
wss.on('connection',(ws,req)=>{
  const q=new URL(req.url,'http://x').searchParams,id=String(q.get('id'));
  if(!own(db.sessions,q.get('token')||'')||!/^[\w-]{4,40}$/.test(id)||socks.has(id))return ws.close();
  if(id.startsWith('ueosandbox-'))rooms.set(id,{ws});socks.set(id,ws);ws.alive=true;ws.on('pong',()=>ws.alive=true);
  const peers=new Set(),send=(to,m)=>{const t=socks.get(to);if(t?.readyState===1)t.send(JSON.stringify(m))};
  ws.on('message',raw=>{let m;try{m=JSON.parse(raw)}catch{return}
    if(!m||!['hello','welcome','d','bye'].includes(m.k))return;peers.add(m.to);send(m.to,{from:id,k:m.k,s:m.s})});
  ws.on('error',()=>{});
  ws.on('close',()=>{socks.delete(id);if(rooms.get(id)?.ws===ws)rooms.delete(id);peers.forEach(to=>send(to,{from:id,k:'bye'}))});
});
setInterval(()=>wss.clients.forEach(ws=>{if(!ws.alive)return ws.terminate();ws.alive=false;ws.ping()}),30000);
server.listen(process.env.PORT||3000,()=>console.log('Open http://localhost:'+(process.env.PORT||3000)));

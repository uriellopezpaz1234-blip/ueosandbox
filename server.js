const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),clean=require('./filter'),{WebSocketServer}=require('ws');
const store=require('./store'),features=require('./features'),rbx=require('./rbx');
let db,dirty=false;
const save=()=>{dirty=true};
const ADMIN='u_urielsandbox',ADMIN_PASSWORD=process.env.ADMIN_PASSWORD||'',rooms=new Map();
const isAdmin=k=>k===ADMIN&&!!db.users[k]?.admin,isMod=k=>isAdmin(k)||!!db.users[k]?.mod;
const role=k=>isAdmin(k)?'Admin':db.users[k].mod?'Moderator':'Player';
const image=(d,max)=>typeof d==='string'&&d.length<max&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(d)?d:fail('Use a smaller PNG or JPG picture');
const own=(o,k)=>Object.hasOwn(o,k)?o[k]:undefined,fail=(msg,code=400)=>{throw Object.assign(Error(msg),{code})};
const hash=(p,salt)=>new Promise((ok,no)=>crypto.scrypt(p,salt,32,(e,k)=>e?no(e):ok(k.toString('hex'))));
const hits=new Map();setInterval(()=>hits.clear(),600000).unref();
function limit(key,max,ms){const now=Date.now();let h=hits.get(key);if(!h||now>h.end){if(hits.size>50000)hits.clear();hits.set(key,h={n:0,end:now+ms})}if(++h.n>max)fail('Too many requests, slow down',429)}
const session=k=>{for(const t of Object.keys(db.sessions).filter(t=>db.sessions[t]===k).slice(0,-4))delete db.sessions[t];const t=crypto.randomBytes(24).toString('hex');db.sessions[t]=k;save();return{token:t}};
const read=req=>new Promise((ok,no)=>{let n=0;const a=[];req.on('data',d=>{n+=d.length;if(n>(req.url==='/api/games'?1e7:req.url==='/api/shop'?6e6:8e5)){req.destroy();no(Error('File too big (10 MB max)'))}else a.push(d)});req.on('end',()=>{try{ok(JSON.parse(Buffer.concat(a)||'{}'))}catch{no(Error('Bad request'))}})});

const ipOf=req=>crypto.createHash('sha256').update(String(req.headers['cf-connecting-ip']||req.headers['true-client-ip']||String(req.headers['x-forwarded-for']||'').split(',')[0]||req.socket.remoteAddress)).digest('hex').slice(0,24);
/* bans never apply to the owner's admin account */
const checkBan=(k,ip)=>{if(isAdmin(k))return;const why=db.users[k]?.banned||db.bans[ip]?.reason;if(why)fail('You are banned: '+why,403)};
const seen=new Map();
async function api(req,url){
  const p=url.pathname,post=req.method==='POST',b=post?await read(req):{};
  if(post&&(p==='/api/signup'||p==='/api/login')){
    limit('auth '+ipOf(req),20,60000);
    const name=String(b.name||''),pass=String(b.password||''),k='u_'+name.toLowerCase();
    if(p==='/api/signup'){
      limit('signup '+ipOf(req),5,3600000);
      if(!/^\w{3,20}$/.test(name)||clean(name)!==name)fail('Pick another name (3-20 letters, numbers, _)');
      if(pass.length<8||pass.length>100)fail('Password needs 8-100 characters');
      if(own(db.users,k))fail('Name is taken');
      checkBan(k,ipOf(req));
      if(k===ADMIN&&(!ADMIN_PASSWORD||pass!==ADMIN_PASSWORD))fail('This name is reserved for the owner');
      const salt=crypto.randomBytes(16).toString('hex');
      db.users[k]={name,salt,hash:await hash(pass,salt),avatar:{},friends:[],requests:[],admin:k===ADMIN};save();return session(k);
    }
    const u=own(db.users,k);
    limit('login '+ipOf(req)+' '+k,8,600000);
    if(!u||await hash(pass.slice(0,100),u.salt)!==u.hash)fail('Wrong name or password');
    if(k===ADMIN&&ADMIN_PASSWORD&&pass===ADMIN_PASSWORD)u.admin=true;
    checkBan(k,ipOf(req));
    return session(k);
  }
  if(p==='/api/news'&&!post)return{...db.news.current,theme:db.news.theme?.name||'original'};
  const img=p.match(/^\/api\/img\/([a-f0-9]{12})$/);
  if(img){if(!own(db.items,img[1]))fail('Not found',404);const raw=await store.getFile('item_'+img[1]);return{raw,type:raw[0]===0x89?'image/png':raw[0]===0x67?'model/gltf-binary':'image/jpeg'}}
  if(post){const out=await features.open({p,b,db,save,fail,own,limit,ip:ipOf(req),hash});if(out)return out}
  const key=own(db.sessions,req.headers.authorization||''),me=key&&db.users[key];
  const file=p.match(/^\/api\/games\/(\w+)\/file$/);
  if(file){const g=own(db.games,file[1]);if(!g)fail('Not found',404);return{raw:await store.getFile(file[1])}}
  if(p==='/api/games'&&!post)return Object.entries(db.games).map(([id,g])=>({id,title:g.title,by:g.by,file:g.file,thumb:g.thumb||'',rejected:!!g.rejected,likes:Object.values(g.votes).filter(v=>v===1).length,dislikes:Object.values(g.votes).filter(v=>v===-1).length,mine:own(g.votes,key)||0}));
  if(!me)fail('Log in first',401);
  const queue=(type,data,game)=>{for(const[i,x]of Object.entries(db.pending))if(x.owner===key&&x.type===type&&x.game===game)delete db.pending[i];
    db.pending[crypto.randomBytes(6).toString('hex')]={type,data,game,owner:key}};
  checkBan(key,ipOf(req));
  if(me.ip!==ipOf(req)){me.ip=ipOf(req);save()}
  seen.set(key,Date.now());
  if(p==='/api/rbxmesh'){limit('rbx '+key,120,60000);const i=String(url.searchParams.get('id'));if(!/^\d{3,20}$/.test(i))fail('Bad asset id');return rbx(i)}
  const more=await features.member({p,post,b,db,save,fail,own,limit,key,me,isAdmin,isMod,clean,hash,store,
    queue:(type,data,game)=>{db.pending[crypto.randomBytes(6).toString('hex')]={type,data,game,owner:key}}});
  if(more!==false)return more;
  if(p==='/api/users')return Object.entries(db.users).map(([k,u])=>({name:u.name,role:role(k),banned:isMod(key)&&!!(u.banned||u.ipban),avatar:u.avatar,friend:me.friends.includes(k),online:Date.now()-(seen.get(k)||0)<120000}));
  if(p==='/api/pending'){if(!isMod(key))fail('Moderators only',403);return Object.entries(db.pending).map(([id,x])=>({id,type:x.type,data:x.data,by:db.users[x.owner].name,title:db.games[x.game]?.title||db.items[x.game]?.name||db.clubs[x.game]?.name||''}))}
  if(p==='/api/room'){
    const g=String(url.searchParams.get('game'));if(g!=='home'&&!own(db.games,g))fail('Game not found',404);
    const code=g.toUpperCase(),r=rooms.get('ueosandbox-'+code),host=!r||(!r.ws&&Date.now()-r.at>30000);
    if(host)rooms.set('ueosandbox-'+code,{at:Date.now(),user:key});return{code,host};
  }
  if(p==='/api/logout'){delete db.sessions[req.headers.authorization];save();return{ok:true}}
  if(p==='/api/me')return{bits:features.bits(me),hasEmail:!!me.email,warnings:me.warnings||[],role:role(key),name:me.name,avatar:me.avatar,friends:me.friends.map(f=>db.users[f].name),requests:me.requests.map(f=>db.users[f].name)};
  if(!post)fail('Not found',404);
  if(p==='/api/avatar'){for(const part of['head','torso','larm','rarm','legs'])if(/^#[0-9a-f]{6}$/i.test(b[part]))me.avatar[part]=b[part];
    if(b.hat==='none')delete me.avatar.hatImg;
    if(b.face&&b.face!==(me.avatar.face||'default'))delete me.avatar.faceImg;
    if(b.hat==='none'){delete me.avatar.hat;delete me.avatar.hatModel}
    if(['default','sad','angry','shocked','female'].includes(b.face))me.avatar.face=b.face;
    if(['boy','girl'].includes(b.body))me.avatar.body=b.body;
    if(b.noclothes){me.avatar.shirt=me.avatar.pants=me.avatar.tshirt='';delete me.avatar.faceImg;delete me.avatar.hatImg}}
  else if(p==='/api/thumb'){const g=own(db.games,String(b.id));if(!g||g.by!==me.name)fail('Only the creator can set a thumbnail',403);queue('thumb',image(b.data,4e5),String(b.id))}
  else if(p==='/api/review'){
    if(!isMod(key))fail('Moderators only',403);const x=own(db.pending,String(b.id));if(!x)fail('Already reviewed',404);
    if(x.type==='club'){if(b.ok===true&&db.clubs[x.game])db.clubs[x.game].icon=x.data}
    else if(x.type==='item'){const it=db.items[x.game];if(it){if(b.ok===true)it.ok=true;else{delete db.items[x.game];await store.removeFile('item_'+x.game)}}}
    else if(x.type==='thumb'){const g=db.games[x.game];if(g){if(b.ok===true){g.thumb=x.data;delete g.rejected}else{delete g.thumb;g.rejected=true}}}
    else if(b.ok===true)db.users[x.owner].avatar[x.type]=x.data;
    delete db.pending[b.id];
  }else if(p==='/api/delete'){
    const id=String(b.id),g=own(db.games,id);if(!g)fail('Not found',404);
    if(g.by!==me.name&&!isMod(key))fail('Not allowed',403);
    delete db.games[id];for(const[i,x]of Object.entries(db.pending))if(x.game===id)delete db.pending[i];await store.removeFile(id);
  }else if(p==='/api/news'){
    if(!isAdmin(key))fail('Admin only',403);const text=String(b.text||'').trim().slice(0,200);
    if(!text)delete db.news.current;else{if(!['warning','alert','important'].includes(b.level))fail('Bad type');db.news.current={level:b.level,text}}
  }else if(p==='/api/ack'){me.warnings=[]}
  else if(p==='/api/punish'){
    if(!(b.action==='warn'?isMod(key):isAdmin(key)))fail('Not allowed',403);
    const k='u_'+String(b.name||'').toLowerCase(),u=own(db.users,k);if(!u||isAdmin(k))fail('Cannot do that to this user');
    const reason=String(b.reason||'Breaking the rules').slice(0,200);
    if(b.action==='warn')u.warnings=[...(u.warnings||[]),reason].slice(-5);
    else if(b.action==='unban'){delete u.banned;if(u.ipban)delete db.bans[u.ipban];delete u.ipban}
    else{if(b.action==='ipban'){if(!u.ip)fail('No IP recorded for this user yet');db.bans[u.ip]={reason};u.ipban=u.ip}
      u.banned=reason;wss.clients.forEach(ws=>{if(ws.user===k)ws.close()})}
  }else if(p==='/api/mod'){
    if(!isAdmin(key))fail('Admin only',403);const u=own(db.users,'u_'+String(b.name||'').toLowerCase());if(!u)fail('No such player');u.mod=!!b.mod}
  else if(p==='/api/games'){
    const ext=String(b.file||'').toLowerCase().match(/\.(brk|rbxl|rbxlx)$/);
    if(!ext||typeof b.data!=='string'||!b.data)fail('Choose a .brk, .rbxl or .rbxlx file');
    if(Object.values(db.games).filter(g=>g.by===me.name).length>=20)fail('Limit is 20 games');
    const data=Buffer.from(b.data,'base64');if(data.length>7e6)fail('File too big (7 MB max)');
    const id=crypto.randomBytes(6).toString('hex');await store.putFile(id,data);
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
    res.setHeader('x-content-type-options','nosniff');res.setHeader('x-frame-options','DENY');res.setHeader('referrer-policy','no-referrer');
    res.setHeader('strict-transport-security','max-age=31536000');
    res.setHeader('content-security-policy',"default-src 'self';script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net;style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;font-src https://fonts.gstatic.com;img-src 'self' data: blob:;connect-src 'self' blob: data: https://api.ipapi.is;object-src 'none';base-uri 'none';form-action 'self';frame-ancestors 'none'");
    limit('all '+ipOf(req),600,60000);
    const url=new URL(req.url,'http://x');
    if(url.pathname.startsWith('/api/')){
      const out=await api(req,url);
      if(dirty){await store.save(db);dirty=false}
      res.writeHead(200,{'content-type':out.type||(out.raw?'application/octet-stream':'application/json')});return res.end(out.raw||JSON.stringify(out));
    }
    const name={'/':'index.html','/game.html':'game.html','/avatar.js':'avatar.js','/face.png':'face.png'}[url.pathname]||'index.html';
    res.writeHead(200,{'content-type':name.endsWith('.glb')?'model/gltf-binary':name.endsWith('.png')?'image/png':name.endsWith('.js')?'text/javascript':'text/html; charset=utf-8','cache-control':'no-cache'});res.end(fs.readFileSync(path.join(__dirname,'public',name)));
  }catch(e){if(!res.headersSent)res.writeHead(typeof e.code==='number'?e.code:400,{'content-type':'application/json'});res.end(JSON.stringify({error:e.message}))}
});
/* multiplayer: the server passes messages between players */
const socks=new Map(),wss=new WebSocketServer({server,path:'/ws',maxPayload:8e6});
wss.on('connection',(ws,req)=>{
  ws.on('error',()=>{});
  const q=new URL(req.url,'http://x').searchParams,id=String(q.get('id')),token=q.get('token')||'',ip=ipOf(req);
  const user=own(db.sessions,token),host=id.startsWith('ueosandbox-'),all=[...wss.clients];
  try{limit('ws '+ip,30,60000);if(!user)fail('login');checkBan(user,ip)}catch{return ws.close()}
  if(!/^[\w-]{4,40}$/.test(id)||socks.has(id)||all.filter(w=>w.ip===ip).length>=8||all.filter(w=>w.user===user).length>=3)return ws.close();
  if(host){const r=rooms.get(id);if(!r||r.ws||r.user!==user)return ws.close();rooms.set(id,{ws,user})}
  ws.ip=ip;ws.user=user;ws.peers=new Set();socks.set(id,ws);ws.alive=true;ws.on('pong',()=>ws.alive=true);
  const send=(to,m)=>{const t=socks.get(to);if(t?.readyState===1&&t.bufferedAmount<3e7)t.send(JSON.stringify(m))};
  let count=0,since=Date.now();
  ws.on('message',raw=>{
    const now=Date.now();if(now-since>1000){since=now;count=0}
    if(++count>(host?1500:120)||(!host&&raw.length>7e5))return ws.close();
    let m;try{m=JSON.parse(raw)}catch{return}
    if(!m||!['hello','welcome','d','bye'].includes(m.k))return;
    if(m.k==='hello'){const h=socks.get(m.to);if(host||!String(m.to).startsWith('ueosandbox-')||!h||h.peers.size>=30)return;ws.peers.add(m.to);h.peers.add(id)}
    if(ws.peers.has(m.to))send(m.to,{from:id,k:m.k,s:m.s})});
  ws.on('close',()=>{socks.delete(id);if(rooms.get(id)?.ws===ws)rooms.delete(id);ws.peers.forEach(to=>{socks.get(to)?.peers.delete(id);send(to,{from:id,k:'bye'})})});
});
setInterval(()=>wss.clients.forEach(ws=>{if(!ws.alive)return ws.terminate();ws.alive=false;ws.ping()}),30000);
store.load().then(async loaded=>{db=loaded;if(features.migrate(db))await store.save(db);server.requestTimeout=60000;server.headersTimeout=15000;server.maxConnections=1000;
server.listen(process.env.PORT||3000,()=>console.log('Open http://localhost:'+(process.env.PORT||3000)));}).catch(e=>{console.error('Could not start:',e.message);process.exit(1)});

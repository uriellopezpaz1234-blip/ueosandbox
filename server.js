const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),clean=require('./filter');
const DIR=process.env.DATA_DIR||path.join(__dirname,'data'),DB=path.join(DIR,'db.json');
fs.mkdirSync(path.join(DIR,'games'),{recursive:true});
const db=fs.existsSync(DB)?JSON.parse(fs.readFileSync(DB)):{users:{},sessions:{},games:{}};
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
      const salt=crypto.randomBytes(16).toString('hex');
      db.users[k]={name,salt,hash:hash(pass,salt),avatar:{},friends:[],requests:[]};return session(k);
    }
    const u=own(db.users,k);
    if(!u||hash(pass.slice(0,100),u.salt)!==u.hash)fail('Wrong name or password');
    return session(k);
  }
  const key=own(db.sessions,req.headers.authorization||''),me=key&&db.users[key];
  const file=p.match(/^\/api\/games\/(\w+)\/file$/);
  if(file){const g=own(db.games,file[1]);if(!g)fail('Not found',404);return{raw:fs.readFileSync(path.join(DIR,'games',file[1]))}}
  if(p==='/api/games'&&!post)return Object.entries(db.games).map(([id,g])=>({id,title:g.title,by:g.by,file:g.file,likes:Object.values(g.votes).filter(v=>v===1).length,dislikes:Object.values(g.votes).filter(v=>v===-1).length,mine:own(g.votes,key)||0}));
  if(!me)fail('Log in first',401);
  if(p==='/api/me')return{name:me.name,avatar:me.avatar,friends:me.friends.map(f=>db.users[f].name),requests:me.requests.map(f=>db.users[f].name)};
  if(!post)fail('Not found',404);
  if(p==='/api/avatar'){for(const part of['head','torso','larm','rarm','legs'])if(/^#[0-9a-f]{6}$/i.test(b[part]))me.avatar[part]=b[part]}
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
http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://x');
    if(url.pathname.startsWith('/api/')){
      const out=await api(req,url);
      res.writeHead(200,{'content-type':out.raw?'application/octet-stream':'application/json'});return res.end(out.raw||JSON.stringify(out));
    }
    const name=url.pathname==='/game.html'?'game.html':'index.html';
    res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end(fs.readFileSync(path.join(__dirname,'public',name)));
  }catch(e){if(!res.headersSent)res.writeHead(typeof e.code==='number'?e.code:400,{'content-type':'application/json'});res.end(JSON.stringify({error:e.message}))}
}).listen(process.env.PORT||3000,()=>console.log('Open http://localhost:'+(process.env.PORT||3000)));

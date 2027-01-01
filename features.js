/* forum, shop, email + password reset, themes */
const crypto=require('crypto');
const id=()=>crypto.randomBytes(6).toString('hex'),sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const MAIL=/^[^\s@<>,;]{1,64}@[^\s@<>,;]{1,100}\.[a-z]{2,}$/i,THEMES=['original','summer','halloween','christmas'],SHAPES=['cap','beanie','tophat','cowboy','wizard','party','crown'];
async function send(to,subject,text){
  if(!process.env.BREVO_API_KEY||!process.env.MAIL_FROM)return console.log('Email is not set up (BREVO_API_KEY, MAIL_FROM)');
  const r=await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',signal:AbortSignal.timeout(10000),headers:{'api-key':process.env.BREVO_API_KEY,'content-type':'application/json'},
    body:JSON.stringify({sender:{name:'UeosSandbox',email:process.env.MAIL_FROM},to:[{email:to}],subject,textContent:text})});
  if(!r.ok)console.log('Email failed:',r.status,(await r.text()).slice(0,200));
}
/* no login needed */
exports.open=async({p,b,db,save,fail,own,limit,ip,hash})=>{
  if(p==='/api/forgot'){
    limit('forgot '+ip,5,3600000);const k='u_'+String(b.name||'').toLowerCase(),u=own(db.users,k);limit('forgot '+k,3,3600000);
    if(u?.email&&u.email===String(b.email||'').trim().toLowerCase()){
      const code=String(crypto.randomInt(1e7,1e8));u.reset={hash:sha(code),end:Date.now()+9e5,tries:0};save();
      send(u.email,'Your UeosSandbox reset code',`Your code is ${code}. It works for 15 minutes. If you did not ask for it, ignore this email.`).catch(e=>console.log('Email failed:',e.message));
    }
    return{ok:true}; /* same answer either way, so nobody can fish for emails */
  }
  if(p==='/api/reset'){
    limit('reset '+ip,10,3600000);const k='u_'+String(b.name||'').toLowerCase(),u=own(db.users,k),pass=String(b.password||'');
    if(pass.length<8||pass.length>100)fail('Password needs 8-100 characters');
    const r=u?.reset;if(!r||r.end<Date.now()||r.tries>=5)fail('Wrong or expired code');
    r.tries++;save();if(sha(String(b.code||'').trim())!==r.hash)return{error:'Wrong or expired code'};
    u.hash=await hash(pass,u.salt);delete u.reset;for(const[t,v]of Object.entries(db.sessions))if(v===k)delete db.sessions[t];return{ok:true};
  }
};
/* one-time setup: hats are now bought with Bits, so everyone's hats come off */
const BUILTIN={cap:50,beanie:50,party:40,cowboy:100,tophat:150,wizard:200,crown:500};
exports.migrate=db=>{
  let changed=false;
  for(const u of Object.values(db.users))if(u.avatar.rig){ /* Humanoid was removed: back to Blocky (Original) */
    if(u.avatar.rig==='humanoid')Object.assign(u.avatar,{head:'#f5cd30',larm:'#f5cd30',rarm:'#f5cd30',torso:'#0d69ac',legs:'#4b974b',shirt:'',pants:''});
    delete u.avatar.rig;changed=true}
  if(db.news.hatsV2)return changed;
  Object.entries(BUILTIN).forEach(([shape,price],n)=>db.items['aaaa0000000'+n]={type:'hat',shape,name:shape,owner:'u_urielsandbox',ok:true,price});
  for(const u of Object.values(db.users)){delete u.avatar.hat;delete u.avatar.hatImg;u.owned=(u.owned||[]).filter(i=>db.items[i]?.type!=='hat')}
  db.news.hatsV2={done:true};return true;
};
exports.bits=u=>u.bits??100;
const wearHat=(u,i,x)=>{const a=u.avatar,url=`/api/img/${i}`;delete a.hatImg;delete a.hatModel;delete a.hatScale;delete a.hatY;
  if(x.model){a.hat='model';a.hatModel=url;a.hatScale=x.scale;a.hatY=x.y}else{a.hat=x.shape;if(x.img)a.hatImg=url}};
const num=(v,min,max,d)=>Number.isFinite(+v)&&v!==''?Math.min(max,Math.max(min,+v)):d;
/* logged in */
exports.member=async({p,post,b,db,save,fail,own,limit,key,me,isAdmin,isMod,clean,hash,store,queue})=>{
  const name=k=>db.users[k]?.name||'?';
  if(p==='/api/forum'){
    if(!post)return Object.entries(db.posts).sort((a,b)=>b[1].at-a[1].at).slice(0,50).map(([i,x])=>({id:i,title:x.title,text:x.text,by:x.by,at:x.at,feed:!x.title,replies:x.replies}));
    limit('post '+key,5,60000);const text=clean(String(b.text||'').trim().slice(0,1000));if(!text)fail('Write something first');
    if(b.to){const x=own(db.posts,String(b.to));if(!x)fail('Post not found',404);if(x.replies.length>=100)fail('This post is full');x.replies.push({by:me.name,text})}
    else{const title=clean(String(b.title||'').trim().slice(0,80));if(!title&&!b.feed)fail('Add a title');db.posts[id()]={title,text,by:me.name,at:Date.now(),replies:[]};
      for(const[i]of Object.entries(db.posts).sort((a,b)=>b[1].at-a[1].at).slice(300))delete db.posts[i]}
  }else if(p==='/api/forum/delete'){
    const x=own(db.posts,String(b.id));if(!x)fail('Post not found',404);if(x.by!==me.name&&!isMod(key))fail('Not allowed',403);delete db.posts[b.id];
  }else if(p==='/api/email'){
    limit('email '+key,6,600000);const mail=String(b.email||'').trim().toLowerCase();
    if(!MAIL.test(mail))fail('That email does not look right');
    if(await hash(String(b.password||'').slice(0,100),me.salt)!==me.hash)fail('Wrong password');
    me.email=mail;
  }else if(p==='/api/clubs'){
    if(!post)return Object.entries(db.clubs).map(([i,c])=>({id:i,name:c.name,about:c.about,icon:c.icon||'',by:name(c.owner),count:c.members.length,joined:c.members.includes(key),mine:c.owner===key,
      posts:c.members.includes(key)||isMod(key)?c.posts:[]}));
    limit('club '+key,15,60000);
    if(b.action==='create'){const n=clean(String(b.name||'').trim().slice(0,40));if(n.length<3)fail('Name needs 3 characters');
      if(Object.values(db.clubs).filter(c=>c.owner===key).length>=3)fail('You can own 3 clubs');
      if(Object.values(db.clubs).some(c=>c.name.toLowerCase()===n.toLowerCase()))fail('Name is taken');
      db.clubs[id()]={name:n,about:clean(String(b.about||'').slice(0,300)),owner:key,members:[key],posts:[]};
    }else{const c=own(db.clubs,String(b.id));if(!c)fail('Club not found',404);
      if(b.action==='join'){if(!c.members.includes(key))c.members.push(key)}
      else if(b.action==='leave'){if(c.owner===key)fail('Owners cannot leave; delete the club instead');c.members=c.members.filter(k=>k!==key)}
      else if(b.action==='post'){if(!c.members.includes(key))fail('Join first',403);const text=clean(String(b.text||'').trim().slice(0,300));if(!text)fail('Write something');c.posts=[{by:me.name,text},...c.posts].slice(0,30)}
      else if(b.action==='icon'){if(c.owner!==key)fail('Only the owner can set the icon',403);
        if(!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(String(b.data))||b.data.length>1.5e5)fail('Use a smaller PNG or JPG picture');
        for(const[i,x]of Object.entries(db.pending))if(x.type==='club'&&x.game===String(b.id))delete db.pending[i];queue('club',b.data,String(b.id))}
      else if(b.action==='delete'){if(c.owner!==key&&!isMod(key))fail('Not allowed',403);delete db.clubs[b.id]}
      else fail('Unknown action')}
  }else if(p==='/api/report'){
    limit('report '+key,10,3600000);const kind=String(b.kind),i=String(b.id);
    const target={user:()=>own(db.users,'u_'+i.toLowerCase())?.name,post:()=>{const x=own(db.posts,i);return x&&(x.title||x.text.slice(0,60))+' (by '+x.by+')'},game:()=>own(db.games,i)?.title,club:()=>own(db.clubs,i)?.name};
    const what=Object.hasOwn(target,kind)&&target[kind]();if(!what)fail('Nothing to report',404);
    if(Object.keys(db.reports).length>=500)fail('Too many open reports, try later');
    db.reports[id()]={kind,target:i,what,by:me.name,reason:clean(String(b.reason||'').trim().slice(0,200))||'No reason given',at:Date.now()};
  }else if(p==='/api/reports'){
    if(!isMod(key))fail('Moderators only',403);
    if(!post)return Object.entries(db.reports).map(([i,r])=>({id:i,...r}));
    delete db.reports[String(b.id)];
  }else if(p==='/api/daily'){
    if(Date.now()-(me.daily||0)<864e5)fail('Come back tomorrow for more Bits');me.daily=Date.now();me.bits=(me.bits??100)+50;
  }else if(p==='/api/give'){
    if(!isAdmin(key))fail('Admin only',403);const u=own(db.users,'u_'+String(b.name||'').toLowerCase());if(!u)fail('No such player');
    u.bits=Math.max(0,(u.bits??100)+Math.floor(num(b.amount,-1e6,1e6,0)));
  }else if(p==='/api/theme'){
    if(!isAdmin(key))fail('Admin only',403);if(!THEMES.includes(b.theme))fail('Unknown theme');db.news.theme={name:b.theme};
  }else if(p==='/api/shop'){
    if(!post)return Object.entries(db.items).filter(([,x])=>x.ok&&x.type!=='face').map(([i,x])=>({id:i,type:x.type,name:x.name,shape:x.shape,model:!!x.model,img:!!x.img,price:x.price||0,scale:x.scale||1,y:x.y||0,by:db.users[x.owner]?.name||'UeosSandbox',owned:(me.owned||[]).includes(i)||x.owner===key,mine:x.owner===key}));
    const type=String(b.type),admin=isAdmin(key);
    if(!(admin?['shirt','pants','tshirt','hat']:['shirt','pants','tshirt']).includes(type))fail(admin?'Bad item type':'Members can only upload shirts, pants and T-shirts',403);
    if(Object.values(db.items).filter(x=>x.owner===key).length>=(admin?200:15))fail('Upload limit reached');
    const model=type==='hat'&&String(b.data||'').startsWith('data:model/gltf-binary;base64,');
    const m=String(b.data||'').match(model?/^data:model\/gltf-binary;base64,([A-Za-z0-9+/=]+)$/:/^data:image\/(?:png|jpeg);base64,([A-Za-z0-9+/=]+)$/);
    if(!m||b.data.length>(model?5.6e6:7e5))fail(model?'Use a .glb file up to 4 MB':'Use a smaller PNG or JPG picture');
    const bytes=Buffer.from(m[1],'base64');if(model&&bytes.toString('latin1',0,4)!=='glTF')fail('That is not a .glb file');
    const i=id(),item={type,name:clean(String(b.name||type).trim().slice(0,40))||type,owner:key,ok:admin,price:admin?Math.floor(num(b.price,0,1e6,0)):0};
    if(model){item.model=true;item.scale=1;item.y=0}else{item.img=true;if(type==='hat')item.shape=SHAPES.includes(b.shape)?b.shape:'cap'}
    await store.putFile('item_'+i,bytes);db.items[i]=item;
    if(!admin)queue('item',`/api/img/${i}`,i);
  }else if(p==='/api/item'){
    const i=String(b.id),x=own(db.items,i);if(!x)fail('Item not found',404);
    if(b.action==='delete'){if(x.owner!==key&&!isMod(key))fail('Not allowed',403);delete db.items[i];await store.removeFile('item_'+i);
      for(const u of Object.values(db.users))for(const part of['shirt','pants','tshirt','faceImg','hatImg','hatModel'])if(u.avatar[part]===`/api/img/${i}`){delete u.avatar[part];if(part.startsWith('hat'))delete u.avatar.hat}}
    else if(b.action==='edit'){
      if(!isAdmin(key))fail('Admin only',403);x.name=clean(String(b.name||x.name).trim().slice(0,40))||x.name;x.price=Math.floor(num(b.price,0,1e6,x.price||0));
      if(x.model){x.scale=num(b.scale,.2,4,x.scale);x.y=num(b.y,-3,3,x.y);for(const u of Object.values(db.users))if(u.avatar.hatModel===`/api/img/${i}`)wearHat(u,i,x)}
    }else{
      if(!x.ok)fail('Not approved yet');const has=(me.owned||[]).includes(i)||x.owner===key;
      if(b.action==='buy'){if(has)fail('You already own it');const bits=me.bits??100;if(bits<(x.price||0))fail('Not enough Bits');me.bits=bits-(x.price||0);me.owned=[...(me.owned||[]),i]}
      else if(b.action==='wear'){if(!has)fail('Buy it first',403);const url=`/api/img/${i}`;if(x.type==='face')me.avatar.faceImg=url;else if(x.type==='hat')wearHat(me,i,x);else me.avatar[x.type]=url}
      else if(b.action==='unwear'){if(x.type==='hat')for(const k of['hat','hatImg','hatModel','hatScale','hatY'])delete me.avatar[k];else delete me.avatar[x.type==='face'?'faceImg':x.type]}
      else fail('Unknown action')}
  }else return false;
  save();return{ok:true};
};

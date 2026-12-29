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
/* logged in */
exports.member=async({p,post,b,db,save,fail,own,limit,key,me,isAdmin,isMod,clean,hash,store,queue})=>{
  const name=k=>db.users[k]?.name||'?';
  if(p==='/api/forum'){
    if(!post)return Object.entries(db.posts).sort((a,b)=>b[1].at-a[1].at).slice(0,50).map(([i,x])=>({id:i,title:x.title,text:x.text,by:x.by,replies:x.replies}));
    limit('post '+key,5,60000);const text=clean(String(b.text||'').trim().slice(0,1000));if(!text)fail('Write something first');
    if(b.to){const x=own(db.posts,String(b.to));if(!x)fail('Post not found',404);if(x.replies.length>=100)fail('This post is full');x.replies.push({by:me.name,text})}
    else{const title=clean(String(b.title||'').trim().slice(0,80));if(!title)fail('Add a title');db.posts[id()]={title,text,by:me.name,at:Date.now(),replies:[]};
      for(const[i]of Object.entries(db.posts).sort((a,b)=>b[1].at-a[1].at).slice(300))delete db.posts[i]}
  }else if(p==='/api/forum/delete'){
    const x=own(db.posts,String(b.id));if(!x)fail('Post not found',404);if(x.by!==me.name&&!isMod(key))fail('Not allowed',403);delete db.posts[b.id];
  }else if(p==='/api/email'){
    limit('email '+key,6,600000);const mail=String(b.email||'').trim().toLowerCase();
    if(!MAIL.test(mail))fail('That email does not look right');
    if(await hash(String(b.password||'').slice(0,100),me.salt)!==me.hash)fail('Wrong password');
    me.email=mail;
  }else if(p==='/api/theme'){
    if(!isAdmin(key))fail('Admin only',403);if(!THEMES.includes(b.theme))fail('Unknown theme');db.news.theme={name:b.theme};
  }else if(p==='/api/shop'){
    if(!post)return Object.entries(db.items).filter(([,x])=>x.ok).map(([i,x])=>({id:i,type:x.type,name:x.name,shape:x.shape,by:name(x.owner),owned:(me.owned||[]).includes(i),mine:x.owner===key}));
    const type=String(b.type),admin=isAdmin(key);
    if(!(admin?['shirt','pants','face','hat']:['shirt','pants']).includes(type))fail(admin?'Bad item type':'Members can only upload shirts and pants',403);
    if(Object.values(db.items).filter(x=>x.owner===key).length>=(admin?200:15))fail('Upload limit reached');
    const m=String(b.data||'').match(/^data:image\/(?:png|jpeg);base64,([A-Za-z0-9+/=]+)$/);if(!m||b.data.length>7e5)fail('Use a smaller PNG or JPG picture');
    const i=id(),item={type,name:clean(String(b.name||type).trim().slice(0,40))||type,owner:key,ok:admin};
    if(type==='hat')item.shape=SHAPES.includes(b.shape)?b.shape:'cap';
    await store.putFile('item_'+i,Buffer.from(m[1],'base64'));db.items[i]=item;
    if(!admin)queue('item',`/api/img/${i}`,i);
  }else if(p==='/api/item'){
    const i=String(b.id),x=own(db.items,i);if(!x)fail('Item not found',404);
    if(b.action==='delete'){if(x.owner!==key&&!isMod(key))fail('Not allowed',403);delete db.items[i];await store.removeFile('item_'+i);
      for(const u of Object.values(db.users))for(const part of['shirt','pants','faceImg','hatImg'])if(u.avatar[part]===`/api/img/${i}`)delete u.avatar[part]}
    else{if(!x.ok)fail('Not approved yet');me.owned=[...new Set([...(me.owned||[]),i])];
      if(b.action==='wear'){const url=`/api/img/${i}`;if(x.type==='face')me.avatar.faceImg=url;else if(x.type==='hat'){me.avatar.hat=x.shape;me.avatar.hatImg=url}else me.avatar[x.type]=url}}
  }else return false;
  save();return{ok:true};
};

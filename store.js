/* Data lives in Firebase Realtime Database when it is configured, otherwise in local files (for testing on your PC). */
const fs=require('fs'),path=require('path');
const KINDS=['users','sessions','games','pending','bans','news','posts','items','clubs','reports'],key=process.env.FIREBASE_SERVICE_ACCOUNT,url=process.env.FIREBASE_DB_URL;
const empty=()=>({users:{},sessions:{},games:{},pending:{},bans:{},news:{},posts:{},items:{},clubs:{},reports:{}});
if(key&&url){
  const {initializeApp,cert}=require('firebase-admin/app'),{getDatabase}=require('firebase-admin/database');
  initializeApp({credential:cert(JSON.parse(key)),databaseURL:url});
  const root=getDatabase().ref('ueos'),sent=new Map();let queue=Promise.resolve();
  module.exports={
    async load(){
      const db=empty();
      for(const kind of KINDS)for(const[id,json]of Object.entries((await root.child(kind).once('value')).val()||{})){db[kind][id]=JSON.parse(json);sent.set(kind+'/'+id,json)}
      console.log('Data loaded from Firebase');return db;
    },
    /* writes only the records that changed */
    save(db){
      const run=queue.then(async()=>{
        const changes={},now=new Map();
        for(const kind of KINDS)for(const[id,v]of Object.entries(db[kind])){const p=kind+'/'+id,json=JSON.stringify(v);now.set(p,json);if(sent.get(p)!==json)changes[p]=json}
        for(const p of sent.keys())if(!now.has(p))changes[p]=null;
        if(!Object.keys(changes).length)return;
        await root.update(changes);
        for(const[p,json]of Object.entries(changes))json===null?sent.delete(p):sent.set(p,json);
      });
      queue=run.catch(()=>{});return run;
    },
    removeFile:id=>root.child('files/'+id).set(null),
    putFile:(id,data)=>root.child('files/'+id).set(data.toString('base64')),
    async getFile(id){return Buffer.from((await root.child('files/'+id).once('value')).val()||'','base64')}
  };
}else{
  if(process.env.RENDER)throw Error('Set FIREBASE_SERVICE_ACCOUNT and FIREBASE_DB_URL in Render, or data would be lost');
  const DIR=process.env.DATA_DIR||path.join(__dirname,'data'),DB=path.join(DIR,'db.json');
  fs.mkdirSync(path.join(DIR,'games'),{recursive:true});
  module.exports={
    async load(){return Object.assign(empty(),fs.existsSync(DB)?JSON.parse(fs.readFileSync(DB)):{})},
    async save(db){fs.writeFileSync(DB+'.tmp',JSON.stringify(db));fs.renameSync(DB+'.tmp',DB)},
    async removeFile(id){fs.rmSync(path.join(DIR,'games',id),{force:true})},
    async putFile(id,data){fs.writeFileSync(path.join(DIR,'games',id),data)},
    async getFile(id){return fs.readFileSync(path.join(DIR,'games',id))}
  };
}

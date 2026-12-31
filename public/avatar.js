/* 3D avatars for the website (generated from the game) */
const avatarView=(()=>{
const clean=x=>x,tagTex=()=>null,scene={add(){}};
const renderer={capabilities:{getMaxAnisotropy:()=>1}};
function canvasTex(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);return new THREE.CanvasTexture(c)}
scene.background=canvasTex(4,256,g=>{const s=g.createLinearGradient(0,0,0,256);s.addColorStop(0,'#aefcff');s.addColorStop(.2,'#fffdd0');s.addColorStop(.3,'#9aa6b8');s.addColorStop(1,'#39445c');g.fillStyle=s;g.fillRect(0,0,4,256)});
scene.add(new THREE.HemisphereLight(0xffffff,0x777788,.6));
const sun=new THREE.DirectionalLight(0xffffff,.65);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
Object.assign(sun.shadow.camera,{left:-60,right:60,top:60,bottom:-60,far:300});scene.add(sun,sun.target);

/* ---------- players ---------- */
const defaults={head:'#ffffff',torso:'#0a08f5',larm:'#ffffff',rarm:'#ffffff',legs:'#ffffff'};
const imgs={};
function faceTex(col,face,url){
  if(url){const i=imgs[url]||(imgs[url]=Object.assign(new Image(),{src:url}));
    const draw=g=>{g.fillStyle=col;g.fillRect(0,0,128,128);if(i.complete&&i.width)g.drawImage(i,0,0,128,128)};const t=canvasTex(128,128,draw);
    if(!i.complete)i.addEventListener('load',()=>{draw(t.image.getContext('2d'));t.needsUpdate=true});return t}
  return canvasTex(128,128,g=>{
  g.fillStyle=col;g.fillRect(0,0,128,128);g.strokeStyle=g.fillStyle='#000';g.lineWidth=8;g.lineCap='round';
  const line=(...v)=>{g.beginPath();g.moveTo(v[0],v[1]);for(let i=2;i<v.length;i+=2)g.lineTo(v[i],v[i+1]);g.stroke()};
  if(face==='shocked'){for(const x of[40,88]){g.beginPath();g.arc(x,48,10,0,7);g.fill()}g.beginPath();g.arc(64,95,17,0,7);g.stroke();return}
  g.fillRect(36,34,9,34);g.fillRect(80,34,9,34);
  if(face==='sad')line(28,104,44,88,84,88,100,104);
  else if(face==='angry'){line(24,22,52,34);line(104,22,76,34);line(32,100,96,100)}
  else line(24,86,28,101,100,101,104,86);
  if(face==='female'){line(36,38,24,28);line(89,38,104,28);g.strokeStyle='#c2185b';line(44,101,64,108,84,101)}
})}
/* template rectangles in box face order: +x(left) -x(right) top bottom front back */
const UV={torso:[[361,74,64,128],[165,74,64,128],[231,8,128,64],[231,204,128,64],[231,74,128,128],[427,74,128,128]],
  rlimb:[[19,355,64,128],[151,355,64,128],[217,289,64,64],[217,485,64,64],[217,355,64,128],[85,355,64,128]],
  llimb:[[374,355,64,128],[506,355,64,128],[308,289,64,64],[308,485,64,64],[308,355,64,128],[440,355,64,128]]};
function skin(col,uv,urls){
  if(!urls.some(u=>u))return mat(col);
  return UV[uv].map(([x,y,w,h])=>{
    let t;const draw=g=>{g.fillStyle=col;g.fillRect(0,0,w,h);for(const u of urls){const i=u&&imgs[u];if(i?.complete&&i.width){const k=i.width/585,j=i.height/559;g.drawImage(i,x*k,y*j,w*k,h*j,0,0,w,h)}}};
    t=canvasTex(w,h,draw);
    for(const u of urls){if(!u)continue;if(!imgs[u]){imgs[u]=new Image();imgs[u].src=u}
      if(!imgs[u].complete)imgs[u].addEventListener('load',()=>{draw(t.image.getContext('2d'));t.needsUpdate=true})}
    return new THREE.MeshLambertMaterial({map:t})});
}
const mat=c=>new THREE.MeshLambertMaterial({color:c});
function makeAvatar(name,col){
  const g=new THREE.Group();
  const box=(w,h,d,x,y,m,to=g,geo=new THREE.BoxGeometry(w,h,d))=>{const b=new THREE.Mesh(geo,m);b.position.set(x,y,0);b.castShadow=b.receiveShadow=true;to.add(b)};
  const limb=(px,py,x,y,m)=>{const j=new THREE.Group();j.position.set(px,py,0);box(1,2,1,x,y,m,j);g.add(j);return j};
  const tg=new THREE.BoxGeometry(2,2,1,1,4,1);
  if(col.body==='girl'){const v=tg.attributes.position;for(let i=0;i<v.count;i++){const y=v.getY(i);v.setX(i,v.getX(i)*(y>.3?.96:y>-.3?.68:y>-.8?.8:.95))}tg.computeVertexNormals()}
  box(2,2,1,0,3,skin(col.torso,'torso',[col.pants,col.shirt]),g,tg);
  const limbs=[limb(-1,3.5,-.5,-.5,skin(col.rarm,'rlimb',[col.shirt])),limb(1,3.5,.5,-.5,skin(col.larm,'llimb',[col.shirt])),
    limb(-1,2,.5,-1,skin(col.legs,'rlimb',[col.pants])),limb(1,2,-.5,-1,skin(col.legs,'llimb',[col.pants]))];
  const h=mat(col.head),f=new THREE.MeshLambertMaterial({map:faceTex(col.head,col.face,col.faceImg)});
  box(1.4,1.4,1.4,0,4.7,[h,h,h,h,f,h]);
  const shape=new THREE.Shape([[0,0],[1.5,1.6],[4,2],[3.2,.9],[3.6,.4],[2.6,0],[2.9,-.6],[1.6,-.5],[1.5,-1.2]].map(v=>new THREE.Vector2(v[0],v[1])));
  const wings=[1,-1].map(d=>{const w=new THREE.Mesh(new THREE.ShapeGeometry(shape),new THREE.MeshLambertMaterial({color:'#f4f6ff',side:THREE.DoubleSide}));w.position.set(d*.2,3.4,-.6);w.scale.x=d;w.castShadow=true;w.visible=false;g.add(w);return w});
  const tag=new THREE.Mesh(new THREE.PlaneGeometry(8,3),new THREE.MeshBasicMaterial({map:tagTex(clean(name)),transparent:true,alphaTest:.1,depthWrite:false}));
  scene.add(g,tag);
  return{g,tag,name,col,limbs,wings,state:0};
}
function makeHat(kind,url){
  const g=new THREE.Group(),C=THREE.CylinderGeometry;
  const add=(geo,color,y,x=0,z=0)=>{const m=new THREE.Mesh(geo,new THREE.MeshPhongMaterial({color,shininess:25}));m.position.set(x,y,z);m.castShadow=true;g.add(m);return m};
  const dome=(r,color)=>add(new THREE.SphereGeometry(r,32,16,0,Math.PI*2,0,Math.PI/2),color,-.15);
  if(kind==='cap'){dome(1,'#d63a2f');add(new THREE.BoxGeometry(1.2,.12,.8),'#a82a22',-.1,0,1.15);add(new THREE.SphereGeometry(.13,12,8),'#ffffff',.86)}
  if(kind==='beanie'){dome(1,'#2f7d8c');add(new C(1.03,1.03,.3,32),'#1f5661',0);add(new THREE.SphereGeometry(.28,16,12),'#f2f2f2',.95)}
  if(kind==='tophat'){add(new C(1.25,1.25,.12,32),'#1c1c22',0);add(new C(.75,.72,1.3,32),'#1c1c22',.7);add(new C(.76,.75,.25,32),'#b32235',.2)}
  if(kind==='cowboy'){add(new C(1.55,1.4,.14,32),'#8a5a2b',0);add(new C(.6,.85,.85,32),'#9a6a35',.45);add(new C(.82,.84,.18,32),'#3b2413',.18)}
  if(kind==='wizard'){add(new C(1.35,1.35,.1,32),'#3b2f91',0);add(new THREE.ConeGeometry(.9,2.3,32),'#4a3bb5',1.15);add(new THREE.OctahedronGeometry(.22),'#ffd54a',.8,0,.66)}
  if(kind==='party'){add(new THREE.ConeGeometry(.6,1.6,32),'#ff5fa2',.8);add(new THREE.SphereGeometry(.2,12,8),'#ffe066',1.65)}
  if(kind==='crown'){add(new C(.85,.85,.45,32,1,true),'#ffc928',.2).material.side=THREE.DoubleSide;for(let i=0;i<8;i++){const a=i*Math.PI/4;add(new THREE.ConeGeometry(.18,.5,8),'#ffc928',.65,Math.sin(a)*.83,Math.cos(a)*.83)}add(new THREE.OctahedronGeometry(.17),'#e0245e',.22,0,.88)}
  if(url){const tex=new THREE.TextureLoader().load(url);g.traverse(m=>{if(m.isMesh){m.material.map=tex;m.material.color.set('#ffffff')}})}
  return g;
}
/* 3D model hats (.glb): sized to fit the head automatically */
const models={};
function modelHat(col,done){
  const holder=new THREE.Group();if(!THREE.GLTFLoader)return holder;
  models[col.hatModel]||=new Promise((ok,no)=>new THREE.GLTFLoader().load(col.hatModel,ok,undefined,no));
  models[col.hatModel].then(file=>{
    const m=file.scene.clone(true),box=new THREE.Box3().setFromObject(m),size=box.getSize(new THREE.Vector3()),mid=box.getCenter(new THREE.Vector3());
    const k=1.8*(col.hatScale||1)/(Math.max(size.x,size.z)||1);m.scale.multiplyScalar(k);
    m.position.set(m.position.x*k-mid.x*k,m.position.y*k-box.min.y*k-.25+(col.hatY||0),m.position.z*k-mid.z*k);
    m.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true});holder.add(m);done?.();
  }).catch(()=>{});
  return holder;
}
/* Humanoid (Alpha) rig: "Roblox-type body (HAT)" by aeo, CC BY 4.0. The six-part model replaces the blocks; limbs keep the same walk animation */
let rigFile=null;
function wrapClothes(o,mats,bb,V3){
  const src=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone(),P=src.attributes.position,N=src.attributes.normal;
  const nm=new THREE.Matrix3().getNormalMatrix(o.matrixWorld),size=bb.getSize(new V3()),faces=[[],[],[],[],[],[]],p=[new V3(),new V3(),new V3()];
  for(let i=0;i<P.count;i+=3){
    p.forEach((v,j)=>v.fromBufferAttribute(P,i+j).applyMatrix4(o.matrixWorld));
    const n=new V3().subVectors(p[1],p[0]).cross(new V3().subVectors(p[2],p[0])),x=Math.abs(n.x),y=Math.abs(n.y),z=Math.abs(n.z);
    const f=x>=y&&x>=z?(n.x>0?0:1):y>=z?(n.y>0?2:3):(n.z>0?4:5);
    p.forEach((v,j)=>{const a=(v.x-bb.min.x)/size.x,b=(v.y-bb.min.y)/size.y,c=(v.z-bb.min.z)/size.z;
      const uv=[[1-c,b],[c,b],[a,1-c],[a,c],[a,b],[1-a,b]][f],q=i+j;
      faces[f].push([P.getX(q),P.getY(q),P.getZ(q),N.getX(q),N.getY(q),N.getZ(q),...uv])});
  }
  const geo=new THREE.BufferGeometry(),all=faces.flat(),part=(from,len)=>new THREE.BufferAttribute(new Float32Array(all.flatMap(v=>v.slice(from,from+len))),len);
  geo.setAttribute('position',part(0,3));geo.setAttribute('normal',part(3,3));geo.setAttribute('uv',part(6,2));
  let start=0;faces.forEach((list,f)=>{geo.addGroup(start,list.length,f);start+=list.length});
  o.geometry=geo;o.material=mats;
}
function humanoid(a,col,done){
  if(!THREE.GLTFLoader)return;
  const old=[];a.g.traverse(o=>{if(o.isMesh){o.visible=false;old.push(o)}});
  rigFile||=new Promise((ok,no)=>new THREE.GLTFLoader().load('/humanoid.glb',ok,undefined,no));
  rigFile.then(file=>{
    const m=file.scene.clone(true),V3=THREE.Vector3;m.updateMatrixWorld(true);
    const box=new THREE.Box3().setFromObject(m),mid=box.getCenter(new V3()),k=5.4/box.getSize(new V3()).y;
    m.scale.multiplyScalar(k);m.position.set(-mid.x*k,-box.min.y*k,-mid.z*k);
    const spot=a.g.position.clone(),turn=a.g.rotation.clone(),poses=a.limbs.map(j=>j.rotation.clone());
    a.g.position.set(0,0,0);a.g.rotation.set(0,0,0);a.limbs.forEach(j=>j.rotation.set(0,0,0));
    a.limbs[0].position.y=a.limbs[1].position.y=3.75;
    a.g.add(m);a.g.updateMatrixWorld(true);
    const parts=[];m.traverse(o=>{if(o.isMesh)parts.push(o)});
    const kind=new Map(parts.map(o=>{const c=new THREE.Box3().setFromObject(o).getCenter(new V3());return[o,c.y>4.2&&Math.abs(c.x)<.7?'head':Math.abs(c.x)>1.1?(c.x<0?0:1):c.y<2.1?(c.x<0?2:3):'torso']}));
    for(const o of parts){
      const at=kind.get(o),limb=typeof at==='number'?at:-1;
      const part=limb===0?'rarm':limb===1?'larm':limb>1?'legs':at;
      o.material=new THREE.MeshLambertMaterial({color:col[part]});o.castShadow=o.receiveShadow=true;
      const isTrunk=at==='torso',arm=limb===0||limb===1,shirt=col.shirt,pants=col.pants;
      if(isTrunk&&(shirt||pants))wrapClothes(o,skin(col.torso,'torso',[pants,shirt]),new THREE.Box3().setFromObject(o),V3);
      else if(limb>=0&&(arm?shirt:pants))wrapClothes(o,skin(col[part],limb===0||limb===2?'rlimb':'llimb',[arm?shirt:pants]),new THREE.Box3().setFromObject(o),V3);
      if(part==='head'){
        const geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();o.geometry=geo;
        const bb=new THREE.Box3().setFromObject(o),sz=bb.getSize(new V3()),pos=geo.attributes.position,uv=new Float32Array(pos.count*2),nm=new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
        const p=[new V3(),new V3(),new V3()];
        for(let i=0;i<pos.count;i+=3){
          p.forEach((v,j)=>v.fromBufferAttribute(pos,i+j).applyMatrix4(o.matrixWorld));
          const front=new V3().subVectors(p[1],p[0]).cross(new V3().subVectors(p[2],p[0])).normalize().z>.5;
          p.forEach((v,j)=>uv.set(front?[(v.x-(bb.min.x+bb.max.x)/2)/(sz.x*.68)+.5,(v.y-bb.min.y-sz.y*.53)/(sz.y*.68)+.5]:[.02,.02],(i+j)*2));
        }
        geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));
        o.material=new THREE.MeshLambertMaterial({map:faceTex(col.head,col.face,col.faceImg)});
        a.g.children.filter(c=>c.userData.hat).forEach(h=>{h.scale.setScalar(sz.x/1.4*.74);h.position.y=bb.max.y-.12});
      }
      if(limb>=0)a.limbs[limb].attach(o);
    }
    a.g.position.copy(spot);a.g.rotation.copy(turn);a.limbs.forEach((j,i)=>j.rotation.copy(poses[i]));done?.();
  }).catch(()=>old.forEach(o=>o.visible=true));
}

let gl=null,stage,cam;
function setup(){
  gl=new THREE.WebGLRenderer({antialias:true,alpha:true});stage=new THREE.Scene();cam=new THREE.PerspectiveCamera(30,.8,.1,100);
  cam.position.set(0,4.6,16);cam.lookAt(0,3.6,0);stage.add(new THREE.HemisphereLight('#ffffff','#556677',.62));
  const sun=new THREE.DirectionalLight('#fff4e0',.42);sun.position.set(4,8,10);stage.add(sun);
}
return function(col,w,h){
  const out=document.createElement('canvas');out.width=w*2;out.height=h*2;out.style.cssText=`width:${w}px;height:${h}px;cursor:grab;touch-action:none;display:block;background:linear-gradient(#cfe2f7,#8fa9c8);border-radius:4px`;
  if(!window.THREE)return out;
  try{if(!gl)setup()}catch{return out}
  col={head:'#ffffff',torso:'#0a08f5',larm:'#ffffff',rarm:'#ffffff',legs:'#ffffff',...col};
  const a=makeAvatar('',col);
  if(col.rig==='humanoid')humanoid(a,col,()=>draw());
  if(col.hat&&col.hat!=='none'){const hat=col.hatModel?modelHat(col,()=>draw()):makeHat(col.hat,col.hatImg);hat.position.y=5.4;hat.userData.hat=true;a.g.add(hat)}
  a.g.rotation.y=.45;const g2=out.getContext('2d');
  function draw(){stage.add(a.g);gl.setSize(w*2,h*2,false);cam.aspect=w/h;cam.updateProjectionMatrix();gl.render(stage,cam);g2.clearRect(0,0,w*2,h*2);g2.drawImage(gl.domElement,0,0);stage.remove(a.g)}
  draw();setTimeout(draw,300);setTimeout(draw,1500);
  let x=null;out.onpointerdown=e=>{x=e.clientX;out.setPointerCapture(e.pointerId)};out.onpointerup=()=>x=null;
  out.onpointermove=e=>{if(x!==null){a.g.rotation.y+=(e.clientX-x)*.02;x=e.clientX;draw()}};
  return out;
};
})();

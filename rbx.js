/* fetches one Roblox mesh or texture with the owner's Open Cloud key (ROBLOX_API_KEY) */
const cache=new Map();let held=0;
const kind=b=>b.toString('latin1',0,8)==='version '?'application/octet-stream':b[0]===0x89&&b[1]===0x50?'image/png':b[0]===0xff&&b[1]===0xd8?'image/jpeg':'';
async function asset(id){
  const r=await fetch('https://apis.roblox.com/asset-delivery-api/v1/assetId/'+id,{headers:{'x-api-key':process.env.ROBLOX_API_KEY},signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Object.assign(Error('Roblox refused asset '+id+' ('+r.status+')'),{code:502});
  const url=new URL((await r.json()).location||'x:');
  if(url.protocol!=='https:'||!url.hostname.endsWith('.rbxcdn.com'))throw Error('Asset not available');
  const res=await fetch(url,{signal:AbortSignal.timeout(15000)});
  if(!res.ok||+res.headers.get('content-length')>4e6)throw Error('Asset too big or missing');
  const b=Buffer.from(await res.arrayBuffer());if(b.length>8e6)throw Error('Asset too big');return b;
}
module.exports=async id=>{
  if(!process.env.ROBLOX_API_KEY)throw Object.assign(Error('Mesh loading is not set up (ROBLOX_API_KEY)'),{code:503});
  if(cache.has(id))return cache.get(id);
  let b=await asset(id);
  /* a decal points at its picture */
  if(b.toString('latin1',0,7)==='<roblox'){const m=b.toString('latin1').match(/<url>[^<]*?(\d{4,})<\/url>/);if(m)b=await asset(m[1])}
  const type=kind(b);if(!type)throw Error('Not a mesh or picture');
  const out={raw:b,type};held+=b.length;cache.set(id,out);
  for(const[k,v]of cache){if(held<4e7)break;cache.delete(k);held-=v.raw.length}
  return out;
};

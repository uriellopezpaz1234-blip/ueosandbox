const clean=(()=>{
  const map={'0':'o','1':'i','!':'i','|':'i','3':'e','4':'a','@':'a','5':'s','$':'s','7':'t','+':'t','8':'b','9':'g','6':'g','а':'a','е':'e','о':'o','с':'c','р':'p','х':'x','у':'y','і':'i','к':'k','ѕ':'s','α':'a','ο':'o','ι':'i'};
  /* each letter may repeat; * or # can stand in for any letter after the first */
  const rx=w=>w.replace(/[a-z](\{2\})?/g,(x,two,i)=>{const c=i?'['+x[0]+'*#]':x[0];return c+(two?'{2,}':'+')});
  const any=['fuck','fuk','fck','fvck','phuck','shit','bitch','biatch','cunt','nig{2}er','nig{2}a','fag{2}ot','whore','slut','as{2}hole','motherf','pus{2}y','bastard','retard','kike','chink'].map(w=>new RegExp(rx(w),'g'));
  const whole=['as{2}','dick','cock','fag','nig','spic','stfu','wtf'].map(w=>new RegExp('^(?:'+rx(w)+')s*$'));
  const safe=/shiitake|snig{2}er|chinks? in the armor/;
  const norm=(t,one)=>[...t.normalize('NFKD').toLowerCase()].map(c=>c==='1'?one:map[c]||c).join('').replace(/[^a-z*#]/g,'');
  const bad=(t,joined)=>['i','l'].some(one=>{const n=norm(t,one);if(!/[a-z]/.test(n)||safe.test(n))return false;
    if(whole.some(r=>r.test(n)))return true;
    return any.some(r=>[...n.matchAll(r)].some(h=>!joined||(h.index===0&&h[0].length===n.length)))});
  return text=>{
    const parts=String(text).replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g,'').split(/(\s+)/),hide=new Set();
    for(let i=0;i<parts.length;i+=2){
      if(bad(parts[i]))hide.add(i);
      /* catches "f u c k" and "fu ck" without flagging "push it" */
      for(let j=i+2,t=parts[i];j<parts.length&&j<=i+24;j+=2){t+=parts[j];if(bad(t,true))for(let k=i;k<=j;k+=2)hide.add(k)}
    }
    return parts.map((p,i)=>hide.has(i)?'####':p).join('');
  };
})();
module.exports=clean;

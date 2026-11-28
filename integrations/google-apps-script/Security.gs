function address(value) {
 const m=String(value||'').trim().match(/^(?:[^<>\r\n]*<([^<>\s]+)>|([^\s<>]+))$/);
 return m?(m[1]||m[2]).toLowerCase():'';
}
function gmailAuthentic(headers) {
 const lower=headers.map(h=>({name:h.name.toLowerCase(),value:h.value.replace(/\r?\n[ \t]+/g,' ')}));
 const values=name=>lower.filter(h=>h.name===name).map(h=>h.value);
 if(values('from').length!==1||address(values('from')[0])!==RIVHIT.sender)return false;
 if(lower.some(h=>/^resent-|^x-forwarded-|^forwarded$/.test(h.name)))return false;
 const ingress=lower.findIndex(h=>h.name==='received'&&/\bby mx\.google\.com with ESMTPS?\b/i.test(h.value));
 if(ingress<0)return false;
 const next=lower.findIndex((h,i)=>i>ingress&&h.name==='received');
 const boundary=lower.slice(ingress+1,next<0?lower.length:next);
 const auth=boundary.filter(h=>h.name==='authentication-results');
 if(auth.length!==1||values('authentication-results').filter(v=>/^mx\.google\.com\s*;/i.test(v)).length!==1)return false;
 if(!/^mx\.google\.com\s*;/i.test(auth[0].value))return false;
 const clauses=auth[0].value.toLowerCase().split(';').slice(1).map(v=>v.trim());
 const has=(method,key,domain)=>clauses.some(v=>v.startsWith(method+'=pass ')&&new RegExp('(?:^|\\s)'+key+'=(?:[a-z0-9._%+\\-]*@)?'+domain+'(?=\\s|$)').test(v));
 return has('spf','smtp\\.mailfrom','rivhit\\.co\\.il')&&
 (has('dkim','header\\.i','rivhit\\.co\\.il')||has('dkim','header\\.d','rivhit\\.co\\.il'))&&
 has('dmarc','header\\.from','rivhit\\.co\\.il');
}
function signedRequest(config,payload) {
 const body=JSON.stringify(payload);
 const time=String(Math.floor(Date.now()/1000));
 const nonce=Utilities.getUuid();
 const signature=Utilities.computeHmacSha256Signature(time+'.'+nonce+'.'+body,config.secret,Utilities.Charset.UTF_8)
  .map(byte=>((byte+256)%256).toString(16).padStart(2,'0')).join('');
 return {method:'post',contentType:'application/json',payload:body,followRedirects:false,muteHttpExceptions:true,
  headers:{'X-Rivhit-Timestamp':time,'X-Rivhit-Nonce':nonce,'X-Rivhit-Signature':signature}};
}
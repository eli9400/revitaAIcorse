function address(value) {
 const m=String(value||'').trim().match(/^(?:[^<>\r\n]*<([^<>\s]+)>|([^\s<>]+))$/);
 return m?(m[1]||m[2]).toLowerCase():'';
}
function gmailAuthentic(headers, diagnostics = {}) {
 const fail = code => { diagnostics.code = code; return false; };
 Object.assign(diagnostics, { fromMatches: false, forwardingDetected: false, googleIngress: false,
  trustedResults: false, spfAligned: false, dkimAligned: false, dmarcAligned: false });
 if (!Array.isArray(headers)) return fail('AUTH_HEADERS_INVALID');
 const lower = [];
 let malformed = false;
 for (const header of headers) {
  if (typeof header?.name !== 'string' || !header.name.trim()) { malformed = true; continue; }
  const name = header.name.toLowerCase();
  if (typeof header.value !== 'string') {
   // Gmail can omit an empty value. An unavailable security header cannot carry evidence.
   if (/^(from|received|authentication-results)$/.test(name)) malformed = true;
   lower.push({name, value:''});
  } else lower.push({name, value:header.value.replace(/\r?\n[ \t]+/g,' ')});
 }
 if (malformed) return fail('AUTH_HEADERS_INVALID');
 const values = name => lower.filter(h => h.name === name).map(h => h.value);
 const from = values('from');
 diagnostics.fromMatches = from.length === 1 && address(from[0]) === RIVHIT.sender;
 diagnostics.forwardingDetected = lower.some(h => /^resent-|^x-forwarded-|^forwarded$/.test(h.name));
 if (!diagnostics.fromMatches) return fail('AUTH_FROM_MISMATCH');
 if (diagnostics.forwardingDetected) return fail('AUTH_FORWARDING_DETECTED');
 const ingress = lower.findIndex(h => h.name === 'received' && /\bby mx\.google\.com with ESMTPS?\b/i.test(h.value));
 diagnostics.googleIngress = ingress >= 0;
 if (!diagnostics.googleIngress) return fail('AUTH_GOOGLE_INGRESS_MISSING');
 const next = lower.findIndex((h, i) => i > ingress && h.name === 'received');
 const boundary = lower.slice(ingress + 1, next < 0 ? lower.length : next);
 const allAuth = lower.flatMap((h,i)=>h.name==='authentication-results'?[{index:i,google:/^mx\.google\.com\s*;/i.test(h.value)}]:[]);
 const googleAuth = allAuth.filter(h=>h.google);
 diagnostics.receivedCount = lower.filter(h=>h.name==='received').length;
 diagnostics.authenticationResultsCount = allAuth.length;
 diagnostics.googleAuthservFound = googleAuth.length > 0;
 diagnostics.googleAuthservCount = googleAuth.length;
 diagnostics.authenticationResultsPositions = allAuth.slice(0,20).map(h=>({
  receivedBefore:lower.slice(0,h.index).filter(field=>field.name==='received').length,
  relativeToGoogleIngress:h.index<ingress?'above':next>=0&&h.index>next?'belowNextReceived':'ingressBlock',
  googleAuthserv:h.google
 }));
 const auth = boundary.filter(h => h.name === 'authentication-results');
 diagnostics.trustedResults = auth.length === 1 && googleAuth.length === 1 && /^mx\.google\.com\s*;/i.test(auth[0].value);
 if (googleAuth.length===1) {
  const reported=lower[googleAuth[0].index].value.toLowerCase().split(';').slice(1).map(value=>value.trim());
  diagnostics.reportedMethods=Object.fromEntries(['spf','dkim','dmarc'].map(method=>{
   const statuses=reported.flatMap(clause=>{
    const match=clause.match(new RegExp('^'+method+'=([a-z]+)(?:\\s|$)'));
    return match?[['pass','fail','softfail','neutral','none','temperror','permerror','policy'].includes(match[1])?match[1]:'other']:[];
   });
   return [method,[...new Set(statuses)]];
  }));
 }
 if (!diagnostics.trustedResults) {
  diagnostics.rejectionReason = !allAuth.length?'NO_AUTH_RESULTS':!googleAuth.length?'GOOGLE_AUTHSERV_MISSING':
   googleAuth.length>1?'DUPLICATE_GOOGLE_RESULTS':!auth.length?'NO_RESULTS_IN_INGRESS_BLOCK':
   auth.length>1?'GOOGLE_PROVENANCE_AMBIGUOUS':'GOOGLE_RESULTS_OUTSIDE_INGRESS_BLOCK';
  return fail('AUTH_RESULTS_UNTRUSTED');
 }
 // A second result inside this block has no authenticated issuer binding. Raw headers do not resolve that ambiguity.
 const clauses = auth[0].value.toLowerCase().split(';').slice(1).map(v => v.trim());
 const has = (method, key) => clauses.some(v => v.startsWith(method + '=pass ') &&
  new RegExp('(?:^|\\s)' + key + '=(?:[a-z0-9._%+\\-]*@)?rivhit\\.co\\.il(?=\\s|$)').test(v));
 diagnostics.spfAligned = has('spf', 'smtp\\.mailfrom');
 diagnostics.dkimAligned = has('dkim', 'header\\.i') || has('dkim', 'header\\.d');
 diagnostics.dmarcAligned = has('dmarc', 'header\\.from');
 if (!diagnostics.spfAligned || !diagnostics.dkimAligned || !diagnostics.dmarcAligned) return fail('AUTH_ALIGNMENT_FAILED');
 diagnostics.code = 'AUTH_VERIFIED';
 return true;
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
// Describes the signer's declarations only. Never used as payment evidence.
function gmailDkimCoverage(headers) {
 const fields=Array.isArray(headers)?headers:[];
 const from=fields.filter(h=>String(h?.name||'').toLowerCase()==='from');
 const domain=from.length===1?address(from[0].value).split('@')[1]:'';
 const required=['from','subject','date','message-id','mime-version','content-type','content-transfer-encoding']
  .filter(name=>name==='from'||name==='subject'||fields.some(h=>String(h?.name||'').toLowerCase()===name));
 const result={signatureCount:0,alignedDomainClaims:0,fullBodyClaims:0,relevantHeaderClaims:0,eligibleCoverageClaims:0,independentlyVerified:false};
 for(const header of fields){
  if(String(header?.name||'').toLowerCase()!=='dkim-signature')continue;
  result.signatureCount++;
  if(typeof header.value!=='string'||header.value.length>8192)continue;
  const tags=Object.create(null);
  let malformed=false;
  for(const part of header.value.replace(/\r?\n[ \t]+/g,' ').split(';')){
   if(!part.trim())continue;
   const match=part.match(/^\s*([a-z][a-z0-9_]*)\s*=\s*([\s\S]*?)\s*$/i);
   if(!match||Object.prototype.hasOwnProperty.call(tags,match[1].toLowerCase())){malformed=true;break;}
   tags[match[1].toLowerCase()]=match[2];
  }
  if(malformed)continue;
  const aligned=!!domain&&domain===RIVHIT.sender.split('@')[1]&&tags.d?.toLowerCase()===domain;
  const fullBody=typeof tags.bh==='string'&&!!tags.bh&&!Object.prototype.hasOwnProperty.call(tags,'l');
  const signed=String(tags.h||'').toLowerCase().split(':').map(name=>name.trim());
  const relevant=required.every(name=>signed.includes(name))&&required.every(name=>
   fields.filter(h=>String(h?.name||'').toLowerCase()===name).length===1
  );
  if(aligned)result.alignedDomainClaims++;
  if(fullBody)result.fullBodyClaims++;
  if(relevant)result.relevantHeaderClaims++;
  if(aligned&&fullBody&&relevant&&tags.b&&tags.s&&['rsa-sha256','ed25519-sha256'].includes(tags.a))result.eligibleCoverageClaims++;
 }
 return result;
}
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
 const auth = boundary.filter(h => h.name === 'authentication-results');
 diagnostics.trustedResults = auth.length === 1 &&
  values('authentication-results').filter(v => /^mx\.google\.com\s*;/i.test(v)).length === 1 &&
  /^mx\.google\.com\s*;/i.test(auth[0].value);
 if (!diagnostics.trustedResults) return fail('AUTH_RESULTS_UNTRUSTED');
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
function verifyRivhitRaw(config, raw) {
 if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/rivhit-email-payment$/.test(config.url) ||
     !/^[a-f0-9]{64}$/.test(config.secret)) return {verified:false,code:'DKIM_CONNECTION_UNAVAILABLE'};
 if (typeof raw !== 'string' || !raw.length || raw.length > 350000) return {verified:false,code:'DKIM_RAW_UNAVAILABLE'};
 try {
  const url = config.url.replace(/rivhit-email-payment$/, 'rivhit-dkim');
  const response = UrlFetchApp.fetch(url,signedRequest(config,{raw}));
  const status=response.getResponseCode();
  if(status===408||status===429||status>=500)return {verified:false,code:'DKIM_SERVICE_RETRYABLE'};
  if(status!==200)return {verified:false,code:'DKIM_SERVICE_REJECTED'};
  const result=JSON.parse(response.getContentText());
  const verified=result.verified===true && result.code==='DKIM_VERIFIED';
  const codes=['DKIM_MESSAGE_SIZE','DKIM_HEADER_FORMAT','DKIM_DUPLICATE_HEADERS','DKIM_MIME_HEADERS_INVALID',
   'DKIM_SUBJECT_MISMATCH','DKIM_SIGNATURE_COUNT','DKIM_SENDER_MISMATCH','DKIM_SIGNATURE_UNVERIFIED'];
  return {verified,code:verified?'DKIM_VERIFIED':codes.includes(result.code)?result.code:'DKIM_SERVICE_INVALID'};
 }catch{return {verified:false,code:'DKIM_SERVICE_UNAVAILABLE'};}
}

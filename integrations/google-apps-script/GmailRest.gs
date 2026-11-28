function gmailRestRead(resource, options = {}, deadline = Date.now()+40000) {
 const query=Object.keys(options).filter(key=>options[key]!=null)
  .map(key=>encodeURIComponent(key)+'='+encodeURIComponent(options[key])).join('&');
 const url='https://gmail.googleapis.com/gmail/v1/users/me/messages'+resource+(query?'?'+query:'');
 const headers={Authorization:'Bearer '+ScriptApp.getOAuthToken()};
 let code='GMAIL_REST_READ_FAILED';
 for(let attempt=0;attempt<3;attempt++){
  if(Date.now()>=deadline)throw new Error('GMAIL_REST_DEADLINE');
  let response;
  try {response=UrlFetchApp.fetch(url,{headers,followRedirects:false,muteHttpExceptions:true});}
  catch {code='GMAIL_REST_READ_FAILED';}
  if(response){
   const status=response.getResponseCode();
   if(status===200){
    const body=response.getContentText();
    if(body.length>1000000)throw new Error('GMAIL_REST_RESPONSE_TOO_LARGE');
    let value;
    try {value=JSON.parse(body);} catch {throw new Error('GMAIL_REST_INVALID_JSON');}
    if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('GMAIL_REST_INVALID_JSON');
    return value;
   }
   code=Number.isInteger(status)&&status>=300&&status<=599?'GMAIL_HTTP_'+status:'GMAIL_REST_READ_FAILED';
   if(![429,500,502,503,504].includes(status))throw new Error(code);
  }
  let delay=1000*(2**attempt);
  const returnedHeaders=response?.getHeaders?.() || {};
  const retryAfter=Object.keys(returnedHeaders).find(key=>key.toLowerCase()==='retry-after');
  if(retryAfter) {
   const value=String(returnedHeaders[retryAfter]);
   const ms=/^\d+$/.test(value)?Number(value)*1000:Date.parse(value)-Date.now();
   if(Number.isFinite(ms)&&ms>delay)delay=ms;
  }
  if(attempt===2||delay>5000||Date.now()+delay>=deadline)throw new Error(code);
  Utilities.sleep(delay);
 }
 throw new Error(code);
}

function gmailRestList(options,deadline) {
 return gmailRestRead('',options,deadline);
}
function gmailRestMessage(id,options,deadline) {
 return gmailRestRead('/'+encodeURIComponent(id),options,deadline);
}
function gmailRestAttachment(messageId,attachmentId,deadline) {
 return gmailRestRead('/'+encodeURIComponent(messageId)+'/attachments/'+encodeURIComponent(attachmentId),{},deadline);
}
function gmailRestErrorCode(error) {
 const code=error?.message;
 return typeof code==='string'&&/^GMAIL_(?:HTTP_[345]\d\d|REST_(?:READ_FAILED|DEADLINE|RESPONSE_TOO_LARGE|INVALID_JSON))$/.test(code)?code:null;
}

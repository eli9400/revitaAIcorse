function diagnoseGmailAccess() {
 const report={};
 const finish=()=>{console.log(JSON.stringify(report));return report;};
 try {
  const scope='https://www.googleapis.com/auth/gmail.modify';
  const status=ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL,[scope]).getAuthorizationStatus();
  report.oauthCode=status===ScriptApp.AuthorizationStatus.NOT_REQUIRED?'GMAIL_MODIFY_GRANTED':
   status===ScriptApp.AuthorizationStatus.REQUIRED?'GMAIL_MODIFY_CONSENT_REQUIRED':'GMAIL_CONSENT_UNKNOWN';
 } catch { report.oauthCode='GMAIL_CONSENT_CHECK_FAILED'; }
 let messageId;
 try {
  const config=settings(false);
  const query='from:'+RIVHIT.sender+' subject:"'+RIVHIT.subject+'" after:'+
   (Math.floor(config.start/1000)-1)+(config.dryRunEnd?' before:'+Math.ceil(config.dryRunEnd/1000):'');
  const page=Gmail.Users.Messages.list('me',{q:query,maxResults:15});
  if (page.nextPageToken) {report.code='CANDIDATE_WINDOW_TOO_BROAD';return finish();}
  for (const entry of page.messages||[]) {
   const meta=Gmail.Users.Messages.get('me',entry.id,{format:'metadata',metadataHeaders:['Subject']});
   const received=Number(meta.internalDate);
   if(!Number.isFinite(received)||received<config.start||(config.dryRunEnd&&received>=config.dryRunEnd))continue;
   const subject=meta.payload?.headers?.find(h=>typeof h?.name==='string'&&h.name.toLowerCase()==='subject');
   if(typeof subject?.value!=='string'||subject.value.trim()!==RIVHIT.subject)continue;
   if(messageId) {report.code='MULTIPLE_EXACT_CANDIDATES';return finish();}
   messageId=entry.id;
  }
 } catch {report.code='CANDIDATE_LOOKUP_FAILED';return finish();}
 if(!messageId) {report.code='NO_EXACT_CANDIDATE';return finish();}
 report.advanced={};
 report.rest={};
 for (const format of ['full','raw']) {
  for (const filtered of [false,true]) {
   const variant=format+(filtered?'WithFields':'WithoutFields');
   const options=filtered?{format,fields:format==='raw'?'raw':'payload'}:{format};
   report.advanced[variant]=gmailAccessProbe(()=>Gmail.Users.Messages.get('me',messageId,options));
   report.rest[variant]=gmailAccessRestProbe(messageId,options);
  }
 }
 return finish();
}

function gmailAccessProbe(read) {
 try {
  const value=read();
  if(!value||typeof value!=='object')return {success:false,code:'INVALID_RESPONSE'};
  const result={success:true,hasRaw:Object.prototype.hasOwnProperty.call(value,'raw'),
   rawLength:typeof value.raw==='string'?value.raw.length:0,
   hasPayload:!!value.payload,hasBodyData:false,mimeParts:0,hasAttachmentId:false};
  const pending=value.payload?[value.payload]:[];
  while(pending.length) {
   const part=pending.pop();
   if(!part||typeof part!=='object')continue;
   result.mimeParts++;
   result.hasBodyData = result.hasBodyData || typeof part.body?.data==='string'&&part.body.data.length>0;
   result.hasAttachmentId = result.hasAttachmentId || typeof part.body?.attachmentId==='string'&&part.body.attachmentId.length>0;
   if(Array.isArray(part.parts))for(const child of part.parts)pending.push(child);
  }
  if(result.hasRaw && typeof value.raw!=='string')result.code='RAW_FIELD_NOT_STRING';
  return result;
 } catch {return {success:false,code:'MESSAGE_READ_FAILED'};}
}

function gmailAccessRestProbe(messageId,options) {
 try {
  const url='https://gmail.googleapis.com/gmail/v1/users/me/messages/'+encodeURIComponent(messageId)+
   '?format='+encodeURIComponent(options.format)+(options.fields?'&fields='+encodeURIComponent(options.fields):'');
  const response=UrlFetchApp.fetch(url,{
   headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},followRedirects:false,muteHttpExceptions:true,
  });
  const status=response.getResponseCode();
  if(status!==200)return {success:false,code:'GMAIL_HTTP_'+status};
  return gmailAccessProbe(()=>JSON.parse(response.getContentText()));
 } catch {return {success:false,code:'GMAIL_REST_READ_FAILED'};}
}

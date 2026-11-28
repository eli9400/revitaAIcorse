function labelIds(){
 const labels=Gmail.Users.Labels.list('me').labels||[];
 return RIVHIT.labels.map(name=>labels.find(l=>l.name===name)?.id||Gmail.Users.Labels.create({name},'me').id);
}
function processRivhitPayments(){return scanRivhit(false);}
function dryRun(){return scanRivhit(true);}
function retryRivhitReview(){
 const id=PropertiesService.getScriptProperties().getProperty('RIVHIT_RETRY_MESSAGE_ID');
 if(!settings(false).enabled||!id||!/^[a-f\d]{8,32}$/i.test(id))
  throw new Error('Enable processing and set RIVHIT_RETRY_MESSAGE_ID to the reviewed message ID.');
 const result=scanRivhit(false,{messageId:id,retryReview:true});
 if(result&&(result.matched||result.pending||result.duplicate))
  PropertiesService.getScriptProperties().deleteProperty('RIVHIT_RETRY_MESSAGE_ID');
 return result;
}
function safeScanError(error, stage) {
 const names=['TypeError','RangeError','SyntaxError','ReferenceError','Error'];
 const type=names.includes(error?.name)?error.name:'Error';
 const codes={messageFetch:'GMAIL_MESSAGE_READ_FAILED',subject:'SUBJECT_CHECK_FAILED',
  authentication:'AUTH_CHECK_FAILED',mime:'MIME_PROCESSING_FAILED',product:'PRODUCT_CHECK_FAILED',
  transaction:'DETAILS_PARSE_FAILED',webhook:'WEBHOOK_REQUEST_FAILED',labels:'GMAIL_LABEL_UPDATE_FAILED',
  messageList:'GMAIL_SEARCH_FAILED',configuration:'SCAN_CONFIGURATION_FAILED'};
 return {stage,type,code:gmailRestErrorCode(error)||codes[stage]||'SCAN_FAILED'};
}
function scanRivhit(forceDryRun, pilot){
 const lock=LockService.getScriptLock();
 if(!lock.tryLock(1000))return;
 let scanStage="configuration";
 try{
  const config=settings(false);
  const pilotRun=!!pilot?.messageId;
  const isDryRun=forceDryRun||!config.enabled&&!pilotRun;
  const connection=isDryRun?null:settings();
  const ids=isDryRun||pilotRun&&!pilot.retryReview?null:labelIds();
  let token;
  const counters={matched:0,pending:0,review:0,duplicate:0,error:0,exactSubject:0,authenticatedSource:0,courseCandidate:0,validPaymentDetails:0,wouldApprove:0};
  const start=Date.now();
  const deadline=start+40000;
  const bounded=isDryRun||pilotRun;
  const query='from:'+RIVHIT.sender+(bounded?' subject:"'+RIVHIT.subject+'"':'')+' after:'+(Math.floor(config.start/1000)-1)+(bounded&&config.dryRunEnd?' before:'+Math.ceil(config.dryRunEnd/1000):'')+(bounded?'':' -label:RevitaAI/Processed -label:RevitaAI/Review');
  const discovery={pages:0,found:0,examined:0,alreadyProcessed:0,alreadyReview:0,outsideWindow:0,subjectMismatch:0,noCourseProduct:0,retryable:0,truncated:false};
  do {
   scanStage="messageList";
   const page=pilotRun?{messages:[{id:pilot.messageId}]}:gmailRestList({q:query,maxResults:30,pageToken:token},deadline);
   discovery.pages++;
   discovery.found+=(page.messages||[]).length;
   for(const record of page.messages||[]){
    if(Date.now()>=deadline){discovery.truncated=true;break;}
    discovery.examined++;
    const report={stage:"messageFetch"};
    try{
     const meta=gmailRestMessage(record.id,{format:'full'},deadline);
     const received=Number(meta.internalDate);
     if(!Number.isFinite(received)||received<config.start||bounded&&!pilot?.retryReview&&config.dryRunEnd&&received>=config.dryRunEnd){discovery.outsideWindow++;continue;}
     if(ids&&!pilotRun&&meta.labelIds?.includes(ids[0])){discovery.alreadyProcessed++;continue;}
     if(ids&&!pilotRun&&meta.labelIds?.includes(ids[1])){discovery.alreadyReview++;continue;}
     report.stage="subject";
     const headers=meta.payload?.headers??[];
     if(normalize((Array.isArray(headers)?headers:[]).find(h=>typeof h?.name==='string'&&h.name.toLowerCase()==='subject')?.value)!==RIVHIT.subject){discovery.subjectMismatch++;continue;}
     counters.exactSubject++;
     report.stage="authentication";
     report.authentication={};
     const verified=gmailAuthentic(headers,report.authentication);

     if(isDryRun) report.authentication.dkimCoverage=gmailDkimCoverage(headers);
     let raw;
     report.authentication.dkim={verified:false,code:'DKIM_SIZE_ESTIMATE_UNAVAILABLE'};
     if(config.url&&config.secret&&Number.isSafeInteger(meta.sizeEstimate)&&meta.sizeEstimate>0&&meta.sizeEstimate<=262500){
      try {raw=gmailRestMessage(record.id,{format:"raw"},deadline);}
      catch {report.authentication.dkim={verified:false,code:"DKIM_RAW_READ_FAILED"};}
      if(raw)report.authentication.dkim=verifyRivhitRaw(config,raw.raw);
     }
     if(!isDryRun&&['DKIM_RAW_READ_FAILED','DKIM_SERVICE_UNAVAILABLE','DKIM_SERVICE_RETRYABLE'].includes(report.authentication.dkim.code)){
      discovery.retryable++;
      continue;
     }
     const dkimVerified=report.authentication.dkim?.verified===true;
     if(verified||dkimVerified)counters.authenticatedSource++;
     report.stage="mime";
     report.mime={transport:"gmail-rest"};
     let bodies;
     if(dkimVerified){
      bodies=rawMessageBodies(()=>raw,meta.sizeEstimate,report.mime,true);
      report.mime.method="gmail-api-dkim-verified-raw";
      report.mime.complete=report.mime.fallbackDecoded===true;
      if(!report.mime.complete){counters.review++;continue;}
     }else{
      bodies=messageBodies(meta.payload,report.mime,id=>gmailRestAttachment(record.id,id,deadline));
      report.mime.method="gmail-api-full";
      if(!bodies.html&&!bodies.plain){
       bodies=rawMessageBodies(()=>raw||gmailRestMessage(record.id,{format:"raw"},deadline),meta.sizeEstimate,report.mime);
       if(report.mime.fallbackDecoded)report.mime.method="gmail-api-raw";
      }
     }
     report.mime.bodyDecoded=!!(bodies.html||bodies.plain);
     report.mime.plainLength=bodies.plain.length;
     report.mime.htmlLength=bodies.html.length;
     const html=htmlText(bodies.html);
     const plain=bodies.plain;
     report.stage='product';
     report.product={html:normalize(html).includes(RIVHIT.product),plain:normalize(plain).includes(RIVHIT.product)};
     if(!normalize(html+' '+plain).includes(RIVHIT.product)){discovery.noCourseProduct++;continue;}
     counters.courseCandidate++;
     report.stage="transaction";
     report.transaction={html:{}};
     const candidate=parseRivhitHtml(bodies.html,parseRivhitDate,report.transaction.html);
     let parsed=candidate;
     if(!candidate?.payload&&!candidate?.structured){report.transaction.plain={};parsed=parseRivhit(plain,parseRivhitDate,report.transaction.plain)||candidate;}
     if(parsed?.detailsValid)counters.validPaymentDetails++;
     const beforeStart=parsed?.payload&&Date.parse(parsed.payload.transaction_timestamp)<config.start;
     const emailApproved=applyRivhitEmailPolicy(parsed,report.transaction.html,dkimVerified,beforeStart);
     report.decision=beforeStart?'TRANSACTION_BEFORE_START':emailApproved?'EMAIL_ACCEPTED':!dkimVerified?'DKIM_NOT_VERIFIED':'DETAILS_NOT_ACCEPTED';
     let status='review';
     if(isDryRun&&emailApproved){
      counters.wouldApprove++;
      if(pilot)pilot.candidateId=record.id;
      status=null;
     }
     if(parsed?.payload&&!beforeStart&&!isDryRun&&(!pilotRun||emailApproved)){
      report.stage='webhook';
      status=webhook(connection,{source:emailApproved?'rivhit-gmail':'rivhit-review',gmail_message_id:record.id,...parsed.payload,...(pilot?.retryReview?{retry_review:true}:{})});
      report.webhookStatus=status;
     }
     if(status)counters[status]++;
     report.stage="labels";
     if(ids)Gmail.Users.Messages.modify({addLabelIds:[ids[status==='review'?1:0]],removeLabelIds:status==='review'?[ids[2]]:[ids[1],ids[2]]},'me',record.id);
     report.stage="complete";
    }catch(error){
     report.error=safeScanError(error,report.stage);
     counters.error++;
     if(ids)Gmail.Users.Messages.modify({addLabelIds:[ids[2]]},'me',record.id);
    }
    finally{if(report.authentication||report.error)console.log(JSON.stringify(report));}
   }
   token=page.nextPageToken;
  }while(token&&Date.now()<deadline);
  discovery.truncated=discovery.truncated||!!token;
  if(pilot)pilot.complete=!discovery.truncated&&Date.now()<deadline;
  console.log(JSON.stringify({dryRun:isDryRun,...counters,discovery}));
  return counters;
 }catch(error){console.log(JSON.stringify({error:safeScanError(error,scanStage)}));throw new Error("Rivhit scan did not complete.");}finally{lock.releaseLock();}
}
function installTrigger(){
 removeTrigger();
 ScriptApp.newTrigger('processRivhitPayments').timeBased().everyMinutes(1).create();
}
function removeTrigger(){
 for(const trigger of ScriptApp.getProjectTriggers()){
  if(trigger.getHandlerFunction()==='processRivhitPayments')ScriptApp.deleteTrigger(trigger);
 }
}

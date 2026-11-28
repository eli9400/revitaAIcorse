function labelIds(){
 const labels=Gmail.Users.Labels.list('me').labels||[];
 return RIVHIT.labels.map(name=>labels.find(l=>l.name===name)?.id||Gmail.Users.Labels.create({name},'me').id);
}
function processRivhitPayments(){return scanRivhit(false);}
function dryRun(){return scanRivhit(true);}
function scanRivhit(forceDryRun){
 const lock=LockService.getScriptLock();
 if(!lock.tryLock(1000))return;
 try{
  const config=settings();
  const isDryRun=forceDryRun||!config.enabled;
  const ids=isDryRun?null:labelIds();
  let token;
  const counters={matched:0,pending:0,review:0,duplicate:0,error:0};
  const start=Date.now();
  const query='from:'+RIVHIT.sender+' subject:"'+RIVHIT.subject+'" after:'+Math.floor(config.start/1000)+' -label:RevitaAI/Processed -label:RevitaAI/Review';
  do {
   const page=Gmail.Users.Messages.list('me',{q:query,maxResults:30,pageToken:token});
   for(const record of page.messages||[]){
    if(Date.now()-start>40000)break;
    try{
     const meta=Gmail.Users.Messages.get('me',record.id,{format:'full'});
     if(Number(meta.internalDate)<config.start)continue;
     const headers=meta.payload.headers||[];
     if(normalize(headers.find(h=>h.name.toLowerCase()==='subject')?.value)!==RIVHIT.subject)continue;
     const bodies=messageBodies(meta.payload);
     const html=htmlText(bodies.html);
     const plain=bodies.plain;
     if(!normalize(html+' '+plain).includes(RIVHIT.product))continue;
     const candidate=parseRivhit(html,parseRivhitDate);
     const parsed=candidate?.payload?candidate:parseRivhit(plain,parseRivhitDate)||candidate;
     const verified=gmailAuthentic(meta.payload.headers||[]);
     const beforeStart=parsed?.payload&&Date.parse(parsed.payload.transaction_timestamp)<config.start;
     let status='review';
     if(parsed?.payload&&!beforeStart&&!isDryRun){
      status=webhook(config,{source:verified&&!parsed.review?'rivhit-gmail':'rivhit-review',gmail_message_id:record.id,...parsed.payload});
     }else if(parsed?.payload&&!parsed.review&&verified&&!beforeStart)status='pending';
     counters[status]++;
     if(ids)Gmail.Users.Messages.modify({addLabelIds:[ids[status==='review'?1:0]],removeLabelIds:[ids[2]]},'me',record.id);
    }catch{
     counters.error++;
     if(ids)Gmail.Users.Messages.modify({addLabelIds:[ids[2]]},'me',record.id);
    }
   }
   token=page.nextPageToken;
  }while(token&&Date.now()-start<40000&&isDryRun);
  console.log(JSON.stringify({dryRun:isDryRun,...counters}));
  return counters;
 }finally{lock.releaseLock();}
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
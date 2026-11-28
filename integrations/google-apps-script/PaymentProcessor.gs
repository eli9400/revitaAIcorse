function sendRivhit(config,payload,transport,sleep) {
 for(let attempt=0;attempt<3;attempt++){
  let response;
  try{response=transport(config.url,signedRequest(config,payload));}catch{
   if(attempt===2)throw Error('Webhook unavailable');
   sleep(1000*(2**attempt));continue;
  }
  const code=response.getResponseCode();
  if(code>=200&&code<300){
   const {status}=JSON.parse(response.getContentText());
   if(['ready','matched','pending','review','duplicate'].includes(status))return status;
   throw Error('Unexpected webhook result');
  }
  if(attempt===2||![408,429,500,502,503,504].includes(code))throw Error('Webhook rejected request');
  sleep(1000*(2**attempt));
 }
}
function webhook(config,payload) {
 return sendRivhit(config,payload,(url,request)=>UrlFetchApp.fetch(url,request),ms=>Utilities.sleep(ms));
}
function testSupabaseConnection(){
 if(webhook(settings(),{source:'connection-check'})!=='ready')throw Error('Connection check failed');
 console.log('Supabase connection OK');
}
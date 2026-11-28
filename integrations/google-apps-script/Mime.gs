function messageBodies(payload){
 const bodies={plain:'',html:''};
 function visit(part,depth){
  if(depth>12||part.filename)return;
  const data=part.body?.data;
  if(data&&data.length<=350000){
   const key=part.mimeType==='text/plain'?'plain':part.mimeType==='text/html'?'html':null;
   if(key)bodies[key]+='\n'+Utilities.newBlob(Utilities.base64DecodeWebSafe(data)).getDataAsString('UTF-8');
  }
  (part.parts||[]).forEach(child=>visit(child,depth+1));
 }
 visit(payload,0);
 return bodies;
}

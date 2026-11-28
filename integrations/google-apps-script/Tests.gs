function runSyntheticTests(){
 const header=[
  {name:'Received',value:'from relay.rivhit.co.il by mx.google.com with ESMTPS id fixture'},
  {name:'Authentication-Results',value:'mx.google.com; spf=pass smtp.mailfrom=donotreply@rivhit.co.il; dkim=pass header.i=@rivhit.co.il; dmarc=pass header.from=rivhit.co.il'},
  {name:'From',value:'Rivhit <donotreply@rivhit.co.il>'}
 ];
 const expect=(actual,expected)=>{if(actual!==expected)throw Error('Synthetic test mismatch');};
 expect(gmailAuthentic(header),true);
 expect(gmailAuthentic([header[2]]),false);
 expect(gmailAuthentic([...header,{name:'Resent-From',value:'forward@example.test'}]),false);
 expect(gmailAuthentic([...header,{name:'Authentication-Results',value:header[1].value}]),false);
 const fixture=['סיכום פרטי עסקה','תאריך ושעה: 28/11/2026 11:30','כתובת דוא״ל: learner@example.test','תיאור פריט: '+RIVHIT.product,'כמות: 1','סכום שחויב: 50.00','מטבע: ש״ח','מספר שובר: 12','מספר מסוף: '+RIVHIT.terminal,'שם מסוף: '+RIVHIT.terminalName,'סוג עסקה: חיוב'].join('\n');
 const date=()=>new Date('2026-11-28T09:30:00Z').toISOString();
 expect(parseRivhit(fixture,date).review,false);
 expect(parseRivhit(fixture.replace('50.00','49.99'),date).review,true);
 expect(parseRivhit(fixture.replace('2363256','9999999'),date).review,true);
 expect(parseRivhit(fixture.replace('ש״ח','USD'),date).review,true);
 expect(parseRivhit(fixture.replace(RIVHIT.product,'מוצר אחר'),date),null);
 expect(parseRivhit(fixture.replace('מספר שובר: 12',''),date).review,true);
 let attempts=0;
 const c={url:'https://example.test',secret:'a'.repeat(64)};
 const status=sendRivhit(c,{},()=>{attempts++;return {getResponseCode:()=>attempts===1?503:200,getContentText:()=>JSON.stringify({status:'duplicate'})};},()=>{});
 expect(attempts,2);expect(status,'duplicate');
}
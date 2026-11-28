function normalize(text) {
 return String(text || '').normalize('NFKC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,'').replace(/[״“”]/g,'"').replace(/[׳‘’]/g,"'").replace(/[\t \xa0]+/g,' ').trim();
}
function htmlText(text) {
 const entities={nbsp:' ',amp:'&',quot:'"',apos:"'",lt:'<',gt:'>'};
 return text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<(?:\/)?(?:br|p|div|tr|td|th|li)\b[^>]*>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(all,key)=>{
  if(key[0]!=='#')return entities[key]||all;
  const n=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
  return n>0&&n<=0x10ffff?String.fromCodePoint(n):all;
 });
}
function parseRivhit(text,parseDate, diagnostics = {}){
 const rows=normalize(text).split(/\r?\n/).map(normalize).filter(Boolean);
 diagnostics.summaryFound=rows.some(row=>row.includes('סיכום פרטי עסקה'));
 diagnostics.productFound=rows.some(row=>row.includes(RIVHIT.product));
 if(!diagnostics.summaryFound||!diagnostics.productFound){diagnostics.code='DETAILS_MARKERS_MISSING';return null;}
 const labels={
  date:['תאריך ושעה','תאריך עסקה','תאריך'],email:['כתובת דוא"ל','דוא"ל','אימייל'],
  product:['תיאור פריט','תיאור הפריט'],quantity:['כמות'],amount:['סכום שחויב','סכום לחיוב'],
  currency:['מטבע'],voucher:['מספר שובר','מספר השובר'],terminal:['מספר מסוף'],terminalName:['שם מסוף'],type:['סוג עסקה']
 };
 const aliases=Object.fromEntries(Object.entries(labels).flatMap(([field,names])=>names.map(name=>[name,field])));
 const data={};
 for(let i=0;i<rows.length;i++){
  const line=rows[i];
  const m=line.match(/^(.+?)[ ]*[:：][ ]*(.*)$/);
  const key=aliases[m?.[1]||line];
  if(!key)continue;
  const value=m?.[2]||rows[i+1];
  if(!value||aliases[value]||data[key]&&data[key]!==value){diagnostics.code='DETAILS_AMBIGUOUS';diagnostics.field=key;return {review:true};}
  data[key]=value;
  if(!m?.[2])i++;
 }
 diagnostics.missing=['date','email','product','amount','currency','voucher','terminal','quantity','type','terminalName'].filter(k=>!data[k]);
 if(diagnostics.missing.length){diagnostics.code='DETAILS_FIELDS_MISSING';return {review:true};}
 const amount=data.amount.match(/^(\d{1,8})(?:[.,](\d{1,2}))?$/);
 const currency=['ILS','ש"ח','₪','ש״ח'].includes(data.currency)?'ILS':/^[A-Z]{3}$/.test(data.currency)?data.currency:'XXX';
 const timestamp=parseDate(data.date);
 diagnostics.invalid=Object.entries({amount:!!amount,date:!!timestamp,email:/^\S+@[^\s@]+\.[^\s@]+$/.test(data.email),voucher:/^\d{1,24}$/.test(data.voucher),terminal:/^\d{1,20}$/.test(data.terminal)}).filter(([,ok])=>!ok).map(([field])=>field);
 if(diagnostics.invalid.length){diagnostics.code='DETAILS_FORMAT_INVALID';return {review:true};}
 const n=Number(amount[1])*100+Number((amount[2]||'').padEnd(2,'0'));
 const positive=['חיוב','עסקת חיוב','רגילה','עסקה רגילה'].includes(data.type);
 diagnostics.matches={type:positive,quantity:data.quantity==='1',terminalName:data.terminalName===normalize(RIVHIT.terminalName),amount:n===RIVHIT.amount,currency:currency==='ILS',product:data.product===RIVHIT.product,terminal:data.terminal===RIVHIT.terminal};
 const review=!Object.values(diagnostics.matches).every(Boolean);
 diagnostics.code=review?'DETAILS_MISMATCH':'DETAILS_VERIFIED';
 return {review,
  payload:{voucher_number:data.voucher,terminal_number:data.terminal,transaction_timestamp:timestamp,customer_email:data.email.toLowerCase(),product_name:data.product,amount_agorot:n,currency}};
}
function parseRivhitDate(value){
 const m=value.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
 if(!m)return null;
 const [d,month,year,h,minutes,ss='00']=m.slice(1);
 const normalized=year+'-'+month.padStart(2,'0')+'-'+d.padStart(2,'0')+' '+h.padStart(2,'0')+':'+minutes+':'+ss;
 const zone='Asia/Jerusalem', pattern='yyyy-MM-dd HH:mm:ss';
 try{
  const date=Utilities.parseDate(normalized,zone,pattern);
  if(Utilities.formatDate(date,zone,pattern)!==normalized)return null;
  // Reject repeated local times during the daylight-saving change.
  if([-3600000,3600000].some(t=>Utilities.formatDate(new Date(date.getTime()+t),zone,pattern)===normalized))return null;
  return date.toISOString();
 }catch{return null;}
}
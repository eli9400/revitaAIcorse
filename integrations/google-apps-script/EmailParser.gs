function rivhitAgorot(value){
 const match=String(value||'').match(/^(\d{1,8})(?:[.,](\d{1,2}))?$/);
 return match?Number(match[1])*100+Number((match[2]||'').padEnd(2,'0')):null;
}

function normalize(text) {
 return String(text || '').normalize('NFKC').replace(/[\u200b-\u200f\u061c\u2060\u202a-\u202e\u2066-\u2069\ufeff]/g,'').replace(/[״“”]/g,'"').replace(/[׳‘’]/g,"'").replace(/[\t \xa0]+/g,' ').trim();
}
function htmlText(text) {
 const entities={nbsp:' ',amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',lrm:'',rlm:'',zwnj:'',zwj:''};
 return text.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<(?:\/)?(?:br|p|div|tr|td|th|li)\b[^>]*>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(all,key)=>{
  if(key[0]!=='#')return Object.prototype.hasOwnProperty.call(entities,key.toLowerCase())?entities[key.toLowerCase()]:all;
  const n=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
  return n>0&&n<=0x10ffff?String.fromCodePoint(n):all;
 });
}
function parseRivhit(text,parseDate, diagnostics = {}, item){
 const rows=normalize(text).split(/\r?\n/).map(normalize).filter(Boolean);
 diagnostics.summaryFound=rows.some(row=>row.includes('סיכום פרטי עסקה'));
 diagnostics.productFound=rows.some(row=>row.includes(RIVHIT.product));
 if(!diagnostics.summaryFound||!diagnostics.productFound){diagnostics.code='DETAILS_MARKERS_MISSING';return null;}
 const labels={
  date:['תאריך ושעה','תאריך ושעת העסקה','תאריך ושעת עסקה','תאריך עסקה','תאריך'],email:['כתובת דוא"ל','דוא"ל','אימייל'],
  product:['תיאור פריט','תיאור הפריט'],quantity:['כמות'],amount:['סכום שחויב','סכום לחיוב'],
  currency:['מטבע'],voucher:['מספר שובר','מספר השובר'],terminal:['מספר מסוף'],terminalName:['שם מסוף'],type:['סוג עסקה'],paymentStatus:['סטטוס עסקה','סטטוס העסקה','מצב עסקה','מצב העסקה','סטטוס תשלום','מצב תשלום','תוצאת עסקה','תוצאת העסקה']
 };
 const aliases=Object.fromEntries(Object.entries(labels).flatMap(([field,names])=>names.map(name=>[name,field])));
 const chargedAmountLabels=new Set(['סכום שחויב']);
 let chargedAmount=false;
 const data=item?{product:item.product,quantity:item.quantity}:{};
 const counts=diagnostics.candidates=item?{product:1,quantity:1,price:1,lineTotal:1}:{};
 for(let i=0;i<rows.length;i++){
  const line=rows[i];
  const m=line.match(/^(.+?)[ ]*[:：][ ]*(.*)$/);
  const label=m?.[1]||line;
  const key=aliases[label];
  if(!key||item&&(key==="product"||key==="quantity"))continue;
  counts[key]=(counts[key]||0)+1;
  const value=m?.[2]||rows[i+1];
  if(!value||aliases[value]||data[key]&&data[key]!==value){diagnostics.code='DETAILS_AMBIGUOUS';diagnostics.field=key;diagnostics.reason=data[key]&&data[key]!==value&&!aliases[value]?'CONFLICTING_CANDIDATES':'LABEL_WITHOUT_VALUE';return {review:true};}
  data[key]=value;
  if(key==='amount'&&chargedAmountLabels.has(label))chargedAmount=true;
  if(!m?.[2])i++;
 }
 diagnostics.missing=['date','email','product','amount','currency','voucher','terminal','quantity','terminalName'].filter(k=>!data[k]);
 if(diagnostics.missing.length){diagnostics.code='DETAILS_FIELDS_MISSING';return {review:true};}
 const amount=rivhitAgorot(data.amount);
 const currency=['ILS','ש"ח','₪','ש״ח'].includes(data.currency)?'ILS':/^[A-Z]{3}$/.test(data.currency)?data.currency:'XXX';
 const timestamp=parseDate(data.date);
 diagnostics.invalid=Object.entries({amount:amount!==null,date:!!timestamp,email:/^\S+@[^\s@]+\.[^\s@]+$/.test(data.email),voucher:/^\d{1,24}$/.test(data.voucher),terminal:/^\d{1,20}$/.test(data.terminal)}).filter(([,ok])=>!ok).map(([field])=>field);
 if(diagnostics.invalid.length){diagnostics.code='DETAILS_FORMAT_INVALID';return {review:true};}
 const n=amount;
 const chargeType=['אשראי רגיל','חיוב מיידי','חיוב','עסקת חיוב','רגילה','עסקה רגילה'].includes(data.type);
 const failure=/כישלון|נכשל|נדח|סירוב|סורב|זיכוי|ביטול|בוטל|ממתינ|בהמתנה|לא הושלמ|לא אושר|לא בוצע|החזר|זכות|שגיאה/;
 const blocked=failure.test(data.type||'')||failure.test(data.paymentStatus||'')||
  rows.some(row=>/^(?:(?:העסקה|החיוב|התשלום|הסליקה|עסקה)\s+)(?:נכשל|נדח|בוטל|ממתינ|בהמתנה|לא הושלמ|לא אושר|לא בוצע|זוכ)/.test(row));
 const knownStatus=!data.paymentStatus||['הצלחה','הצליח','הצליחה','בוצעה','בוצע','אושרה','אושר','הושלמה','הושלם','עסקה בוצעה בהצלחה','עסקה אושרה'].includes(data.paymentStatus);
 const matchesTemplate=!!item&&chargedAmount&&knownStatus;
 diagnostics.approvalSignals={structuredItem:!!item,chargedAmount,knownStatus,negativeStatus:blocked};
 diagnostics.paymentEvidence=blocked?'NEGATIVE_EMAIL_STATUS':data.paymentStatus?'EMAIL_STATUS_ONLY':'NO_PROVIDER_CONFIRMATION';
 diagnostics.matches={type:chargeType,quantity:data.quantity==='1',terminalName:data.terminalName===normalize(RIVHIT.terminalName),amount:n===RIVHIT.amount,currency:currency==='ILS',product:data.product===RIVHIT.product,terminal:data.terminal===RIVHIT.terminal};
 if(item){diagnostics.matches.price=rivhitAgorot(item.price)===n;diagnostics.matches.lineTotal=rivhitAgorot(item.lineTotal)===n;}
 const detailsValid=Object.keys(diagnostics.matches).filter(key=>key!=='type').every(key=>diagnostics.matches[key]);
 diagnostics.code=blocked?'DETAILS_NON_SUCCESS_STATUS':!detailsValid?'DETAILS_MISMATCH':!chargeType?'DETAILS_TRANSACTION_TYPE_UNVERIFIED':'DETAILS_PAYMENT_STATUS_UNVERIFIED';
 if(blocked)return {review:true,detailsValid};
 return {review:true,detailsValid,emailApprovalCandidate:detailsValid&&chargeType&&matchesTemplate,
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

function applyRivhitEmailPolicy(parsed,diagnostics,dkimVerified,beforeStart){
 if(dkimVerified!==true||!parsed?.emailApprovalCandidate||beforeStart)return false;
 diagnostics.paymentEvidence='DKIM_VERIFIED_RIVHIT_RECEIPT';
 diagnostics.code='DETAILS_PAYMENT_EMAIL_ACCEPTED';
 return true;
}

// Only cells owned by the current table can form a row. A wrapper table
// cannot turn the header and data of an inner table into a second item.
function rivhitTables(html){
 const tables=[],stack=[];
 const tokens=html.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
  .match(/<(?:"[^"]*"|'[^']*'|[^'">])*>|[^<]+|</g)||[];
 for(const token of tokens){
  const tag=token.match(/^<(\/?)([a-z][a-z0-9]*)\b/i);
  const name=tag?.[2].toLowerCase(), close=tag?.[1]==='/';
  if(name==='table'){
   if(close)stack.pop();
   else {const table={rows:[],row:null,cell:null};tables.push(table);stack.push(table);}
   continue;
  }
  const table=stack[stack.length-1];
  if(!table)continue;
  if(name==='tr'){
   table.cell=null;
   table.row=close?null:[];
   if(table.row)table.rows.push(table.row);
  }else if(name==='td'||name==='th'){
   table.cell=!close&&table.row?{text:'',spans:/\b(?:rowspan|colspan)\s*=/i.test(token)}:null;
   if(table.cell)table.row.push(table.cell);
  }else if(table.cell){
   if(!tag)table.cell.text+=token;
   else if(/^(br|p|div|li)$/.test(name))table.cell.text+=' ';
  }
 }
 return tables.map(table=>table.rows.map(row=>row.map(cell=>({
  value:normalize(htmlText(cell.text)),spans:cell.spans,
 }))));
}

function parseRivhitHtml(html,parseDate,diagnostics={}){
 const text=htmlText(html);
 const columns=['תיאור פריט','כמות','מחיר','סה"כ לשורה'];
 const candidates=[];
 let headerCount=0, invalidRows=0;
 for(const rows of rivhitTables(html)){
  let mapping=null;
  for(const row of rows){
   const values=row.map(cell=>cell.value);
   if(!values.some(Boolean))continue;
   const names=values.map(value=>value.replace(/[:：]$/,'').trim().replace(/^תיאור הפריט$/,'תיאור פריט'));
   const positions=columns.map(column=>names.indexOf(column));
   if(positions.every(index=>index>=0)){
    headerCount++;
    mapping=positions;
    if(row.length!==4||row.some(cell=>cell.spans))invalidRows++;
    continue;
   }
   if(!mapping)continue;
   if(row.length!==4||row.some(cell=>cell.spans)||mapping.some(index=>!values[index])){
    invalidRows++;
    continue;
   }
   const [product,quantity,price,lineTotal]=mapping.map(index=>values[index]);
   candidates.push({product,quantity,price,lineTotal});
  }
 }
 if(!headerCount){
  const parsed=parseRivhit(text,parseDate,diagnostics);
  // HTML that advertises item columns needs a recognized table. Do not
  // use flattened text to approve a multi-item or malformed layout.
  const flat=normalize(text);
  if(columns.every(column=>flat.includes(column))){
   diagnostics.code='DETAILS_ITEM_TABLE_UNRECOGNIZED';
   diagnostics.reason='NO_STRUCTURED_HEADER';
   return {review:true,structured:true};
  }
  return parsed;
 }
 diagnostics.itemTable={headerCount,itemRows:candidates.length,invalidRows};
 if(headerCount!==1||invalidRows||candidates.length!==1){
  diagnostics.summaryFound=normalize(text).includes('סיכום פרטי עסקה');
  diagnostics.productFound=normalize(text).includes(RIVHIT.product);
  diagnostics.candidates={product:candidates.length,quantity:candidates.length,price:candidates.length,lineTotal:candidates.length};
  diagnostics.code='DETAILS_ITEM_TABLE_AMBIGUOUS';
  diagnostics.reason=headerCount!==1?'MULTIPLE_ITEM_HEADERS':invalidRows?'INVALID_ITEM_ROW':candidates.length?'MULTIPLE_ITEM_ROWS':'ITEM_ROW_MISSING';
  return {review:true,structured:true};
 }
 const parsed=parseRivhit(text,parseDate,diagnostics,candidates[0]);
 return parsed?Object.assign(parsed,{structured:true}):{review:true,structured:true};
}

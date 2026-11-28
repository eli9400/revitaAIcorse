// Decode a RAW fallback or the same message bytes already verified by DKIM.
function rawMessageBodies(fetchRaw, sizeEstimate, diagnostics, strict = false) {
 const limit = 262500;
 const bodies = {plain:'',html:''};
 const fail = code => { diagnostics.fallbackCode = code; return bodies; };
 diagnostics.fallbackMethod = 'gmail-api-raw';
 if (!Number.isSafeInteger(sizeEstimate) || sizeEstimate <= 0 || sizeEstimate > limit) return fail('RAW_SIZE_UNSAFE');
 let raw;
 try { raw = fetchRaw()?.raw; } catch { return fail('RAW_READ_FAILED'); }
 if (typeof raw !== 'string' || !raw.length || raw.length > 350000) return fail('RAW_DATA_UNAVAILABLE');
 try {
  const padded = value => {
   const data = value.replace(/=+$/, '');
   if (!/^[A-Za-z0-9_+/-]+={0,2}$/.test(value) || data.length % 4 === 1) throw new Error();
   return data.replace(/\+/g,'-').replace(/\//g,'_').padEnd(Math.ceil(data.length/4)*4,'=');
  };
  const bytes = Utilities.base64DecodeWebSafe(padded(raw));
  if (bytes.length > limit) return fail('RAW_SIZE_UNSAFE');
  const wire = Utilities.newBlob(bytes).getDataAsString('ISO-8859-1');
  let parts=0, textParts=0, unsupported=false;
  function visit(entity,depth) {
   if (++parts>100 || depth>12) throw new Error();
   const split=/\r?\n\r?\n/.exec(entity);
   if (!split || split.index>32768) throw new Error();
   const fields=entity.slice(0,split.index).replace(/\r?\n[ \t]+/g,' ').split(/\r?\n/);
   const header = name => {
    const found=fields.filter(line=>line.slice(0,line.indexOf(':')).toLowerCase()===name);
    if (found.length>1) throw new Error();
    return found[0]?.slice(name.length+1).trim() || '';
   };
   if(strict&&fields.some(line=>!/^([!-9;-~]+):[^\r\n]*$/.test(line)))throw new Error();
   const type=header('content-type') || 'text/plain';
   const mimeVersion=header('mime-version');
   if(strict&&mimeVersion&&mimeVersion!=='1.0')throw new Error();
   const disposition=header('content-disposition');
   if ((disposition && !/^inline\s*(?:;|$)/i.test(disposition)) ||
       /;\s*(?:name|filename)\s*[*=]/i.test(type+';'+disposition)) return;
   if(strict&&['boundary','charset'].some(name=>type.split(';').slice(1).filter(value=>value.trim().split('=')[0].trim().toLowerCase()===name).length>1))throw new Error();
   const media=type.split(';')[0].trim().toLowerCase();
   const content=entity.slice(split.index+split[0].length);
   const encoding=header('content-transfer-encoding').toLowerCase();
   if (media.startsWith('multipart/')) {
    if (!['','7bit','8bit','binary'].includes(encoding)) throw new Error();
    const match=/;\s*boundary\s*=\s*(?:"([^"\r\n]+)"|([^;\s]+))/i.exec(type);
    const boundary=match?.[1] || match?.[2];
    if (!boundary || boundary.length>70) throw new Error();
    const delimiter='--'+boundary;
    let segment=null, closed=false;
    for (const line of content.split(/\r?\n/)) {
     const marker=line.replace(/[ \t]+$/,'');
     if (marker===delimiter || marker===delimiter+'--') {
      if (segment!==null) visit(segment.join('\r\n'),depth+1);
      if(marker.endsWith(delimiter+'--')) {closed=true;break;}
      segment=[];
     } else if(segment!==null) segment.push(line);
    }
    if(!closed) throw new Error();
    return;
   }
   const key=media==='text/plain'?'plain':media==='text/html'?'html':null;
   if (!key) return;
   if (strict&&++textParts>1) throw new Error();
   const charset=/;\s*charset\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(type);
   const codec=(charset?.[1] || charset?.[2] || 'UTF-8').toLowerCase();
   if(!['utf-8','utf8','us-ascii','iso-8859-8','windows-1255','iso-8859-1'].includes(codec)) {unsupported=true;return;}
   let decoded;
   if(encoding==='base64') {
    const data=content.replace(/\s+/g,'');
    decoded=data?Utilities.base64DecodeWebSafe(padded(data)):[];
   } else {
    let value=content;
    if(encoding==='quoted-printable') {
     value=value.replace(/=\r?\n/g,'');
     if(/=(?![0-9a-f]{2})/i.test(value)) throw new Error();
     value=value.replace(/=([0-9a-f]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
    } else if(!['','7bit','8bit','binary'].includes(encoding)) {unsupported=true;return;}
    decoded=Array.from(value,c=>(c.charCodeAt(0)+128)%256-128);
   }
   if (decoded.length) bodies[key]+='\n'+Utilities.newBlob(decoded).getDataAsString(codec==='utf8'?'utf-8':codec);
  }
  visit(wire,0);
  diagnostics.plainLength=bodies.plain.length;
  diagnostics.htmlLength=bodies.html.length;
  diagnostics.fallbackDecoded=!!(bodies.plain || bodies.html) && !unsupported;
  diagnostics.fallbackCode=unsupported?'RAW_UNSUPPORTED_TEXT':diagnostics.fallbackDecoded?'RAW_BODY_DECODED':'RAW_NO_TEXT_BODY';
  if (!diagnostics.fallbackDecoded) return {plain:'',html:''};
  return bodies;
 } catch {
  diagnostics.fallbackDecoded=false;
  diagnostics.fallbackCode='RAW_MIME_INVALID';
  return {plain:'',html:''};
 }
}

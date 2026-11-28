function messageBodies(payload, diagnostics = {}, fetchBody) {
 const bodies = { plain: '', html: '' };
 const maxEncoded = 350000;
 const maxBytes = Math.floor(maxEncoded / 4) * 3;
 let bytes = 0, parts = 0, fetches = 0;
 Object.assign(diagnostics, { plainParts: 0, htmlParts: 0, skippedAttachments: 0, missingInlineData: 0,
  externalBodyParts: 0, externalBodiesRead: 0, externalBodyReadFailures: 0, oversizedParts: 0,
  invalidParts: 0, decodeFailures: 0 });
 function visit(part, depth) {
  if (++parts > 100 || !part || typeof part !== 'object' || depth > 12) { diagnostics.invalidParts++; return; }
  const mime = typeof part.mimeType === 'string' ? part.mimeType.toLowerCase() : '';
  const dispositions = Array.isArray(part.headers) ? part.headers.filter(h => h?.name?.toLowerCase?.() === 'content-disposition') : [];
  if (part.filename || mime.startsWith('message/') ||
      dispositions.some(h => !/^\s*inline\s*(?:;|$)/i.test(h.value || '') || /\bfilename\s*[*=]/i.test(h.value || ''))) {
   diagnostics.skippedAttachments++; return;
  }
  const key = mime === 'text/plain' ? 'plain' : mime === 'text/html' ? 'html' : null;
  if (key) {
   let data = part.body?.data;
   if (!data && typeof part.body?.attachmentId === 'string' && part.body.attachmentId) {
    diagnostics.externalBodyParts++;
    const size = part.body.size;
    if (!Number.isSafeInteger(size) || size < 0) { diagnostics.invalidParts++; return; }
    if (size > maxBytes - bytes || fetches >= 4) { diagnostics.oversizedParts++; return; }
    if (!fetchBody) { diagnostics.missingInlineData++; return; }
    fetches++;
    try { data = fetchBody(part.body.attachmentId)?.data; }
    catch { diagnostics.externalBodyReadFailures++; return; }
    if (!data) { diagnostics.missingInlineData++; return; }
    diagnostics.externalBodiesRead++;
   }
   if (typeof data !== 'string' || !data.length) {
    if ((data != null && typeof data !== "string") || part.body?.size > 0) diagnostics.missingInlineData++;
   } else if (data.length > maxEncoded) diagnostics.oversizedParts++;
   else {
    try {
     const unpadded = data.replace(/=+$/, '');
     if (!/^[A-Za-z0-9_-]+={0,2}$/.test(data) || unpadded.length % 4 === 1) throw new Error();
     const size = Math.floor(unpadded.length * 3 / 4);
     if (size > maxBytes - bytes) { diagnostics.oversizedParts++; return; }
     const decoded = Utilities.newBlob(Utilities.base64DecodeWebSafe(unpadded.padEnd(Math.ceil(unpadded.length / 4) * 4, '='))).getDataAsString('UTF-8');
     bytes += size;
     bodies[key] += '\n' + decoded;
     diagnostics[key + 'Parts']++;
    } catch { diagnostics.decodeFailures++; }
   }
  }
  if (Array.isArray(part.parts)) {
   for (const child of part.parts) {
    if (parts >= 100) { diagnostics.invalidParts++; break; }
    visit(child, depth + 1);
   }
  } else if (part.parts != null) diagnostics.invalidParts++;
 }
 visit(payload, 0);
 diagnostics.complete = !(diagnostics.missingInlineData || diagnostics.oversizedParts || diagnostics.invalidParts ||
  diagnostics.decodeFailures || diagnostics.externalBodyReadFailures);
 return bodies;
}

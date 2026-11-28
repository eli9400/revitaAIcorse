function messageBodies(payload, diagnostics = {}) {
 const bodies = { plain: '', html: '' };
 Object.assign(diagnostics, { plainParts: 0, htmlParts: 0, skippedAttachments: 0, missingInlineData: 0, oversizedParts: 0, invalidParts: 0, decodeFailures: 0 });
 function visit(part, depth) {
  if (!part || typeof part !== 'object' || depth > 12) { diagnostics.invalidParts++; return; }
  if (part.filename) { diagnostics.skippedAttachments++; return; }
  const mime = typeof part.mimeType === 'string' ? part.mimeType.toLowerCase() : '';
  const key = mime === 'text/plain' ? 'plain' : mime === 'text/html' ? 'html' : null;
  if (key) {
   const data = part.body?.data;
   if (typeof data !== 'string' || !data.length) {
    if (part.body?.attachmentId || part.body?.size > 0) diagnostics.missingInlineData++;
   } else if (data.length > 350000) diagnostics.oversizedParts++;
   else {
    try {
     const unpadded = data.replace(/=+$/, '');
     if (!/^[A-Za-z0-9_-]+={0,2}$/.test(data) || unpadded.length % 4 === 1) throw new Error();
     const padded = unpadded.padEnd(Math.ceil(unpadded.length / 4) * 4, '=');
     const decoded = Utilities.newBlob(Utilities.base64DecodeWebSafe(padded)).getDataAsString('UTF-8');
     bodies[key] += '\n' + decoded;
     diagnostics[key + 'Parts']++;
    } catch { diagnostics.decodeFailures++; }
   }
  }
  if (Array.isArray(part.parts)) part.parts.forEach(child => visit(child, depth + 1));
  else if (part.parts != null) diagnostics.invalidParts++;
 }
 visit(payload, 0);
 diagnostics.complete = !diagnostics.missingInlineData && !diagnostics.oversizedParts && !diagnostics.invalidParts && !diagnostics.decodeFailures;
 return bodies;
}

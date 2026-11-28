import { Buffer } from "node:buffer";
import { dkimVerify } from "npm:mailauth@8.1.0/lib/dkim/verify.js";
import libmime from "npm:libmime@5.6.4";

export const maxMessageBytes = 262500;
const domain = "rivhit.co.il";
const sender = "donotreply@" + domain;
type Resolver = (name: string, type: string) => Promise<string[][]>;

const noKey = () => Object.assign(new Error("No permitted DKIM key"), { code: "ENOTFOUND" });

export async function resolveRivhitTxt(name: string, type: string): Promise<string[][]> {
  if (type !== "TXT" || name.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+_domainkey\.rivhit\.co\.il$/i.test(name)) throw noKey();
  const url = new URL("https://dns.google/resolve");
  url.searchParams.set("name", name);
  url.searchParams.set("type", "TXT");
  url.searchParams.set("edns_client_subnet", "0.0.0.0/0");
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(3500) });
  if (!response.ok) throw new Error("DNS lookup failed");
  const body = await response.json();
  if (body.Status !== 0 || body.TC || !Array.isArray(body.Answer)) throw noKey();
  const records = body.Answer.filter((item: { type: number }) => item.type === 16);
  if (records.length !== 1 || typeof records[0].data !== "string" || records[0].data.length > 4096) throw noKey();
  const data: string = records[0].data;
  if (!data.startsWith('"')) return [[data]];
  if (!/^(?:"[^"\\]*"\s*)+$/.test(data)) throw noKey();
  return [[...data.matchAll(/"([^"\\]*)"/g)].map(match => match[1])];
}

export async function verifyRivhitMessage(
  bytes: Uint8Array, resolver: Resolver = resolveRivhitTxt,
) {
  const reject = (code: string) => ({ verified: false, code });
  if (!bytes.length || bytes.length > maxMessageBytes) return reject("DKIM_MESSAGE_SIZE");
  const raw = Buffer.from(bytes);
  const separator = raw.indexOf("\r\n\r\n");
  if (separator < 0 || separator > 32768) return reject("DKIM_HEADER_FORMAT");
  const top = raw.subarray(0, separator).toString("latin1").replace(/\r\n[ \t]+/g, " ");
  const headers = new Map<string, string[]>();
  for (const line of top.split("\r\n")) {
    const match = /^([!-9;-~]+):[ \t]*([^\r\n]*)$/.exec(line);
    if (!match) return reject("DKIM_HEADER_FORMAT");
    const key = match[1].toLowerCase();
    headers.set(key, [...(headers.get(key) ?? []), match[2].trim()]);
  }
  const required = ["from", "subject", "content-type"];
  const optional = ["mime-version", "content-transfer-encoding", "date", "message-id", "content-disposition"];
  if ([...required, ...optional].some(name => (headers.get(name)?.length ?? 0) > 1)) return reject("DKIM_DUPLICATE_HEADERS");
  if (required.some(name => !headers.get(name)?.length) || headers.get("mime-version")?.[0] !== "1.0") return reject("DKIM_MIME_HEADERS_INVALID");
  if (libmime.decodeWords(headers.get("subject")![0]).trim() !== "פרטי עסקה שבוצעה") return reject("DKIM_SUBJECT_MISMATCH");
  const signatures = headers.get("dkim-signature")?.length ?? 0;
  if (!signatures || signatures > 6) return reject("DKIM_SIGNATURE_COUNT");

  // MIME-Version is constrained to a single literal value. Other MIME
  // headers that affect parsing must be covered by the verified signature.
  const signedRequired = [...required, ...["content-transfer-encoding", "content-disposition"].filter(name => headers.has(name))];
  // Rivhit currently publishes a 1024-bit RSA key, the RFC 8301 minimum.
  const result = await dkimVerify(raw, { strict: true, minBitLength: 1024, resolver });
  if (result.headerFrom.length !== 1 || result.headerFrom[0].toLowerCase() !== sender) return reject("DKIM_SENDER_MISMATCH");
  const verified = result.results.some(entry => {
    const keys = String(entry.signingHeaders?.keys ?? "").toLowerCase().split(/\s*[:,]\s*/);
    return entry.status.result === "pass" && entry.signingDomain?.toLowerCase() === domain &&
      entry.canonBodyLengthLimited === false && !entry.status.testing &&
      signedRequired.every(name => keys.includes(name));
  });
  return verified ? { verified: true, code: "DKIM_VERIFIED" } : reject("DKIM_SIGNATURE_UNVERIFIED");
}

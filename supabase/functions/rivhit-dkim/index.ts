import { endpoint, env, HttpError, limitedBody, service, uuid } from "../_shared/http.ts";
import { validSignature } from "../rivhit-email-payment/signature.ts";
import { maxMessageBytes, verifyRivhitMessage } from "./verify.ts";

endpoint(async request => {
  const time = request.headers.get("x-rivhit-timestamp") ?? "";
  const nonce = request.headers.get("x-rivhit-nonce") ?? "";
  const signature = request.headers.get("x-rivhit-signature") ?? "";
  if (!uuid.test(nonce)) throw new HttpError(401);
  const body = await limitedBody(request, Math.ceil(maxMessageBytes / 3) * 4 + 32);
  if (!await validSignature(env("RIVHIT_EMAIL_WEBHOOK_SECRET"), time, nonce, body, signature)) throw new HttpError(401);
  const parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
  if (typeof parsed?.raw !== "string" || !/^[a-zA-Z0-9_-]+={0,2}$/.test(parsed.raw)) throw new HttpError(400);
  const { data, error } = await service().rpc("ingest_rivhit_receipt", {
    request_nonce: nonce,
    payload: { source: "connection-check" },
  });
  if (error) throw new HttpError(503);
  if (data !== "ready") throw new HttpError(409);
  const raw = Uint8Array.from(atob(parsed.raw.replace(/-/g, "+").replace(/_/g, "/")), character => character.charCodeAt(0));
  return await verifyRivhitMessage(raw);
}, false);

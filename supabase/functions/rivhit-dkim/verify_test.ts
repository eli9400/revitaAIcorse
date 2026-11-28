import { Buffer } from "node:buffer";
import { generateKeyPairSync } from "node:crypto";
import assert from "node:assert/strict";
import { dkimSign } from "npm:mailauth@8.1.0/lib/dkim/sign.js";
import { verifyRivhitMessage } from "./verify.ts";

Deno.test("validates a full-body Rivhit signature and rejects modified content and ambiguous headers", async () => {
  const keys = generateKeyPairSync("rsa", { modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "der" },
  });
  const sender = "From: donotreply@rivhit.co.il";
  const fixture = [
    sender,
    "Subject: =?UTF-8?B?" + Buffer.from("פרטי עסקה שבוצעה").toString("base64") + "?=",
    "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "", "Synthetic receipt", "",
  ].join("\r\n");
  const sign = async (body: string, maxBodyLength?: number, headerList?: string) => {
    const result = await dkimSign(Buffer.from(body), {
      strict: true, headerList,
      signatureData: [{ signingDomain: "rivhit.co.il", selector: "fixture",
        privateKey: keys.privateKey, maxBodyLength }],
    });
    assert.ok(result.signatures);
    return result.signatures + body;
  };
  const resolver = (name: string, type: string) => {
    assert.equal(name, "fixture._domainkey.rivhit.co.il");
    assert.equal(type, "TXT");
    return Promise.resolve([["v=DKIM1; k=rsa; p=" + Buffer.from(keys.publicKey).toString("base64")]]);
  };
  const check = (value: string) => verifyRivhitMessage(Buffer.from(value), resolver);
  const original = await sign(fixture);
  assert.deepEqual(await check(original), { verified: true, code: "DKIM_VERIFIED" });
  assert.equal((await check(original.replace("Synthetic receipt", "Modified receipt"))).verified, false);
  assert.equal((await check(original + "Unsigned extra line\r\n")).verified, false);
  assert.equal((await check(original.replace(sender, sender + "\r\n" + sender))).code, "DKIM_DUPLICATE_HEADERS");
  assert.equal((await check(original.replace("MIME-Version: 1.0", "MIME-Version: 2.0"))).verified, false);
  assert.equal((await check(await sign(fixture.replace(sender, "From: forged@rivhit.co.il")))).code, "DKIM_SENDER_MISMATCH");
  assert.equal((await check(await sign(fixture, 5))).verified, false);
  assert.equal((await check(await sign(fixture, undefined, "from:subject"))).verified, false);
});

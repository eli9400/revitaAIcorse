import { test, expect } from "vitest";
import { readFile } from "node:fs/promises";
import { createContext, runInContext } from "node:vm";
import { createHmac } from "node:crypto";
import { validSignature } from "../supabase/functions/rivhit-email-payment/signature";
test("Apps Script synthetic Gmail, parser and retry fixtures", async () => {
  const context = createContext({
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      Charset: { UTF_8: "UTF-8" },
      computeHmacSha256Signature: (body: string, secret: string) =>
        Array.from(createHmac("sha256", secret).update(body).digest()),
    },
  });
  for (const f of [
    "Config",
    "EmailParser",
    "Security",
    "PaymentProcessor",
    "Tests",
  ])
    runInContext(
      await readFile("integrations/google-apps-script/" + f + ".gs", "utf8"),
      context,
    );
  expect(() => runInContext("runSyntheticTests()", context)).not.toThrow();
});
test("signatures cover exact bytes, timestamp and nonce", async () => {
  const body = new TextEncoder().encode('{"name":"ריווחית"}');
  const now = 1795860000000,
    time = String(now / 1000),
    nonce = crypto.randomUUID(),
    secret = "a".repeat(64);
  const sign = createHmac("sha256", secret)
    .update(time + "." + nonce + ".")
    .update(body)
    .digest("hex");
  expect(await validSignature(secret, time, nonce, body, sign, now)).toBe(true);
  expect(
    await validSignature(secret, time, nonce, body, "f".repeat(64), now),
  ).toBe(false);
  expect(
    await validSignature(secret, time, crypto.randomUUID(), body, sign, now),
  ).toBe(false);
  expect(
    await validSignature(secret, time, nonce, body, sign, now + 310000),
  ).toBe(false);
  expect(
    await validSignature(
      secret,
      time,
      nonce,
      new Uint8Array([...body, 32]),
      sign,
      now,
    ),
  ).toBe(false);
});

test("historical Apps Script dry run reads a bounded window without labels or posting", async () => {
  const query: string[] = [];
  const context = createContext({
    console: { log: () => undefined },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => undefined,
      }),
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (name: string) =>
          ({
            RIVHIT_START_AT: "2026-11-23T00:00:00+02:00",
            RIVHIT_DRY_RUN_END_AT: "2026-11-24T00:00:00+02:00",
            RIVHIT_MODE: "dry-run",
          })[name],
      }),
    },
    Gmail: {
      Users: {
        Messages: {
          list: (_user: string, request: { q: string }) => {
            query.push(request.q);
            return { messages: [{ id: "synthetic" }] };
          },
          get: () => ({
            internalDate: Date.parse("2026-11-24T00:00:00+02:00"),
            payload: { headers: [] },
          }),
        },
      },
    },
  });
  for (const f of ["Config", "Code", "Mime"]) {
    runInContext(
      await readFile("integrations/google-apps-script/" + f + ".gs", "utf8"),
      context,
    );
  }
  expect(runInContext("dryRun()", context)).toMatchObject({
    error: 0,
    exactSubject: 0,
    pending: 0,
  });
  expect(query).toHaveLength(1);
  expect(query[0]).toContain("before:");
  expect(query[0]).not.toContain("-label:");
});

test("dry run diagnoses an empty header and MIME without echoing fixture data", async () => {
  const logs: string[] = [];
  const privateMarker = "private-fixture@example.test";
  const header = (name: string, value?: string) => ({ name, value });
  const headers = [
    header("Subject", "פרטי עסקה שבוצעה"),
    header("X-Empty"),
    header("From", "donotreply@rivhit.co.il"),
    header(
      "Received",
      "from relay.rivhit.co.il by mx.google.com with ESMTPS id fixture",
    ),
    header(
      "Authentication-Results",
      "mx.google.com; spf=pass smtp.mailfrom=donotreply@rivhit.co.il; dkim=pass header.i=@rivhit.co.il; dmarc=pass header.from=rivhit.co.il",
    ),
  ];
  const context = createContext({
    console: { log: (record: string) => logs.push(record) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key: string) =>
          key === "RIVHIT_START_AT" ? "2026-11-23T00:00:00+02:00" : null,
      }),
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => undefined,
      }),
    },
    Gmail: {
      Users: {
        Messages: {
          list: () => ({ messages: [{ id: privateMarker }] }),
          get: () => ({
            internalDate: Date.parse("2026-11-23T09:00:00+02:00"),
            payload: {
              headers,
              mimeType: "multipart/alternative",
              parts: [
                { mimeType: "text/html", body: { data: "!bad" } },
                {
                  mimeType: "text/plain",
                  body: {
                    data: Buffer.from(
                      "סיכום פרטי עסקה\nבונים בית ברוויט עם AI\n" +
                        privateMarker,
                    ).toString("base64url"),
                  },
                },
              ],
            },
          }),
        },
      },
    },
    Utilities: {
      base64DecodeWebSafe: (v: string) => Buffer.from(v, "base64url"),
      newBlob: (v: Buffer) => ({ getDataAsString: () => v.toString("utf8") }),
    },
    headers,
    privateMarker,
  });
  for (const file of ["Config", "Code", "Mime", "EmailParser", "Security"]) {
    runInContext(
      await readFile("integrations/google-apps-script/" + file + ".gs", "utf8"),
      context,
    );
  }
  expect(runInContext("dryRun()", context)).toMatchObject({
    authenticatedSource: 1,
    courseCandidate: 1,
    review: 1,
    error: 0,
  });
  expect(JSON.parse(logs[0])).toMatchObject({
    authentication: {
      code: "AUTH_VERIFIED",
      spfAligned: true,
      dkimAligned: true,
      dmarcAligned: true,
    },
    mime: { plainParts: 1, decodeFailures: 1, complete: false },
    product: { html: false, plain: true },
    transaction: { plain: { code: "DETAILS_FIELDS_MISSING" } },
  });
  expect(logs.join("\n")).not.toContain(privateMarker);
  expect(
    runInContext(
      "const diagnostics = {}; gmailAuthentic([...headers, { name: 'Received' }], diagnostics); diagnostics.code",
      context,
    ),
  ).toBe("AUTH_HEADERS_INVALID");
  runInContext(
    "gmailAuthentic = () => { throw new TypeError(privateMarker); }; dryRun();",
    context,
  );
  expect(JSON.parse(logs[2])).toMatchObject({
    error: {
      stage: "authentication",
      type: "TypeError",
      code: "AUTH_CHECK_FAILED",
    },
  });
  expect(logs.join("\n")).not.toContain(privateMarker);
});

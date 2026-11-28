import { test, expect } from "vitest";
import { readFile } from "node:fs/promises";
import { createContext, runInContext } from "node:vm";
import { createHmac } from "node:crypto";
import { validSignature } from "../supabase/functions/rivhit-email-payment/signature";

test("production pilot writes and replays exactly the selected eligible message", async () => {
  const calls: [boolean, string | undefined][] = [];
  const context = createContext({
    console: { log() {} },
    settings: () => ({ enabled: false, dryRunEnd: 1 }),
    scanRivhit: (
      dry: boolean,
      pilot: { messageId?: string; candidateId?: string; complete?: boolean },
    ) => {
      calls.push([dry, pilot.messageId]);
      if (dry) {
        pilot.candidateId = "synthetic";
        pilot.complete = true;
        return { exactSubject: 1, wouldApprove: 1, error: 0 };
      }
      return {
        matched: calls.length === 2 ? 1 : 0,
        pending: 0,
        duplicate: calls.length === 3 ? 1 : 0,
        error: 0,
      };
    },
  });
  runInContext(
    await readFile("integrations/google-apps-script/Pilot.gs", "utf8"),
    context,
  );
  expect(runInContext("runRivhitPilot()", context)).toMatchObject({
    matched: 1,
    repeatDuplicate: 1,
  });
  expect(calls).toEqual([
    [true, undefined],
    [false, "synthetic"],
    [false, "synthetic"],
  ]);
  calls.length = 0;
  runInContext(
    "scanRivhit = () => ({exactSubject:2,wouldApprove:1,error:0});",
    context,
  );
  expect(() => runInContext("runRivhitPilot()", context)).toThrow(
    "exactly one",
  );
  expect(calls).toEqual([]);
});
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
  runInContext(
    'const gmailRestList = options => Gmail.Users.Messages.list("me", options); const gmailRestMessage = id => Gmail.Users.Messages.get("me", id);',
    context,
  );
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
  runInContext(
    'const gmailRestList = options => Gmail.Users.Messages.list("me", options); const gmailRestMessage = id => Gmail.Users.Messages.get("me", id); const gmailRestErrorCode = () => null;',
    context,
  );
  for (const file of [
    "Config",
    "Code",
    "Mime",
    "EmailParser",
    "ItemTable",
    "Security",
  ]) {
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

test("Gmail external MIME bodies are fetched selectively through nested multipart data", async () => {
  const context = createContext({
    Utilities: {
      base64DecodeWebSafe: (v: string) => Buffer.from(v, "base64url"),
      newBlob: (v: Buffer) => ({ getDataAsString: () => v.toString("utf8") }),
    },
    encoded: Buffer.from("synthetic text").toString("base64url"),
  });
  runInContext(
    await readFile("integrations/google-apps-script/Mime.gs", "utf8"),
    context,
  );
  const result = runInContext(
    `
    const calls=[], stats={};
    const payload={mimeType:"multipart/mixed",parts:[
      {mimeType:"multipart/alternative",parts:[{mimeType:"text/html",body:{attachmentId:"body",size:14}}]},
      {mimeType:"application/pdf",body:{attachmentId:"pdf",size:50}},
      {mimeType:"text/plain",filename:"named.txt",body:{attachmentId:"named",size:10}},
      {mimeType:"text/plain",headers:[{name:"Content-Disposition",value:"attachment"}],body:{attachmentId:"explicit",size:10}},
      {mimeType:"message/rfc822",parts:[{mimeType:"text/plain",body:{attachmentId:"forwarded",size:10}}]}
    ]};
    const body=messageBodies(payload,stats,id=>{calls.push(id);return {data:encoded};});
    const failed={};
    messageBodies(payload,failed,()=>{throw new Error("synthetic unavailable");});
    const missing={};
    messageBodies({mimeType:"text/plain",body:{size:10}},missing,()=>{throw new Error("unexpected fetch");});
    const large={};
    messageBodies({mimeType:"text/html",body:{size:300000,attachmentId:"large"}},large,id=>calls.push(id));
    ({calls,stats,body,failed,missing,large})
  `,
    context,
  );
  expect(result.calls).toEqual(["body"]);
  expect(result.body.html).toContain("synthetic text");
  expect(result.stats).toMatchObject({
    externalBodyParts: 1,
    externalBodiesRead: 1,
    htmlParts: 1,
    skippedAttachments: 3,
    complete: true,
  });
  expect(result.failed).toMatchObject({
    externalBodyReadFailures: 1,
    complete: false,
  });
  expect(result.missing).toMatchObject({
    missingInlineData: 1,
    complete: false,
  });
  expect(result.large).toMatchObject({ oversizedParts: 1, complete: false });
});

test("Gmail reports safe relative positions but rejects upstream and duplicate results", async () => {
  const context = createContext({});
  for (const file of ["Config", "Security"])
    runInContext(
      await readFile("integrations/google-apps-script/" + file + ".gs", "utf8"),
      context,
    );
  const results = runInContext(
    `
    const from={name:"From",value:RIVHIT.sender};
    const ingress={name:"Received",value:"from relay.example.test by mx.google.com with ESMTPS id fixture"};
    const upstream={name:"Received",value:"from sender.example.test by relay.example.test with SMTP"};
    const auth={name:"Authentication-Results",value:"mx.google.com; spf=pass smtp.mailfrom=private-fixture@example.test; dkim=pass header.i=@rivhit.co.il; dmarc=fail header.from=rivhit.co.il"};
    const verify=headers=>{const details={};return {verified:gmailAuthentic(headers,details),details};};
    ({after:verify([from,ingress,upstream,auth]),above:verify([from,auth,ingress,upstream]),duplicate:verify([from,ingress,auth,upstream,auth]),inside:verify([from,ingress,auth,upstream])})
  `,
    context,
  );
  expect(results.after).toMatchObject({
    verified: false,
    details: {
      authenticationResultsCount: 1,
      googleAuthservFound: true,
      rejectionReason: "NO_RESULTS_IN_INGRESS_BLOCK",
      reportedMethods: { spf: ["pass"], dkim: ["pass"], dmarc: ["fail"] },
      authenticationResultsPositions: [
        { receivedBefore: 2, relativeToGoogleIngress: "belowNextReceived" },
      ],
    },
  });
  expect(
    results.above.details.authenticationResultsPositions[0]
      .relativeToGoogleIngress,
  ).toBe("above");
  expect(results.above.verified).toBe(false);
  expect(results.duplicate.details.rejectionReason).toBe(
    "DUPLICATE_GOOGLE_RESULTS",
  );
  expect(results.inside).toMatchObject({
    verified: false,
    details: { trustedResults: true, code: "AUTH_ALIGNMENT_FAILED" },
  });
  expect(JSON.stringify(results)).not.toContain("private-fixture");
});

test("raw Gmail fallback decodes bounded multipart body without trusting raw auth or forwarding attachments", async () => {
  const marker = "synthetic-private-text";
  const body = [
    "Content-Type: multipart/mixed; boundary=fixture",
    "",
    "--fixture",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: quoted-printable",
    "",
    "hello=20" + marker,
    "--fixture",
    "Content-Type: text/html; charset=UTF-8",
    "Content-Disposition: attachment",
    "",
    "<b>attached</b>",
    "--fixture--",
  ].join("\r\n");
  const raw = Buffer.from(body).toString("base64url");
  const context = createContext({
    raw,
    Utilities: {
      base64DecodeWebSafe: (s: string) =>
        Array.from(Buffer.from(s, "base64url")),
      newBlob: (bytes: number[]) => ({
        getDataAsString: (charset: string) =>
          Buffer.from(bytes).toString(
            charset.toLowerCase() === "iso-8859-1" ? "latin1" : "utf8",
          ),
      }),
    },
  });
  for (const file of ["RawMime", "Mime", "Config", "Security"])
    runInContext(
      await readFile("integrations/google-apps-script/" + file + ".gs", "utf8"),
      context,
    );
  const result = runInContext(
    `
    const d={}, rejected={}, empty={};
    messageBodies({mimeType:"text/plain",body:{size:100}},empty);
    const decoded=rawMessageBodies(()=>({raw}),200,d);
    rawMessageBodies(()=>{throw new Error("unexpected read");},999999,rejected);
    const from={name:"From",value:RIVHIT.sender};
    const ingress={name:"Received",value:"from relay.example.test by mx.google.com with ESMTPS id fixture"};
    const google={name:"Authentication-Results",value:"mx.google.com; spf=pass smtp.mailfrom=rivhit.co.il; dkim=pass header.i=@rivhit.co.il; dmarc=pass header.from=rivhit.co.il"};
    const upstream={name:"Authentication-Results",value:"relay.example.test; spf=pass"};
    const auth={}, forged={};
    const eligible=gmailAuthentic([from,ingress,google,upstream],auth);
    const extraHop={name:"Received",value:"from sender.example.test by relay.example.test with SMTP"};
    const spoofed=gmailAuthentic([from,ingress,extraHop,google],forged);
    ({decoded,d,rejected,empty,eligible,auth,spoofed,forged})
  `,
    context,
  );
  expect(result.decoded.plain).toContain("hello " + marker);
  expect(result.decoded.html).toBe("");
  expect(result.d).toMatchObject({
    fallbackMethod: "gmail-api-raw",
    fallbackDecoded: true,
    fallbackCode: "RAW_BODY_DECODED",
  });
  expect(JSON.stringify(result.d)).not.toContain(marker);
  expect(result.empty.missingInlineData).toBe(1);
  expect(result.rejected.fallbackCode).toBe("RAW_SIZE_UNSAFE");
  expect(result.eligible).toBe(false);
  expect(result.auth.rejectionReason).toBe("GOOGLE_PROVENANCE_AMBIGUOUS");
  expect(result.spoofed).toBe(false);
});

test("Gmail access diagnostics compare masked and unmasked requests without logging responses", async () => {
  const privateValue = "synthetic-private";
  const advanced: object[] = [];
  const rest: URL[] = [];
  const logs: string[] = [];
  const scopeChecks: string[][] = [];
  const context = createContext({
    console: { log: (value: string) => logs.push(value) },
    ScriptApp: {
      AuthMode: { FULL: "full" },
      AuthorizationStatus: { NOT_REQUIRED: "granted", REQUIRED: "required" },
      getAuthorizationInfo: (_mode: string, scopes: string[]) => {
        scopeChecks.push(scopes);
        return { getAuthorizationStatus: () => "granted" };
      },
      getOAuthToken: () => privateValue,
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key: string) =>
          key === "RIVHIT_START_AT" ? "2026-11-23T00:00:00+02:00" : null,
      }),
    },
    Gmail: {
      Users: {
        Messages: {
          list: () => ({ messages: [{ id: privateValue }] }),
          get: (
            _user: string,
            _id: string,
            options: { format: string; fields?: string },
          ) => {
            advanced.push(options);
            if (options.format === "metadata")
              return {
                internalDate: Date.parse("2026-11-23T09:00:00+02:00"),
                payload: {
                  headers: [{ name: "Subject", value: "פרטי עסקה שבוצעה" }],
                },
              };
            if (options.format === "raw") return { raw: privateValue };
            return {
              payload: {
                parts: [
                  { body: { data: privateValue } },
                  { body: { attachmentId: privateValue } },
                ],
              },
            };
          },
        },
      },
    },
    UrlFetchApp: {
      fetch: (url: string, opts: { headers: { Authorization: string } }) => {
        const path = new URL(url);
        rest.push(path);
        expect(path.hostname).toBe("gmail.googleapis.com");
        expect(opts.headers.Authorization).toBe("Bearer " + privateValue);
        if (path.searchParams.get("format") === "raw")
          return {
            getResponseCode: () => 403,
            getContentText: () => {
              throw new Error(privateValue);
            },
          };
        return {
          getResponseCode: () => 200,
          getContentText: () =>
            JSON.stringify({ payload: { body: { data: privateValue } } }),
        };
      },
    },
  });
  for (const file of ["Config", "GmailAccess", "GmailRest"])
    runInContext(
      await readFile("integrations/google-apps-script/" + file + ".gs", "utf8"),
      context,
    );
  const report = runInContext("diagnoseGmailAccess()", context);
  expect(scopeChecks).toEqual([
    ["https://www.googleapis.com/auth/gmail.modify"],
  ]);
  expect(advanced.slice(1)).toEqual([
    { format: "full" },
    { format: "full", fields: "payload" },
    { format: "raw" },
    { format: "raw", fields: "raw" },
  ]);
  expect(rest.map((x) => x.searchParams.get("fields"))).toEqual([
    null,
    "payload",
    null,
    "raw",
  ]);
  expect(report).toMatchObject({
    oauthCode: "GMAIL_MODIFY_GRANTED",
    advanced: {
      fullWithoutFields: {
        success: true,
        hasBodyData: true,
        hasAttachmentId: true,
        mimeParts: 3,
      },
      rawWithFields: {
        success: true,
        hasRaw: true,
        rawLength: privateValue.length,
      },
    },
    rest: {
      fullWithFields: { success: true, hasBodyData: true },
      rawWithoutFields: { success: false, code: "GMAIL_HTTP_403" },
    },
  });
  expect(logs).toHaveLength(1);
  expect(logs[0]).not.toContain(privateValue);
});

test("REST dry run retries transient reads and sends decoded ambiguous receipts to review", async () => {
  const logs: string[] = [];
  const calls: string[] = [];
  const delays: number[] = [];
  const syntheticBody = [
    "סיכום פרטי עסקה",
    "תאריך ושעה: 23/11/2026 11:30",
    "כתובת דוא״ל: synthetic@example.test",
    "תיאור פריט: בונים בית ברוויט עם AI",
    "כמות: 1",
    "סכום שחויב: 50.00",
    "מטבע: ש״ח",
    "מספר שובר: 12",
    "מספר מסוף: 2363256",
    "שם מסוף: עצמאי שכיר בע״מ",
    "סוג עסקה: חיוב",
  ].join("\n");
  const msg = {
    internalDate: Date.parse("2026-11-23T11:00:00+02:00"),
    payload: {
      mimeType: "multipart/alternative",
      headers: [
        { name: "Subject", value: "פרטי עסקה שבוצעה" },
        { name: "From", value: "donotreply@rivhit.co.il" },
        {
          name: "Received",
          value:
            "from relay.example.test by mx.google.com with ESMTPS id fixture",
        },
        {
          name: "Authentication-Results",
          value:
            "mx.google.com; spf=pass smtp.mailfrom=rivhit.co.il; dkim=pass header.i=@rivhit.co.il; dmarc=pass header.from=rivhit.co.il",
        },
        {
          name: "Authentication-Results",
          value: "relay.example.test; spf=pass",
        },
      ],
      parts: [
        {
          mimeType: "text/plain",
          body: {
            attachmentId: "body",
            size: Buffer.byteLength(syntheticBody),
          },
        },
      ],
    },
  };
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
    ScriptApp: { getOAuthToken: () => "synthetic-token" },
    Utilities: {
      sleep: (ms: number) => delays.push(ms),
      base64DecodeWebSafe: (value: string) => Buffer.from(value, "base64url"),
      newBlob: (value: Buffer) => ({
        getDataAsString: () => value.toString("utf8"),
      }),
    },
    UrlFetchApp: {
      fetch: (
        url: string,
        options: { followRedirects: boolean; method?: string },
      ) => {
        const u = new URL(url);
        if (
          u.hostname !== "gmail.googleapis.com" ||
          options.followRedirects ||
          options.method
        )
          throw new Error("Unexpected call");
        calls.push(u.pathname + u.search);
        if (calls.length === 1) return { getResponseCode: () => 503 };
        const response = u.pathname.endsWith("/attachments/body")
          ? { data: Buffer.from(syntheticBody).toString("base64url") }
          : u.searchParams.get("format") === "full"
            ? msg
            : { messages: [{ id: "synthetic-id" }] };
        return {
          getResponseCode: () => 200,
          getContentText: () => JSON.stringify(response),
        };
      },
    },
  });
  for (const file of [
    "Config",
    "GmailRest",
    "Code",
    "Mime",
    "RawMime",
    "EmailParser",
    "ItemTable",
    "Security",
  ])
    runInContext(
      await readFile("integrations/google-apps-script/" + file + ".gs", "utf8"),
      context,
    );
  runInContext("parseRivhitDate = () => '2026-11-23T09:30:00Z';", context);
  expect(runInContext("dryRun()", context)).toMatchObject({
    review: 1,
    pending: 0,
    matched: 0,
    authenticatedSource: 0,
    courseCandidate: 1,
    validPaymentDetails: 1,
    error: 0,
  });
  expect(delays).toEqual([1000]);
  expect(calls.slice(2)).toEqual([
    "/gmail/v1/users/me/messages/synthetic-id?format=full",
    "/gmail/v1/users/me/messages/synthetic-id/attachments/body",
  ]);
  expect(JSON.parse(logs[0])).toMatchObject({
    authentication: { rejectionReason: "GOOGLE_PROVENANCE_AMBIGUOUS" },
    mime: { transport: "gmail-rest", bodyDecoded: true, externalBodiesRead: 1 },
  });
  expect(logs.join(" ")).not.toContain("synthetic@example.test");
});

test("Rivhit HTML reads a nested item table by column and rejects additional lines", async () => {
  const fields = [
    ["תאריך ושעה", "23/11/2026 11:30"],
    ["שם פרטי", "Synthetic"],
    ["שם משפחה", "Fixture"],
    ["כתובת דוא&quot;ל", "buyer@example.test"],
    ["סכום שחויב", "50.00"],
    ["מטבע", "ש&quot;ח"],
    ["מספר שובר", "72"],
    ["מספר מסוף", "2363256"],
    ["שם מסוף", "עצמאי שכיר בע&quot;מ"],
  ]
    .map(
      ([label, value]) =>
        "<tr><td>" + label + "</td><td>" + value + "</td></tr>",
    )
    .join("");
  const header =
    "<tr><td>תיאור פריט</td><td>כמות</td><td>מחיר</td><td>סה&quot;כ לשורה</td></tr>";
  const line =
    "<tr><td><span>בונים&nbsp;בית</span> <bdi>ברוויט עם &#x200f;AI</bdi></td><td>1</td><td>50.00</td><td>50.00</td></tr>";
  const markup = (rows: string) =>
    "<h1>סיכום פרטי עסקה</h1><table dir='rtl'><tr><td><table>" +
    header +
    rows +
    "</table></td></tr>" +
    fields +
    "</table>";
  const context = createContext({
    single: markup(line),
    confirmedTemplate: markup(line) + "<p>סוג עסקה: אשראי רגיל</p>",
    extra: markup(line + line),
    conflict: markup(
      line.replace(
        "<td>50.00</td><td>50.00</td>",
        "<td>51.00</td><td>50.00</td>",
      ),
    ),
  });
  for (const file of ["Config", "EmailParser", "ItemTable"])
    runInContext(
      await readFile("integrations/google-apps-script/" + file + ".gs", "utf8"),
      context,
    );
  const result = runInContext(
    `
    const date=()=> "2026-11-23T09:30:00Z";
    const run=html=>{const diagnostics={};return {parsed:parseRivhitHtml(html,date,diagnostics),diagnostics};};
    const policy=(html,verified,beforeStart=false)=>{
      const {parsed,diagnostics}=run(html);
      return {approved:applyRivhitEmailPolicy(parsed,diagnostics,verified,beforeStart),diagnostics};
    };
    const direct=confirmedTemplate.replace("אשראי רגיל","חיוב מיידי");
    ({old:(()=>{const d={};parseRivhit(htmlText(single),date,d);return d;})(),single:run(single),extra:run(extra),conflict:run(conflict),
      approved:[policy(confirmedTemplate,true),policy(direct,true)],
      unverified:policy(confirmedTemplate,false),unverifiedDirect:policy(direct,false),
      cancelledDirect:policy(direct+"<p>סטטוס עסקה: בוטלה</p>",true),
      unknownType:policy(confirmedTemplate.replace("אשראי רגיל","תשלומי קרדיט"),true),
      early:policy(confirmedTemplate,true,true),wrongPrice:policy(conflict+"<p>סוג עסקה: אשראי רגיל</p>",true),
      amountDue:policy(confirmedTemplate.replace("סכום שחויב","סכום לחיוב"),true),
      negative:["נכשלה","זיכוי","בוטלה","ממתינה","לא הושלמה","ערך לא מוכר"].map(status=>policy(confirmedTemplate+"<p>סטטוס עסקה: "+status+"</p>",true)),
      cancellationNotice:policy(confirmedTemplate+"<p>העסקה בוטלה</p>",true)
    })
  `,
    context,
  );
  for (const entry of result.approved) {
    expect(entry).toMatchObject({
      approved: true,
      diagnostics: {
        matches: { type: true },
        code: "DETAILS_PAYMENT_EMAIL_ACCEPTED",
        paymentEvidence: "DKIM_VERIFIED_RIVHIT_RECEIPT",
      },
    });
  }
  expect(result.unknownType.diagnostics.code).toBe(
    "DETAILS_TRANSACTION_TYPE_UNVERIFIED",
  );
  for (const entry of [
    result.unverified,
    result.unverifiedDirect,
    result.cancelledDirect,
    result.unknownType,
    result.early,
    result.wrongPrice,
    result.amountDue,
    ...result.negative,
    result.cancellationNotice,
  ])
    expect(entry.approved).toBe(false);
  expect(result.old).toMatchObject({
    code: "DETAILS_AMBIGUOUS",
    field: "product",
    reason: "LABEL_WITHOUT_VALUE",
  });
  expect(result.single.parsed).toMatchObject({
    review: true,
    detailsValid: true,
    payload: {
      customer_email: "buyer@example.test",
      product_name: "בונים בית ברוויט עם AI",
      amount_agorot: 5000,
      terminal_number: "2363256",
      voucher_number: "72",
      currency: "ILS",
      transaction_timestamp: "2026-11-23T09:30:00Z",
    },
  });
  expect(result.single.diagnostics).toMatchObject({
    code: "DETAILS_TRANSACTION_TYPE_UNVERIFIED",
    itemTable: { headerCount: 1, itemRows: 1 },
    candidates: { product: 1, quantity: 1, email: 1 },
  });
  expect(JSON.stringify(result.single.diagnostics)).not.toContain(
    "buyer@example.test",
  );
  expect(result.extra).toMatchObject({
    parsed: { review: true },
    diagnostics: {
      code: "DETAILS_ITEM_TABLE_AMBIGUOUS",
      reason: "MULTIPLE_ITEM_ROWS",
      candidates: { product: 2 },
    },
  });
  expect(result.extra.parsed.payload).toBeUndefined();
  expect(result.conflict).toMatchObject({
    parsed: { review: true, detailsValid: false },
    diagnostics: { matches: { price: false, lineTotal: true } },
  });
});

test("regular credit with only a claimed DKIM signature stays in review", async () => {
  const text = [
    "סיכום פרטי עסקה",
    "תאריך: 23/11/2026 09:30",
    "כתובת דוא״ל: buyer@example.test",
    "תיאור פריט: בונים בית ברוויט עם AI",
    "כמות: 1",
    "סכום שחויב: 50.00",
    "מטבע: ש״ח",
    "מספר שובר: 12",
    "מספר מסוף: 2363256",
    "שם מסוף: עצמאי שכיר בע״מ",
    "סוג עסקה: אשראי רגיל",
  ].join("\n");
  const context = createContext({ text });
  for (const file of ["Config", "EmailParser", "Security"])
    runInContext(
      await readFile("integrations/google-apps-script/" + file + ".gs", "utf8"),
      context,
    );
  const result = runInContext(
    `
  const check = (status) => {
   const d={};
   const parsed=parseRivhit(text+(status?"\\nסטטוס עסקה: "+status:""),()=>"2026-11-23T07:30:00Z",d);
   return {parsed,d};
  };
  const headers=[{name:"From",value:RIVHIT.sender},{name:"Subject",value:RIVHIT.subject},{name:"Content-Type",value:"text/html"}];
  const signature={name:"DKIM-Signature",value:"v=1; a=rsa-sha256; d=rivhit.co.il; s=synthetic; h=from:subject:content-type; bh=synthetic; b=synthetic"};
  ({missing:check(""),success:check("הצלחה"),failures:["נכשלה","זיכוי","בוטלה","ממתינה","לא הושלמה"].map(check),
    coverage:gmailDkimCoverage([...headers,signature]),
    partial:gmailDkimCoverage([...headers,{...signature,value:signature.value+"; l=100"}]),
    unaligned:gmailDkimCoverage([...headers,{...signature,value:signature.value.replace("rivhit.co.il","example.test")}])})
 `,
    context,
  );
  expect(result.missing).toMatchObject({
    parsed: { review: true, detailsValid: true },
    d: { matches: { type: true }, code: "DETAILS_PAYMENT_STATUS_UNVERIFIED" },
  });
  expect(result.success).toMatchObject({
    parsed: { review: true },
    d: { paymentEvidence: "EMAIL_STATUS_ONLY" },
  });
  for (const entry of result.failures) {
    expect(entry).toMatchObject({
      parsed: { review: true },
      d: { code: "DETAILS_NON_SUCCESS_STATUS" },
    });
    expect(entry.parsed.payload).toBeUndefined();
  }
  expect(result.coverage).toMatchObject({
    signatureCount: 1,
    eligibleCoverageClaims: 1,
    independentlyVerified: false,
  });
  expect(result.partial.eligibleCoverageClaims).toBe(0);
  expect(result.unaligned.eligibleCoverageClaims).toBe(0);
  expect(JSON.stringify(result.coverage)).not.toContain("synthetic");
});

test("a verified raw body cannot use an ambiguous multipart representation", async () => {
  const fixture = [
    "Content-Type: multipart/alternative; boundary=x",
    "MIME-Version: 1.0",
    "",
    "--x",
    "Content-Type: text/plain",
    "",
    "first synthetic body",
    "--x",
    "Content-Type: text/html",
    "",
    "<p>different synthetic body</p>",
    "--x--",
    "",
  ].join("\r\n");
  const context = createContext({
    raw: Buffer.from(fixture).toString("base64url"),
    Utilities: {
      base64DecodeWebSafe: (value: string) => Buffer.from(value, "base64url"),
      newBlob: (value: Buffer) => ({
        getDataAsString: (encoding: string) =>
          Buffer.from(value).toString(
            encoding === "ISO-8859-1" ? "latin1" : "utf8",
          ),
      }),
    },
  });
  runInContext(
    await readFile("integrations/google-apps-script/RawMime.gs", "utf8"),
    context,
  );
  const result = runInContext(
    "const d={};const bodies=rawMessageBodies(()=>({raw}),400,d,true);({bodies,d});",
    context,
  );
  expect(result.bodies).toEqual({ plain: "", html: "" });
  expect(result.d.fallbackCode).toBe("RAW_MIME_INVALID");
});

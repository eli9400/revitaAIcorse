import { afterAll, beforeAll, expect, test } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
const pg = new PGlite();
const buyer = "30000000-0000-4000-8000-000000000001";
const other = "30000000-0000-4000-8000-000000000002";
const course = "10000000-0000-4000-8000-000000000001";
const lesson = "20000000-0000-4000-8000-000000000001";
const resource = "40000000-0000-4000-8000-000000000001";
async function user(id: string) {
  await pg.exec("reset role");
  await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await pg.exec("set role authenticated");
}
beforeAll(async () => {
  await pg.exec(`
 create role anon;create role authenticated;create role service_role;
 create schema auth;create schema storage;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth,storage to anon,authenticated,service_role;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer);
 create table storage.objects(id uuid primary key,bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant select on storage.objects to authenticated;`);
  for (const file of (await readdir("supabase/migrations")).sort())
    await pg.exec(await readFile("supabase/migrations/" + file, "utf8"));
  await pg.query(
    "insert into auth.users(id,email) values($1,'buyer@example.test'),($2,'admin@example.test')",
    [buyer, other],
  );
  await pg.query(
    "insert into public.user_roles(user_id,role) values($1,'admin')",
    [other],
  );
  await pg.query(
    "update public.courses set published=true,price_agorot=1090 where id=$1",
    [course],
  );
  await pg.query("update public.lessons set published=true where id=$1", [
    lesson,
  ]);
  await pg.exec(
    "update public.site_settings set content='{" +
      '"terms":"Test terms","cancellations":"Test cancellations"' +
      "}'",
  );
  await pg.query(
    "insert into public.lesson_resources(id,lesson_id,name,object_path) values($1,$2,'File','example')",
    [resource, lesson],
  );
  await pg.exec(
    "insert into storage.objects values(gen_random_uuid(),'course-resources','example')",
  );
}, 30000);
afterAll(async () => {
  await pg.close();
});
test("roles, protected metadata, progress and direct storage are denied until trusted payment", async () => {
  await user(buyer);
  expect((await pg.query("select public.is_admin() as admin")).rows).toEqual([
    { admin: false },
  ]);
  await expect(
    pg.query("insert into public.user_roles(user_id,role) values($1,'admin')", [
      buyer,
    ]),
  ).rejects.toThrow();
  await expect(
    pg.query(
      "insert into public.enrollments(user_id,course_id) values($1,$2)",
      [buyer, course],
    ),
  ).rejects.toThrow();
  await expect(
    pg.query("select public.reserve_purchase($1,$2)", [buyer, course]),
  ).rejects.toThrow();
  await expect(
    pg.query("select public.set_student_access($1,$2,true)", [buyer, course]),
  ).rejects.toThrow();
  await expect(
    pg.query("select public.record_progress($1,true)", [lesson]),
  ).rejects.toThrow();
  expect(
    (await pg.query("select id from public.lesson_resources")).rows,
  ).toHaveLength(0);
  expect((await pg.query("select id from storage.objects")).rows).toHaveLength(
    0,
  );
  expect((await pg.query("select id from public.profiles")).rows).toEqual([
    { id: buyer },
  ]);
  await pg.exec("reset role");
  const start = await pg.query<{
    order: { id: string; price_agorot: number; is_new: boolean };
  }>('select public.reserve_purchase($1,$2) as "order"', [buyer, course]);
  const order = start.rows[0].order;
  expect(order.price_agorot).toBe(1090);
  const retry = await pg.query<{ order: { is_new: boolean } }>(
    'select public.reserve_purchase($1,$2) as "order"',
    [buyer, course],
  );
  expect(retry.rows[0].order.is_new).toBe(false);
  await pg.query(
    "update public.purchases set provider_process='42' where id=$1",
    [order.id],
  );
  await user(buyer);
  await expect(
    pg.query("select public.apply_payment_event($1,'42:2','42','paid')", [
      order.id,
    ]),
  ).rejects.toThrow();
  await pg.exec("reset role");
  const apply = () =>
    pg.query(
      "select public.apply_payment_event($1,'42:2','42','paid') as changed",
      [order.id],
    );
  expect((await apply()).rows).toEqual([{ changed: true }]);
  expect((await apply()).rows).toEqual([{ changed: false }]);
  expect(
    (await pg.query("select id from public.payment_events")).rows,
  ).toHaveLength(1);
  await user(buyer);
  expect(
    (await pg.query("select id from public.lesson_resources")).rows,
  ).toEqual([{ id: resource }]);
  expect((await pg.query("select id from storage.objects")).rows).toHaveLength(
    0,
  );
  await pg.query("select public.record_progress($1,true)", [lesson]);
  await pg.query("select public.record_progress($1,false)", [lesson]);
  expect(
    (await pg.query("select completed from public.lesson_progress")).rows,
  ).toEqual([{ completed: true }]);
  await pg.exec("reset role");
  await pg.query(
    "select public.apply_payment_event($1,'43:6','43','refunded')",
    [order.id],
  );
  await user(buyer);
  expect(
    (await pg.query("select id from public.lesson_resources")).rows,
  ).toHaveLength(0);
  await pg.exec("reset role");
});
test("admin can reorder lessons and audit a manual grant", async () => {
  await user(other);
  expect((await pg.query("select public.is_admin() as admin")).rows).toEqual([
    { admin: true },
  ]);
  await pg.query("select public.update_lesson($1,$2,null,null)", [
    lesson,
    { position: 2, title: "Edited", description: "", published: true },
  ]);
  expect(
    (
      await pg.query("select position from public.lessons where id=$1", [
        lesson,
      ])
    ).rows,
  ).toEqual([{ position: 2 }]);
  await pg.query("select public.set_student_access($1,$2,true)", [
    buyer,
    course,
  ]);
  expect(
    (
      await pg.query(
        "select action from public.audit_logs where action='student_access'",
      )
    ).rows,
  ).toHaveLength(1);
  await pg.exec("reset role");
});

test("Rivhit is replay-safe, waits for verified accounts, and revokes on refund", async () => {
  const waiting = "30000000-0000-4000-8000-000000000003";
  const fixture = {
    source: "rivhit-gmail",
    gmail_message_id: "100000001",
    voucher_number: "501",
    terminal_number: "2363256",
    transaction_timestamp: new Date().toISOString(),
    customer_email: "new@example.test",
    product_name: "בונים בית ברוויט עם AI",
    amount_agorot: 5000,
    currency: "ILS",
  };
  const ingest = async (payload: object, nonce = crypto.randomUUID()) =>
    (
      await pg.query("select public.ingest_rivhit_receipt($1,$2) as status", [
        nonce,
        payload,
      ])
    ).rows;
  const nonce = crypto.randomUUID();
  expect(await ingest(fixture, nonce)).toEqual([{ status: "pending" }]);
  expect(await ingest(fixture, nonce)).toEqual([{ status: "replay" }]);
  expect(await ingest(fixture)).toEqual([{ status: "duplicate" }]);
  expect(await ingest({ ...fixture, gmail_message_id: "100000002" })).toEqual([
    { status: "duplicate" },
  ]);
  expect(
    await ingest({
      ...fixture,
      gmail_message_id: "100000003",
      voucher_number: "502",
      amount_agorot: 4900,
    }),
  ).toEqual([{ status: "review" }]);
  await pg.query(
    "insert into auth.users(id,email) values($1,'new@example.test')",
    [waiting],
  );
  await user(waiting);
  await expect(
    pg.query("select public.open_rivhit_order($1)", [course]),
  ).rejects.toThrow();
  expect(
    (await pg.query("select public.claim_rivhit_receipts() as matched")).rows,
  ).toEqual([{ matched: 0 }]);
  expect(
    (await pg.query("select id from public.rivhit_receipts")).rows,
  ).toHaveLength(0);
  await pg.exec("reset role");
  await pg.query("update auth.users set email_confirmed_at=now() where id=$1", [
    waiting,
  ]);
  await pg.query("update public.courses set price_agorot=5000 where id=$1", [
    course,
  ]);
  await user(waiting);
  const order = await pg.query("select public.open_rivhit_order($1) as id", [
    course,
  ]);
  expect(
    (await pg.query("select public.open_rivhit_order($1) as id", [course]))
      .rows,
  ).toEqual(order.rows);
  expect(
    (await pg.query("select public.claim_rivhit_receipts() as matched")).rows,
  ).toEqual([{ matched: 1 }]);
  expect(
    (await pg.query("select id from public.lesson_resources")).rows,
  ).toHaveLength(1);
  await user(other);
  const receipt = (
    await pg.query<{ id: string }>(
      "select id from public.rivhit_receipts where status='matched'",
    )
  ).rows[0].id;
  await pg.query("select public.review_rivhit_receipt($1,'refund',null)", [
    receipt,
  ]);
  await user(waiting);
  expect(
    (await pg.query("select id from public.lesson_resources")).rows,
  ).toHaveLength(0);
  await pg.exec("reset role");
});

test("review retry requires a verified identical receipt and remains idempotent", async () => {
  const fixture = {
    source: "rivhit-gmail",
    gmail_message_id: "100000009",
    voucher_number: "509",
    terminal_number: "2363256",
    transaction_timestamp: new Date().toISOString(),
    customer_email: "later@example.test",
    product_name: "בונים בית ברוויט עם AI",
    amount_agorot: 5000,
    currency: "ILS",
  };
  const ingest = async (payload: object) =>
    (
      await pg.query("select public.ingest_rivhit_receipt($1,$2) as status", [
        crypto.randomUUID(),
        payload,
      ])
    ).rows;
  const retry = { ...fixture, retry_review: true };
  expect(await ingest(retry)).toEqual([{ status: "review" }]);
  expect(await ingest({ ...fixture, source: "rivhit-review" })).toEqual([
    { status: "review" },
  ]);
  expect(await ingest({ ...retry, source: "rivhit-review" })).toEqual([
    { status: "review" },
  ]);
  expect(await ingest({ ...retry, voucher_number: "510" })).toEqual([
    { status: "review" },
  ]);
  expect(await ingest(fixture)).toEqual([{ status: "review" }]);
  expect(await ingest(retry)).toEqual([{ status: "pending" }]);
  expect(await ingest(retry)).toEqual([{ status: "duplicate" }]);
});

test("provider-confirmed manual receipt stays locked until explicit admin approval", async () => {
  const learner = "30000000-0000-4000-8000-000000000004";
  const email = "manual-review@example.test";
  const params = [email, "9901", "2363256", "2026-11-23T10:30", 5000];
  const stageSql =
    "select public.stage_rivhit_manual_receipt($1,$2,$3,$4,$5) as id";
  await pg.exec("reset role");
  await pg.query("insert into auth.users(id,email) values($1,$2)", [
    learner,
    email,
  ]);
  await user(learner);
  await expect(pg.query(stageSql, params)).rejects.toThrow("Access denied");
  await user(other);
  await expect(pg.query(stageSql, params)).rejects.toThrow(
    "unverified account",
  );
  await pg.exec("reset role");
  await pg.query("update auth.users set email_confirmed_at=now() where id=$1", [
    learner,
  ]);
  await pg.query("update public.courses set price_agorot=5000 where id=$1", [
    course,
  ]);
  await user(learner);
  const order = (
    await pg.query<{ id: string }>(
      "select public.open_rivhit_order($1) as id",
      [course],
    )
  ).rows[0].id;
  await user(other);
  await expect(
    pg.query(stageSql, [...params.slice(0, 4), 4999]),
  ).rejects.toThrow();
  await expect(
    pg.query(stageSql, [...params.slice(0, 2), "9999", ...params.slice(3)]),
  ).rejects.toThrow();
  const receipt = (await pg.query<{ id: string }>(stageSql, params)).rows[0].id;
  await expect(pg.query(stageSql, params)).rejects.toThrow("unique constraint");
  const approve = (target: string | null) =>
    pg.query("select public.review_rivhit_receipt($1,'approve',$2)", [
      receipt,
      target,
    ]);
  await expect(approve("admin@example.test")).rejects.toThrow("immutable");
  await user(learner);
  await expect(approve(null)).rejects.toThrow("Access denied");
  expect(
    (await pg.query("select public.claim_rivhit_receipts() as matched")).rows,
  ).toEqual([{ matched: 0 }]);
  expect(
    (await pg.query("select id from public.lesson_resources")).rows,
  ).toHaveLength(0);
  await pg.exec("reset role");
  await pg.query("update auth.users set email_confirmed_at=null where id=$1", [
    learner,
  ]);
  await user(other);
  await expect(approve(null)).rejects.toThrow("Verified account required");
  await pg.exec("reset role");
  await pg.query("update auth.users set email_confirmed_at=now() where id=$1", [
    learner,
  ]);
  await user(other);
  await approve(null);
  await expect(approve(null)).rejects.toThrow("Invalid operation");
  const audit = (
    await pg.query(
      "select action from public.audit_logs where target_id=$1 order by action",
      [receipt],
    )
  ).rows;
  expect(audit).toEqual([
    { action: "rivhit.approve" },
    { action: "rivhit.stage_manual" },
  ]);
  await user(learner);
  expect(
    (
      await pg.query("select id,status from public.purchases where id=$1", [
        order,
      ])
    ).rows,
  ).toEqual([{ id: order, status: "paid" }]);
  expect(
    (await pg.query("select id from public.lesson_resources")).rows,
  ).toEqual([{ id: resource }]);
  await pg.exec("reset role");
});

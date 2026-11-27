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
 create table auth.users(id uuid primary key,email text);
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth,storage to anon,authenticated,service_role;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer);
 create table storage.objects(id uuid primary key,bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant select on storage.objects to authenticated;`);
  for (const file of (await readdir("supabase/migrations")).sort())
    await pg.exec(await readFile("supabase/migrations/" + file, "utf8"));
  await pg.query(
    "insert into auth.users values($1,'buyer@example.test'),($2,'admin@example.test')",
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

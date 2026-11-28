import RivhitReceipts from "./RivhitReceipts";
import { useState, type FormEvent, type ReactNode } from "react";
import { NavLink, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import { toast } from "sonner";
import {
  db,
  demo,
  courseId,
  defaults,
  defaultCourse,
  draftLessons,
  money,
} from "../../services/data";
type Row = { id: string; [key: string]: unknown };
const sections = [
  ["", "לוח בקרה"],
  ["courses", "קורסים"],
  ["lessons", "שיעורים"],
  ["resources", "קבצים נלווים"],
  ["students", "תלמידים"],
  ["orders", "רכישות"],
  ["settings", "הגדרות"],
];
const labels: Record<keyof typeof defaults, string> = {
  brand: "שם המותג",
  headline: "כותרת ראשית",
  subtitle: "כותרת משנה",
  benefits: "יתרונות הקורס, אחד בכל שורה",
  logo: "כתובת לוגו",
  instructor_name: "שם המרצה",
  instructor_bio: "תיאור מקצועי",
  instructor_experience: "ניסיון",
  instructor_specialty: "התמחות",
  instructor_goal: "מטרת הקורס",
  instructor_image: "כתובת תמונת המרצה",
  contact: "יצירת קשר",
  terms: "תנאי שימוש",
  privacy: "מדיניות פרטיות",
  cancellations: "מדיניות ביטולים",
  accessibility: "הצהרת נגישות",
};
const orderColumns =
  "id,user_id,course_id,price_agorot,status,created_at,paid_at";
const status: Record<string, string> = {
  paid: "שולמה",
  pending: "ממתינה",
  failed: "נכשלה",
  cancelled: "בוטלה",
  refunded: "הוחזרה",
};
function value(row: Row, key: string) {
  return String(row[key] ?? "");
}
async function list(table: string, columns = "*") {
  if (!db) return [] as Row[];
  const data: Row[] = [];
  for (let offset = 0; ; offset += 500) {
    const r = await db
      .from(table)
      .select(columns)
      .order(table === "lesson_media" ? "lesson_id" : "id")
      .range(offset, offset + 499);
    if (r.error) throw r.error;
    const page = r.data as unknown as Row[];
    data.push(...page);
    if (page.length < 500) return data;
  }
}
function Field({
  name,
  label,
  initial = "",
  type = "text",
  required = false,
}: {
  name: string;
  label: string;
  initial?: string;
  type?: string;
  required?: boolean;
}) {
  return (
    <label>
      {label}
      {type === "textarea" ? (
        <textarea name={name} defaultValue={initial} required={required} />
      ) : (
        <input
          name={name}
          defaultValue={initial}
          type={type}
          step={type === "number" ? "any" : undefined}
          required={required}
        />
      )}
    </label>
  );
}
function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return rows.length ? (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {head.map((h) => (
              <th scope="col" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p className="muted">אין רשומות להצגה.</p>
  );
}
async function write(
  table: string,
  payload: Record<string, unknown>,
  id?: string,
) {
  if (!db) {
    if (demo) {
      const key = "revita.admin." + table;
      const rows = JSON.parse(sessionStorage.getItem(key) ?? "[]") as Row[];
      sessionStorage.setItem(
        key,
        JSON.stringify([
          ...rows.filter((r) => r.id !== id),
          { ...payload, id: id ?? crypto.randomUUID() },
        ]),
      );
      return;
    }
    throw Error();
  }
  const q = db.from(table);
  const r = id ? q.update(payload).eq("id", id) : q.insert(payload);
  if ((await r).error) throw Error();
}
function localRows(table: string, seed: Row[] = []) {
  const edits = JSON.parse(
    sessionStorage.getItem("revita.admin." + table) ?? "[]",
  ) as Row[];
  return [...seed.filter((x) => !edits.some((e) => e.id === x.id)), ...edits];
}
export default function Admin() {
  const section = useParams()["*"] ?? "";
  const query = useQueryClient();
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: ["admin", section],
    queryFn: async () => {
      const get = (table: string, seed: Row[] = [], cols?: string) =>
        demo ? Promise.resolve(localRows(table, seed)) : list(table, cols);
      const [
        courses,
        lessons,
        resources,
        students,
        orders,
        enrollments,
        progress,
        settings,
        faq,
        media,
      ] = await Promise.all([
        get("courses", [defaultCourse]),
        get("lessons", draftLessons),
        get("lesson_resources"),
        get(
          "profiles",
          demo
            ? [
                {
                  id: "demo-student",
                  email: "student@example.test",
                  display_name: "תלמיד להדגמה",
                },
              ]
            : [],
        ),
        get("purchases", [], orderColumns),
        get("enrollments"),
        get("lesson_progress"),
        get("site_settings", [{ id: "1", content: defaults }]),
        get("faq_items"),
        get("lesson_media"),
      ]);
      if (
        demo &&
        sessionStorage.getItem("revita.enrollment.demo-student." + courseId) ===
          "yes" &&
        !orders.length
      )
        orders.push({
          id: "demo-order",
          user_id: "demo-student",
          status: "paid",
          price_agorot: 0,
          created_at: new Date().toISOString(),
        });
      return {
        courses,
        lessons,
        resources,
        students,
        orders,
        enrollments,
        progress,
        settings,
        faq,
        media,
      };
    },
  });
  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      await Promise.all([
        query.invalidateQueries({ queryKey: ["admin"] }),
        query.invalidateQueries({ queryKey: ["landing"] }),
      ]);
      toast.success("השינויים נשמרו");
    } catch {
      toast.error("לא ניתן לשמור את השינוי");
    } finally {
      setBusy(false);
    }
  }
  const form =
    (action: (d: FormData) => Promise<void>) =>
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const d = new FormData(event.currentTarget);
      void perform(() => action(d));
    };
  const input = (d: FormData, k: string) => String(d.get(k) ?? "").trim();
  async function image(d: FormData, key: string) {
    const file = d.get(key);
    if (!(file instanceof File) || !file.size) return null;
    if (
      !db ||
      !["image/png", "image/jpeg", "image/webp", "image/avif"].includes(
        file.type,
      ) ||
      file.size > 5242880
    )
      throw Error();
    const path =
      crypto.randomUUID() + "-" + file.name.replace(/[^a-zA-Z0-9.]/g, "_");
    const storage = db.storage.from("site-images");
    if ((await storage.upload(path, file)).error) throw Error();
    return storage.getPublicUrl(path).data.publicUrl;
  }
  function remove(table: string, id: string) {
    return perform(async () => {
      if (!db) {
        sessionStorage.setItem(
          "revita.admin." + table,
          JSON.stringify(localRows(table).filter((r) => r.id !== id)),
        );
        return;
      }
      if ((await db.from(table).delete().eq("id", id)).error) throw Error();
    });
  }
  const d = q.data;
  const paid = d?.orders.filter((r) => r.status === "paid") ?? [];
  const sales = Object.entries(
    paid.reduce<Record<string, number>>((acc, r) => {
      const date = value(r, "paid_at") || value(r, "created_at");
      const day = date.slice(0, 10);
      acc[day] = (acc[day] ?? 0) + Number(r.price_agorot) / 100;
      return acc;
    }, {}),
  )
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, total]) => ({ day, total }));
  const course = d?.courses.find((c) => c.id === courseId);
  const lessons = (d?.lessons ?? [])
    .filter((l) => l.course_id === courseId)
    .sort((a, b) => Number(a.position) - Number(b.position));
  const currentSettings = {
    ...defaults,
    ...(d?.settings[0]?.content as typeof defaults | undefined),
  };
  const buyers = new Set(paid.map((r) => r.user_id));
  const eligible = new Set(
    d?.enrollments
      .filter((r) => r.active === true && r.course_id === courseId)
      .map((r) => r.user_id),
  );
  const published = new Set(
    lessons.filter((l) => l.published).map((l) => l.id),
  );
  const denominator = eligible.size * published.size;
  const completion = denominator
    ? Math.round(
        (100 *
          (d?.progress.filter(
            (r) =>
              eligible.has(r.user_id) &&
              published.has(String(r.lesson_id)) &&
              r.completed === true,
          ).length ?? 0)) /
          denominator,
      )
    : 0;
  const orders = [...(d?.orders ?? [])].sort((a, b) =>
    value(b, "created_at").localeCompare(value(a, "created_at")),
  );
  function orderTable(rows: Row[]) {
    return (
      <Table
        head={["הזמנה", "לקוח", "סכום", "מצב", "תאריך"]}
        rows={rows.map((r) => [
          value(r, "id"),
          (d?.students.find((s) => s.id === r.user_id)?.email as string) ??
            value(r, "user_id"),
          money(Number(r.price_agorot)),
          status[value(r, "status")],
          new Date(value(r, "created_at")).toLocaleDateString("he-IL"),
        ])}
      />
    );
  }
  return (
    <section className="wrap page stack">
      <h1>ניהול הקורס</h1>
      {demo && (
        <p className="notice">
          נתוני הדגמה מקומיים · שינויים נשמרים בכרטיסייה זו
        </p>
      )}
      <div className="app-grid">
        <aside className="panel subnav" aria-label="ניווט ניהול">
          {sections.map(([slug, title]) => (
            <NavLink end key={slug} to={"/admin" + (slug ? "/" + slug : "")}>
              {title}
            </NavLink>
          ))}
        </aside>
        <div className="stack">
          {q.isPending && (
            <div
              className="panel skeleton"
              role="status"
              aria-label="טוען נתוני ניהול"
            />
          )}
          {q.isError && (
            <p className="notice" role="alert">
              טעינת נתוני הניהול נכשלה.
            </p>
          )}
          {d && (
            <>
              {section === "" && (
                <>
                  <div className="stat-grid">
                    {[
                      ["משתמשים רשומים", d.students.length],
                      ["תלמידים משלמים", buyers.size],
                      ["רכישות ששולמו", paid.length],
                      [
                        "הכנסות",
                        money(
                          paid.reduce(
                            (sum, r) => sum + Number(r.price_agorot),
                            0,
                          ),
                        ),
                      ],
                      ["השלמת הקורס", completion + "%"],
                    ].map(([title, n]) => (
                      <div key={title} className="panel">
                        <small>{title}</small>
                        <strong>{n}</strong>
                      </div>
                    ))}
                  </div>
                  <div className="panel stack">
                    <h2>מכירות לאורך זמן</h2>
                    {sales.length ? (
                      <div dir="ltr">
                        <ResponsiveContainer width="100%" height={220}>
                          <AreaChart data={sales}>
                            <XAxis dataKey="day" />
                            <YAxis tickFormatter={(n) => money(n * 100)} />
                            <Tooltip
                              formatter={(n) => [
                                money(Number(n) * 100),
                                "מכירות",
                              ]}
                            />
                            <Area
                              type="monotone"
                              dataKey="total"
                              stroke="#4f46e5"
                              fill="#c7d2fe"
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <p>נתוני המכירות יופיעו לאחר העסקה הראשונה.</p>
                    )}
                  </div>
                  <div className="panel stack">
                    <h2>רכישות אחרונות</h2>
                    {orderTable(orders.slice(0, 8))}
                  </div>
                </>
              )}
              {section === "courses" && course && (
                <form
                  className="panel fields"
                  onSubmit={form(async (f) => {
                    const raw = input(f, "price");
                    const agorot = raw ? Math.round(Number(raw) * 100) : null;
                    if (
                      raw &&
                      (!Number.isSafeInteger(agorot) || !agorot || agorot < 0)
                    )
                      throw Error();
                    await write(
                      "courses",
                      {
                        title: input(f, "title"),
                        description: input(f, "description"),
                        price_agorot: agorot,
                        published: f.has("published"),
                      },
                      course.id,
                    );
                  })}
                >
                  <h2>פרטי הקורס</h2>
                  <Field
                    name="title"
                    label="כותרת"
                    initial={value(course, "title")}
                    required
                  />
                  <Field
                    name="description"
                    label="תיאור"
                    initial={value(course, "description")}
                    type="textarea"
                  />
                  <Field
                    name="price"
                    label="מחיר בשקלים"
                    initial={
                      course.price_agorot
                        ? String(Number(course.price_agorot) / 100)
                        : ""
                    }
                    type="number"
                  />
                  <label>
                    פרסום הקורס
                    <input
                      type="checkbox"
                      name="published"
                      defaultChecked={Boolean(course.published)}
                    />
                  </label>
                  <button className="button primary" disabled={busy}>
                    שמירה
                  </button>
                </form>
              )}
              {section === "lessons" && (
                <>
                  <h2>שיעורים</h2>
                  {lessons.map((l) => {
                    const m = d.media.find((r) => r.lesson_id === l.id);
                    return (
                      <details className="panel" key={l.id}>
                        <summary>
                          {value(l, "position")}. {value(l, "title")}
                        </summary>
                        <form
                          className="fields"
                          onSubmit={form(async (f) => {
                            const asset = input(f, "asset"),
                              provider = input(f, "provider");
                            if (
                              provider === "youtube" &&
                              asset &&
                              !/^[\w-]{11}$/.test(asset)
                            )
                              throw Error();
                            const thumb = await image(f, "thumbnail_upload");
                            const video = f.get("video_upload");
                            let source = asset;
                            if (video instanceof File && video.size) {
                              if (
                                !db ||
                                video.size > 52428800 ||
                                video.type !== "video/mp4" ||
                                provider !== "storage"
                              )
                                throw Error();
                              source =
                                l.id + "/" + crypto.randomUUID() + ".mp4";
                              if (
                                (
                                  await db.storage
                                    .from("course-video")
                                    .upload(source, video)
                                ).error
                              )
                                throw Error();
                            }
                            const payload = {
                              title: input(f, "title"),
                              description: input(f, "description"),
                              position: Number(input(f, "position")),
                              duration_seconds:
                                Number(input(f, "duration")) || null,
                              thumbnail_url:
                                thumb || input(f, "thumbnail") || null,
                              published: f.has("published"),
                            };
                            if (db) {
                              const r = await db.rpc("update_lesson", {
                                target_lesson: l.id,
                                changes: payload,
                                media_provider: source ? provider : null,
                                media_asset: source || null,
                              });
                              if (r.error) {
                                if (video instanceof File && video.size)
                                  await db.storage
                                    .from("course-video")
                                    .remove([source]);
                                throw r.error;
                              }
                            } else await write("lessons", payload, l.id);
                          })}
                        >
                          <Field
                            name="title"
                            label="כותרת"
                            initial={value(l, "title")}
                            required
                          />
                          <Field
                            name="description"
                            label="תיאור והערות"
                            type="textarea"
                            initial={value(l, "description")}
                          />
                          <Field
                            name="position"
                            label="סדר"
                            type="number"
                            initial={value(l, "position")}
                            required
                          />
                          <Field
                            name="duration"
                            label="משך בשניות"
                            type="number"
                            initial={value(l, "duration_seconds")}
                          />
                          <Field
                            name="thumbnail"
                            label="כתובת תמונה מקדימה"
                            initial={value(l, "thumbnail_url")}
                          />
                          {db && (
                            <label>
                              העלאת תמונה מקדימה
                              <input
                                name="thumbnail_upload"
                                type="file"
                                accept="image/png,image/jpeg,image/webp,image/avif"
                              />
                            </label>
                          )}
                          <label>
                            ספק וידאו
                            <select
                              name="provider"
                              defaultValue={
                                (m?.provider as string) ?? "storage"
                              }
                            >
                              <option value="storage">
                                אחסון פרטי ב־Supabase
                              </option>
                              <option value="youtube">
                                YouTube לא רשום · הקישור ניתן לשיתוף
                              </option>
                            </select>
                          </label>
                          <Field
                            name="asset"
                            label="נתיב באחסון או מזהה YouTube"
                            initial={m ? value(m, "asset") : ""}
                          />
                          {db && (
                            <label>
                              העלאת סרטון MP4 לאחסון פרטי
                              <input
                                name="video_upload"
                                type="file"
                                accept="video/mp4"
                              />
                            </label>
                          )}
                          <label>
                            פרסום השיעור
                            <input
                              type="checkbox"
                              name="published"
                              defaultChecked={Boolean(l.published)}
                            />
                          </label>
                          <button className="button primary" disabled={busy}>
                            שמירה
                          </button>
                        </form>
                      </details>
                    );
                  })}
                </>
              )}
              {section === "students" && (
                <div className="panel stack">
                  <h2>תלמידים</h2>
                  <label>
                    חיפוש לפי שם או דואר אלקטרוני
                    <input
                      className="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </label>
                  <Table
                    head={[
                      "שם",
                      "דואר אלקטרוני",
                      "שיעורים שהושלמו",
                      "רכישה",
                      "הרשאה",
                    ]}
                    rows={d.students
                      .filter((r) =>
                        (value(r, "display_name") + " " + value(r, "email"))
                          .toLowerCase()
                          .includes(search.toLowerCase()),
                      )
                      .map((r) => {
                        const active = d.enrollments.some(
                          (e) =>
                            e.user_id === r.id &&
                            e.course_id === courseId &&
                            e.active === true,
                        );
                        return [
                          value(r, "display_name"),
                          value(r, "email"),
                          d.progress.filter(
                            (p) => p.user_id === r.id && p.completed,
                          ).length,
                          buyers.has(r.id) ? "שולמה" : "טרם שולמה",
                          <button
                            className="button ghost small"
                            disabled={busy}
                            onClick={() =>
                              void perform(async () => {
                                if (db) {
                                  if (
                                    (
                                      await db.rpc("set_student_access", {
                                        target_user: r.id,
                                        target_course: courseId,
                                        allow_access: !active,
                                      })
                                    ).error
                                  )
                                    throw Error();
                                } else
                                  await write(
                                    "enrollments",
                                    {
                                      user_id: r.id,
                                      course_id: courseId,
                                      active: !active,
                                    },
                                    r.id,
                                  );
                                await Promise.all([
                                  query.invalidateQueries({
                                    queryKey: ["learning", r.id, courseId],
                                  }),
                                  query.invalidateQueries({
                                    queryKey: ["rivhit-order", r.id],
                                  }),
                                ]);
                              })
                            }
                          >
                            {active ? "ביטול גישה" : "מתן גישה"}
                          </button>,
                        ];
                      })}
                  />
                </div>
              )}
              {section === "orders" && (
                <div className="panel stack">
                  <h2>רכישות</h2>
                  {orderTable(orders)}
                  <RivhitReceipts />
                </div>
              )}
              {section === "settings" && (
                <>
                  <form
                    className="panel fields"
                    onSubmit={form(async (f) => {
                      const settings = Object.fromEntries(
                        Object.keys(defaults).map((k) => [
                          k,
                          k === "benefits"
                            ? input(f, k)
                                .split("\n")
                                .map((x) => x.trim())
                                .filter(Boolean)
                            : input(f, k),
                        ]),
                      );
                      settings.logo =
                        (await image(f, "logo_upload")) ?? settings.logo;
                      settings.instructor_image =
                        (await image(f, "instructor_upload")) ??
                        settings.instructor_image;
                      await write("site_settings", { content: settings }, "1");
                    })}
                  >
                    <h2>עריכת האתר</h2>
                    {Object.entries(labels).map(([key, label]) => (
                      <Field
                        key={key}
                        name={key}
                        label={label}
                        initial={
                          key === "benefits"
                            ? currentSettings.benefits.join("\n")
                            : String(
                                currentSettings[key as keyof typeof defaults],
                              )
                        }
                        type={
                          [
                            "brand",
                            "headline",
                            "logo",
                            "instructor_image",
                            "instructor_name",
                            "contact",
                          ].includes(key)
                            ? "text"
                            : "textarea"
                        }
                      />
                    ))}
                    {db && (
                      <>
                        <label>
                          העלאת לוגו
                          <input
                            name="logo_upload"
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/avif"
                          />
                        </label>
                        <label>
                          העלאת תמונת מרצה
                          <input
                            name="instructor_upload"
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/avif"
                          />
                        </label>
                      </>
                    )}
                    <button disabled={busy} className="button primary">
                      שמירת הגדרות
                    </button>
                  </form>
                  {[...d.faq, { id: "new" }].map((r, i) => (
                    <form
                      key={r.id}
                      className="panel fields"
                      onSubmit={form((f) =>
                        write(
                          "faq_items",
                          {
                            question: input(f, "question"),
                            answer: input(f, "answer"),
                            position: Number(input(f, "position")) || 1,
                          },
                          r.id === "new" ? undefined : r.id,
                        ),
                      )}
                    >
                      <h3>{r.id === "new" ? "הוספת שאלה" : "עריכת שאלה"}</h3>
                      <Field
                        name="question"
                        label="שאלה"
                        initial={value(r, "question")}
                        required
                      />
                      <Field
                        name="answer"
                        label="תשובה"
                        initial={value(r, "answer")}
                        type="textarea"
                        required
                      />
                      <Field
                        name="position"
                        label="סדר"
                        type="number"
                        initial={value(r, "position") || String(i + 1)}
                      />
                      <div className="actions">
                        <button
                          className="button primary small"
                          disabled={busy}
                        >
                          שמירה
                        </button>
                        {r.id !== "new" && (
                          <button
                            type="button"
                            disabled={busy}
                            className="button ghost small"
                            onClick={() => void remove("faq_items", r.id)}
                          >
                            מחיקה
                          </button>
                        )}
                      </div>
                    </form>
                  ))}
                </>
              )}
              {section === "resources" && (
                <>
                  <h2>קבצים נלווים</h2>
                  {!db && (
                    <p className="notice">אחסון קבצים זמין בחיבור Supabase.</p>
                  )}
                  <form
                    className="panel fields"
                    onSubmit={form(async (f) => {
                      if (!db) throw Error();
                      const file = f.get("file"),
                        lesson = input(f, "lesson"),
                        existing = input(f, "replace");
                      if (
                        !(file instanceof File) ||
                        !file.size ||
                        file.size > 52428800 ||
                        !/\.(pdf|zip|docx?|xlsx?|pptx?|txt|rvt|rfa|rte)$/i.test(
                          file.name,
                        )
                      )
                        throw Error();
                      const path =
                        lesson +
                        "/" +
                        crypto.randomUUID() +
                        "-" +
                        file.name.replace(/[^\w.-]/g, "_");
                      const bucket = db.storage.from("course-resources");
                      if ((await bucket.upload(path, file)).error)
                        throw Error();
                      try {
                        await write(
                          "lesson_resources",
                          {
                            lesson_id: lesson,
                            name: input(f, "name") || file.name,
                            object_path: path,
                          },
                          existing || undefined,
                        );
                      } catch (e) {
                        await bucket.remove([path]);
                        throw e;
                      }
                      const previous = d.resources.find(
                        (r) => r.id === existing,
                      );
                      if (
                        previous &&
                        (await bucket.remove([value(previous, "object_path")]))
                          .error
                      )
                        toast.error("השיוך עודכן. ניקוי הקובץ הקודם נכשל.");
                    })}
                  >
                    <label>
                      שיעור
                      <select name="lesson" required>
                        {lessons.map((l) => (
                          <option key={l.id} value={l.id}>
                            {value(l, "title")}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      החלפת קובץ קיים
                      <select name="replace">
                        <option value="">קובץ חדש</option>
                        {d.resources.map((r) => (
                          <option key={r.id} value={r.id}>
                            {value(r, "name")}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Field name="name" label="שם לתצוגה" />
                    <label>
                      קובץ
                      <input name="file" type="file" required />
                    </label>
                    <button className="button primary" disabled={busy || !db}>
                      העלאה
                    </button>
                  </form>
                  <div className="panel">
                    <Table
                      head={["קובץ", "שיעור", "פעולות"]}
                      rows={d.resources.map((r) => [
                        value(r, "name"),
                        lessons.find((l) => l.id === r.lesson_id)
                          ?.title as string,
                        <button
                          className="button ghost small"
                          disabled={busy}
                          onClick={() =>
                            void perform(async () => {
                              if (!db) return;
                              if (
                                (
                                  await db
                                    .from("lesson_resources")
                                    .delete()
                                    .eq("id", r.id)
                                ).error
                              )
                                throw Error();
                              if (
                                (
                                  await db.storage
                                    .from("course-resources")
                                    .remove([value(r, "object_path")])
                                ).error
                              )
                                toast.error(
                                  "השיוך הוסר. ניקוי הקובץ באחסון נכשל.",
                                );
                            })
                          }
                        >
                          מחיקה
                        </button>,
                      ])}
                    />
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

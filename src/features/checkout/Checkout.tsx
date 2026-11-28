import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db, demo, getLanding, money, courseId } from "../../services/data";
import { grantDemo, demoEnrollment } from "../../services/learning";
import { useAuth } from "../../providers/auth";
const paymentUrl =
  "https://icredit.rivhit.co.il/payment/PaymentFullPage.aspx?GroupId=b82dcbf6-b15e-4831-a928-2b01e0e74b11";
const statuses: Record<string, string> = {
  paid: "התשלום אושר. לא נמצאה הרשאת גישה פעילה. אפשר לפנות אלינו לבירור.",
  refunded: "ההזמנה סומנה כהחזר.",
  failed: "התשלום נכשל.",
  cancelled: "ההזמנה בוטלה.",
  missing: "ההזמנה אינה זמינה.",
};
export default function Checkout() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const query = useQueryClient();
  const [params] = useSearchParams();
  const order = params.get("order");
  const [deadline, setDeadline] = useState(() => Date.now() + 120000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const course = useQuery({ queryKey: ["landing"], queryFn: getLanding });
  const q = useQuery({
    queryKey: ["rivhit-order", user?.id, order],
    enabled: !!db,
    refetchInterval: (q) =>
      !q.state.data?.enrolled &&
      q.state.data?.purchase?.status === "pending" &&
      Date.now() < deadline
        ? 5000
        : false,
    queryFn: async () => {
      const claim = await db!.rpc("claim_rivhit_receipts");
      if (claim.error) throw claim.error;
      if (claim.data)
        void query.invalidateQueries({ queryKey: ["learning", user!.id] });
      const base = db!
        .from("purchases")
        .select("id,status,price_agorot")
        .eq("user_id", user!.id)
        .eq("course_id", courseId);
      const purchase = (
        order
          ? base.eq("id", order)
          : base
              .in("status", ["pending", "paid"])
              .order("created_at", { ascending: false })
              .limit(1)
      ).maybeSingle();
      const [result, enrollment] = await Promise.all([
        purchase,
        db!
          .from("enrollments")
          .select("id")
          .eq("user_id", user!.id)
          .eq("course_id", courseId)
          .eq("active", true)
          .maybeSingle(),
      ]);
      if (result.error) throw result.error;
      if (enrollment.error) throw enrollment.error;
      return { purchase: result.data, enrolled: !!enrollment.data };
    },
  });
  async function open() {
    if (demo) {
      grantDemo(user!.id, courseId);
      await query.invalidateQueries({ queryKey: ["learning", user!.id] });
      navigate("/dashboard");
      return;
    }
    if (!db || busy) return;
    setBusy(true);
    setError("");
    try {
      const r = await db.rpc("open_rivhit_order", { target_course: courseId });
      if (r.error || !r.data) throw Error();
      setDeadline(Date.now() + 120000);
      navigate("/checkout?order=" + encodeURIComponent(r.data), {
        replace: true,
      });
      window.location.assign(paymentUrl);
    } catch {
      setError("פתיחת ההזמנה נכשלה. אפשר לבדוק הזמנה קיימת או לנסות שוב.");
    } finally {
      setBusy(false);
    }
  }
  const enrolled = demo ? demoEnrollment(user!.id, courseId) : q.data?.enrolled;
  if (enrolled)
    return (
      <section className="wrap page narrow">
        <div className="panel stack">
          <h1>הקורס פתוח ללמידה</h1>
          <Link to="/dashboard" className="button primary">
            מעבר ללמידה
          </Link>
        </div>
      </section>
    );
  const current = q.data?.purchase;
  const pending = current?.status === "pending";
  return (
    <section className="wrap page narrow">
      <div className="panel stack">
        <h1>סיכום הזמנה</h1>
        <h3>{course.data?.course.title}</h3>
        <p>
          {demo
            ? "עסקת הדגמה מקומית · ללא חיוב"
            : current
              ? money(current.price_agorot)
              : course.data?.course.price_agorot
                ? money(course.data.course.price_agorot)
                : "הרכישה עדיין אינה זמינה."}
        </p>
        {!demo && q.isError && (
          <p role="alert">בדיקת מצב ההזמנה נכשלה. אפשר לנסות שוב.</p>
        )}
        {pending && (
          <>
            <div className="notice" role="status">
              <strong>תודה! אנחנו ממתינים לאישור התשלום שלך.</strong>
              <p>הגישה לקורס תיפתח לאחר קליטת אישור העסקה.</p>
              <p>
                השתמשת בכתובת דוא״ל אחרת בעת התשלום? ניתן לפנות אלינו לקבלת
                סיוע.
              </p>
              {course.data?.settings.contact && (
                <p>{course.data.settings.contact}</p>
              )}
            </div>
            <p>
              בדף הסליקה יש להשתמש בכתובת שבה נרשמת לאתר{" "}
              <bdi>{user?.email}</bdi>.
            </p>
            <p>
              פתיחת דף הסליקה אינה מחייבת אותך. אם כבר שילמת, אפשר לבדוק את המצב
              בלי לשלם שוב.
            </p>
            <div className="actions">
              <a className="button primary" href={paymentUrl}>
                המשך לתשלום ב־iCredit
              </a>
              <button
                className="button ghost"
                onClick={() => void q.refetch()}
                disabled={q.isFetching}
              >
                בדיקת מצב הרכישה
              </button>
            </div>
            <p>אפשר לחזור לעמוד מאוחר יותר כדי לבדוק את ההזמנה.</p>
          </>
        )}
        {current && !pending && <p role="status">{statuses[current.status]}</p>}
        {order && !current && !q.isPending && !q.isError && (
          <p>{statuses.missing}</p>
        )}
        {!current &&
          !order &&
          (!q.isPending || demo) &&
          (demo ||
            (course.data?.course.published &&
              course.data.course.price_agorot === 5000)) && (
            <form
              className="fields"
              onSubmit={(e) => {
                e.preventDefault();
                void open();
              }}
            >
              {!demo && (
                <div className="stack">
                  <p>
                    בדף הסליקה יש להשתמש בכתובת החשבון <bdi>{user?.email}</bdi>.
                  </p>
                  <p>
                    תשלום חד־פעמי · <Link to="/legal/terms">תנאי שימוש</Link> ·{" "}
                    <Link to="/legal/cancellations">מדיניות ביטולים</Link>
                  </p>
                </div>
              )}
              <button className="button primary" disabled={busy}>
                {demo
                  ? "אישור עסקת הדגמה"
                  : busy
                    ? "מעבירים לסליקה…"
                    : "המשך לתשלום ב־iCredit"}
              </button>
            </form>
          )}
        {!demo && !pending && (
          <button
            className="button ghost"
            onClick={() => void q.refetch()}
            disabled={q.isFetching}
          >
            בדיקת מצב הרכישה
          </button>
        )}
        {error && <p role="alert">{error}</p>}
        <Link to="/">חזרה לאתר</Link>
      </div>
    </section>
  );
}

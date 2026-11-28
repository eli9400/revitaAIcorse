import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db, demo, getLanding, money, courseId } from "../../services/data";
import { grantDemo, demoEnrollment } from "../../services/learning";
import { useAuth } from "../../providers/auth";
const paymentUrl =
  "https://icredit.rivhit.co.il/payment/PaymentFullPage.aspx?GroupId=b82dcbf6-b15e-4831-a928-2b01e0e74b11";
const pollingWindowMs = 120_000;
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
  const [deadline, setDeadline] = useState(() => Date.now() + pollingWindowMs);
  const [pollingExpired, setPollingExpired] = useState(false);
  const [confirmUnpaid, setConfirmUnpaid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const course = useQuery({ queryKey: ["landing"], queryFn: getLanding });
  const q = useQuery({
    queryKey: ["rivhit-order", user?.id, order],
    enabled: !!db,
    refetchInterval: (q) =>
      !q.state.data?.enrolled &&
      q.state.data?.purchase?.status === "pending" &&
      !pollingExpired &&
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
  useEffect(() => {
    const timer = window.setTimeout(
      () => setPollingExpired(true),
      Math.max(0, deadline - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [deadline]);
  const refetchStatus = q.refetch;
  useEffect(() => {
    if (!db) return;
    const resume = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setPollingExpired(false);
      setDeadline(Date.now() + pollingWindowMs);
      void refetchStatus();
    };
    window.addEventListener("pageshow", resume);
    return () => window.removeEventListener("pageshow", resume);
  }, [refetchStatus]);
  const paidWithAccess =
    !!q.data?.enrolled && q.data.purchase?.status === "paid";
  useEffect(() => {
    if (!paidWithAccess) return;
    void query.invalidateQueries({ queryKey: ["learning", user!.id] });
    navigate("/dashboard", { replace: true });
  }, [paidWithAccess, navigate, query, user]);
  async function open() {
    if (demo) {
      grantDemo(user!.id, courseId);
      await query.invalidateQueries({ queryKey: ["learning", user!.id] });
      navigate("/dashboard");
      return;
    }
    if (!db || busy || q.isFetching) return;
    setBusy(true);
    setError("");
    try {
      const checked = await q.refetch();
      if (checked.isError) throw Error();
      if (checked.data?.enrolled || checked.data?.purchase?.status === "paid")
        return;
      if (checked.data?.purchase?.status === "pending" && !confirmUnpaid)
        return;
      const r = await db.rpc("open_rivhit_order", { target_course: courseId });
      if (r.error || !r.data) throw Error();
      setConfirmUnpaid(false);
      setPollingExpired(false);
      setDeadline(Date.now() + pollingWindowMs);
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
  const canRetry =
    !demo &&
    q.isSuccess &&
    ((pending && pollingExpired) ||
      current?.status === "failed" ||
      current?.status === "cancelled");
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
              <strong>ממתינים לאישור התשלום</strong>
              <p>הגישה לקורס תיפתח לאחר קליטת אישור העסקה.</p>
              <p>
                <strong>אם כבר שילמתם, אל תשלמו שוב.</strong>
              </p>
              <p>
                {pollingExpired
                  ? "הבדיקה האוטומטית הסתיימה. אפשר לבדוק את סטטוס הרכישה ידנית."
                  : "הסטטוס מתעדכן אוטומטית כל 5 שניות במשך עד שתי דקות."}
              </p>
              <p>
                השתמשת בכתובת דוא״ל אחרת בעת התשלום? ניתן לפנות אלינו לקבלת
                סיוע.
              </p>
              {course.data?.settings.contact && (
                <p>{course.data.settings.contact}</p>
              )}
            </div>
            <div className="actions">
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
        {canRetry && (
          <details>
            <summary>חזרה לתשלום אם העסקה לא בוצעה</summary>
            <div className="stack">
              <label>
                <input
                  type="checkbox"
                  checked={confirmUnpaid}
                  onChange={(e) => setConfirmUnpaid(e.target.checked)}
                />
                בדקתי והעסקה לא חויבה
              </label>
              <button
                type="button"
                className="button ghost"
                disabled={!confirmUnpaid || busy || q.isFetching}
                onClick={() => void open()}
              >
                פתיחת דף התשלום מחדש
              </button>
            </div>
          </details>
        )}
        {current && !pending && <p role="status">{statuses[current.status]}</p>}
        {order && !current && !q.isPending && !q.isError && (
          <p>{statuses.missing}</p>
        )}
        {!current &&
          !order &&
          (q.isSuccess || demo) &&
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

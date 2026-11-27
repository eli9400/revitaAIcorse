import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db, demo, getLanding, money, courseId } from "../../services/data";
import { grantDemo, demoEnrollment } from "../../services/learning";
import { useAuth } from "../../providers/auth";
export default function Checkout() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [params] = useSearchParams();
  const [waiting, setWaiting] = useState(false);
  const [message, setMessage] = useState("");
  const order = params.get("order");
  const course = useQuery({ queryKey: ["landing"], queryFn: getLanding });
  const payment = useQuery({
    queryKey: ["order", user!.id, order],
    enabled: !!order && !!db,
    refetchInterval: (q) =>
      q.state.data === "pending" || q.state.data === undefined ? 2500 : false,
    queryFn: async () => {
      const r = await db!
        .from("purchases")
        .select("status")
        .eq("id", order!)
        .eq("user_id", user!.id)
        .maybeSingle();
      if (r.error) throw r.error;
      const status = r.data?.status as string | undefined;
      if (status === "paid") {
        await client.invalidateQueries({ queryKey: ["learning", user!.id] });
        navigate("/dashboard", { replace: true });
      }
      return status ?? "missing";
    },
  });
  async function purchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (waiting) return;
    const form = new FormData(event.currentTarget);
    if (demo) {
      grantDemo(user!.id, courseId);
      await client.invalidateQueries({ queryKey: ["learning", user!.id] });
      navigate("/dashboard");
      return;
    }
    if (!db) return;
    setWaiting(true);
    setMessage("");
    try {
      const r = await db.functions.invoke("checkout", {
        body: {
          courseId,
          name: form.get("name"),
          phone: form.get("phone"),
          accept: form.has("accept"),
        },
      });
      if (r.error || !r.data?.url) throw Error();
      window.location.assign(r.data.url);
    } catch {
      setMessage("פתיחת התשלום נכשלה או שהרכישה עדיין אינה זמינה.");
      setWaiting(false);
    }
  }
  const c = course.data?.course;
  return (
    <section className="wrap page narrow">
      <div className="panel stack">
        <h1>סיכום הזמנה</h1>
        <h3>{c?.title}</h3>
        {order ? (
          <p role="status">
            {payment.isError
              ? "אימות ההזמנה נכשל."
              : payment.data === "failed"
                ? "התשלום נכשל."
                : payment.data === "cancelled"
                  ? "הרכישה בוטלה."
                  : payment.data === "refunded"
                    ? "בוצע החזר."
                    : payment.data === "missing"
                      ? "ההזמנה אינה זמינה."
                      : "ממתינים לאישור תשלום מהספק…"}
          </p>
        ) : (
          <>
            {params.get("cancelled") && (
              <p className="notice">
                חזרתם מדף התשלום. מצב העסקה יתעדכן לאחר בדיקה מול הספק.
              </p>
            )}
            <p>
              {demo
                ? "עסקת הדגמה מקומית · ללא חיוב"
                : c?.published && c.price_agorot !== null
                  ? money(c.price_agorot) + " · תשלום חד־פעמי"
                  : "הרכישה תיפתח לאחר הגדרת מחיר ופרסום הקורס."}
            </p>
            <p>
              שמונה שיעורים ואזור למידה אישי.{" "}
              <Link to="/legal/terms">תנאי שימוש</Link> ·{" "}
              <Link to="/legal/cancellations">מדיניות ביטולים</Link>
            </p>
            {demo && demoEnrollment(user!.id, courseId) ? (
              <Link to="/dashboard" className="button primary">
                מעבר ללמידה
              </Link>
            ) : (
              (demo || (c?.published && c.price_agorot !== null)) && (
                <form className="fields" onSubmit={(e) => void purchase(e)}>
                  {!demo && (
                    <>
                      <label>
                        שם מלא
                        <input
                          name="name"
                          autoComplete="name"
                          required
                          maxLength={100}
                        />
                      </label>
                      <label>
                        טלפון נייד
                        <input
                          name="phone"
                          autoComplete="tel-national"
                          dir="ltr"
                          type="tel"
                          pattern="05[0-9]{8}"
                          required
                        />
                      </label>
                      <label>
                        קראתי את תנאי השימוש ואת מדיניות הביטולים
                        <input type="checkbox" name="accept" required />
                      </label>
                    </>
                  )}
                  <button className="button primary" disabled={waiting}>
                    {demo ? "אישור עסקת הדגמה" : "לתשלום מאובטח"}
                  </button>
                </form>
              )
            )}
          </>
        )}
        {message && <p role="alert">{message}</p>}
        <Link to="/">חזרה לאתר</Link>
      </div>
    </section>
  );
}

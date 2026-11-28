import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { db, demo } from "../../services/data";
import { useAuth } from "../../providers/auth";
const titles: Record<string, string> = {
  login: "התחברות",
  register: "פתיחת חשבון",
  forgot: "שחזור סיסמה",
  reset: "בחירת סיסמה חדשה",
  "auth/callback": "אימות חשבון",
};
export default function Auth({ mode }: { mode: string }) {
  const { user, ready, setDemo } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [message, setMessage] = useState("");
  const pendingDestination =
    location.state?.from ?? sessionStorage.getItem("revita.return");
  const target =
    typeof pendingDestination === "string" &&
    /^\/(dashboard|admin|checkout|course)([/?]|$)/.test(pendingDestination)
      ? pendingDestination
      : "/dashboard";
  const schema = z.object({
    email: mode === "reset" ? z.string() : z.email("יש להזין כתובת תקינה"),
    password:
      mode === "forgot"
        ? z.string()
        : z.string().min(mode === "login" ? 1 : 8, "יש להזין סיסמה תקינה"),
  });
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  });
  if (user && mode !== "reset" && mode !== "forgot")
    return (
      <Navigate
        replace
        to={demo && user.admin && !pendingDestination ? "/admin" : target}
      />
    );
  if (mode === "auth/callback")
    return (
      <section className="wrap page narrow">
        <h1>{titles[mode]}</h1>
        <p role="status">
          {ready ? "קישור האימות אינו פעיל או פג תוקפו." : "מאמתים את החשבון…"}
        </p>
        <Link to="/login">להתחברות</Link>
      </section>
    );
  const submit = handleSubmit(async (values) => {
    if (!db) return;
    setMessage("");
    if (mode === "register" || mode === "login")
      sessionStorage.setItem("revita.return", target);
    const origin = window.location.origin;
    const response =
      mode === "register"
        ? await db.auth.signUp({
            ...values,
            options: { emailRedirectTo: origin + "/auth/callback" },
          })
        : mode === "forgot"
          ? await db.auth.resetPasswordForEmail(values.email, {
              redirectTo: origin + "/reset",
            })
          : mode === "reset"
            ? await db.auth.updateUser({ password: values.password })
            : await db.auth.signInWithPassword(values);
    if (response.error) {
      setMessage("הפעולה לא הצליחה. בדקו את הפרטים או נסו שוב מאוחר יותר.");
      return;
    }
    if (mode === "register")
      setMessage(
        "אם נדרש אימות, נשלח אליכם קישור למייל. אם כבר יש לכם חשבון, אפשר לעבור למסך ההתחברות.",
      );
    if (mode === "forgot")
      setMessage(
        "אם יש חשבון המשויך לכתובת שהזנתם, יישלח אליכם קישור לאיפוס הסיסמה.",
      );
    if (mode === "reset") navigate("/dashboard", { replace: true });
  });
  async function google() {
    if (!db) return;
    sessionStorage.setItem("revita.return", target);
    const { error } = await db.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: window.location.origin + "/auth/callback",
        queryParams: { prompt: "select_account" },
      },
    });
    if (error) setMessage("לא ניתן להתחבר באמצעות Google כרגע.");
  }
  return (
    <section className="wrap page narrow">
      <div className="panel stack">
        <h1>{titles[mode]}</h1>
        {demo ? (
          <>
            <p className="notice">חשבונות בדיקה מקומיים בלבד</p>
            <div className="actions">
              <button
                className="button primary"
                onClick={() => setDemo("student")}
              >
                כניסה כתלמיד
              </button>
              <button className="button ghost" onClick={() => setDemo("admin")}>
                כניסה כמנהל
              </button>
            </div>
          </>
        ) : db ? (
          <>
            <form onSubmit={submit} className="fields">
              {mode !== "reset" && (
                <label>
                  דואר אלקטרוני
                  <input
                    dir="ltr"
                    type="email"
                    autoComplete="email"
                    {...register("email")}
                  />
                  {errors.email && (
                    <small role="alert">{errors.email.message}</small>
                  )}
                </label>
              )}
              {mode !== "forgot" && (
                <label>
                  סיסמה
                  <input
                    dir="ltr"
                    type="password"
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    {...register("password")}
                  />
                  {errors.password && (
                    <small role="alert">{errors.password.message}</small>
                  )}
                </label>
              )}
              <button className="button primary" disabled={isSubmitting}>
                {titles[mode]}
              </button>
            </form>
            {(mode === "login" || mode === "register") && (
              <button onClick={() => void google()} className="button ghost">
                התחברות עם Google
              </button>
            )}
            {message && (
              <p role="status" className="notice">
                {message}
              </p>
            )}
          </>
        ) : (
          <p role="alert">שירות ההתחברות עדיין אינו זמין.</p>
        )}
        <div className="actions">
          {mode !== "login" ? (
            <Link to="/login" state={location.state}>
              להתחברות
            </Link>
          ) : (
            <>
              <Link to="/register" state={location.state}>
                פתיחת חשבון
              </Link>
              <Link to="/forgot">שכחתם סיסמה?</Link>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

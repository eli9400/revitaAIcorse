import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useAuth } from "./providers/auth";
import { Header, Footer, legal } from "./components/layout/Shell";
import { courseId, getLanding } from "./services/data";
import Landing from "./features/landing/Landing";
const Auth = lazy(() => import("./features/auth/Auth"));
const Profile = lazy(() => import("./features/auth/Profile"));
const Checkout = lazy(() => import("./features/checkout/Checkout"));
const Learning = lazy(() => import("./features/courses/Learning"));
const Admin = lazy(() => import("./features/admin/Admin"));
function Guard({
  children,
  admin = false,
}: {
  children: ReactNode;
  admin?: boolean;
}) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <Loading />;
  if (!user)
    return (
      <Navigate
        replace
        to="/login"
        state={{ from: location.pathname + location.search }}
      />
    );
  if (!user.verified)
    return (
      <div className="wrap page">
        <h1>נדרש אימות דואר אלקטרוני</h1>
        <p>פתחו את קישור האימות שנשלח לכתובת שלכם והתחברו מחדש.</p>
        <Link to="/profile">לפרופיל</Link>
      </div>
    );
  if (admin && !user.admin)
    return (
      <div className="wrap page">
        <h1>אין הרשאת ניהול</h1>
        <Link to="/dashboard">חזרה לאזור הלמידה</Link>
      </div>
    );
  return children;
}
function Loading() {
  return (
    <div className="wrap page" role="status">
      <div className="skeleton" />
      טוען…
    </div>
  );
}
function Legal({
  id,
  title,
}: {
  id: (typeof legal)[number][0];
  title: string;
}) {
  const q = useQuery({ queryKey: ["landing"], queryFn: getLanding });
  return (
    <section className="wrap page narrow">
      <h1>{title}</h1>
      <p className="legal-body">
        {q.data?.settings[id] ||
          (q.isPending ? "טוען…" : "טיוטה · העמוד יעודכן לפני פתיחת ההרשמה.")}
      </p>
    </section>
  );
}
export function App() {
  return (
    <>
      <a href="#main" className="skip">
        דילוג לתוכן
      </a>
      <Header />
      <main id="main">
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Landing />} />
            {["login", "register", "forgot", "reset", "auth/callback"].map(
              (path) => (
                <Route key={path} path={path} element={<Auth mode={path} />} />
              ),
            )}
            <Route path="profile" element={<Profile />} />
            <Route
              path="checkout"
              element={
                <Guard>
                  <Checkout />
                </Guard>
              }
            />
            <Route
              path="dashboard"
              element={
                <Guard>
                  <Learning dashboard />
                </Guard>
              }
            />
            <Route
              path="course/:courseId"
              element={
                <Guard>
                  <Learning />
                </Guard>
              }
            />
            <Route
              path="course/:courseId/lesson/:lessonId"
              element={
                <Guard>
                  <Learning />
                </Guard>
              }
            />
            <Route
              path="admin/*"
              element={
                <Guard admin>
                  <Admin />
                </Guard>
              }
            />
            {legal.map(([id, title]) => (
              <Route
                key={id}
                path={"legal/" + id}
                element={<Legal id={id} title={title} />}
              />
            ))}
            <Route
              path="learn"
              element={<Navigate to={"/course/" + courseId} replace />}
            />
            <Route
              path="*"
              element={
                <div className="wrap page">
                  <h1>העמוד שביקשתם לא נמצא</h1>
                  <Link to="/">לדף הבית</Link>
                </div>
              }
            />
          </Routes>
        </Suspense>
      </main>
      <Footer />
    </>
  );
}

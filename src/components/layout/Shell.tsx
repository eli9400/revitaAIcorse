import { useState } from "react";
import { Button } from "../ui/Button";
import { Box, LogOut, Menu, UserRound, X } from "lucide-react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { getLanding, defaults, courseId, demo } from "../../services/data";
import { useAuth } from "../../providers/auth";
export const legal = [
  ["terms", "תנאי שימוש"],
  ["privacy", "מדיניות פרטיות"],
  ["cancellations", "מדיניות ביטולים"],
  ["accessibility", "הצהרת נגישות"],
] as const;
export const nav = [
  ["about", "על הקורס"],
  ["curriculum", "מה לומדים"],
  ["audience", "למי הקורס מתאים"],
  ["instructor", "על המרצה"],
  ["faq", "שאלות נפוצות"],
];
export function Brand({
  name = "Revita AI",
  logo = "",
}: {
  name?: string;
  logo?: string;
}) {
  return (
    <Link to="/" className="brand" aria-label={name}>
      {logo ? (
        <img src={logo} alt="" />
      ) : (
        <span>
          <Box size={22} />
        </span>
      )}
      <b dir="auto">{name}</b>
    </Link>
  );
}
export function Header() {
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const { user, ready, signOut } = useAuth();
  const navigate = useNavigate();
  async function leaveAccount() {
    setSigningOut(true);
    try {
      await signOut();
      setOpen(false);
      navigate("/login", { replace: true });
    } catch {
      toast.error("ההתנתקות נכשלה. אפשר לנסות שוב.");
    } finally {
      setSigningOut(false);
    }
  }
  const { data } = useQuery({ queryKey: ["landing"], queryFn: getLanding });
  return (
    <header className="site-header">
      <div className="wrap header-inner">
        <Brand name={data?.settings.brand} logo={data?.settings.logo} />
        <button
          className="menu-toggle icon-button"
          onClick={() => setOpen(!open)}
          aria-label={open ? "סגירת תפריט" : "פתיחת תפריט"}
          aria-expanded={open}
          aria-controls="main-nav"
        >
          {open ? <X /> : <Menu />}
        </button>
        <nav
          id="main-nav"
          aria-label="ניווט ראשי"
          className={open ? "navigation open" : "navigation"}
        >
          {nav.map(([id, label]) => (
            <a key={id} href={"/#" + id} onClick={() => setOpen(false)}>
              {label}
            </a>
          ))}
          {ready && (
            <Link
              onClick={() => setOpen(false)}
              to={user ? "/dashboard" : "/login"}
            >
              {user ? "אזור הלמידה" : "התחברות"}
            </Link>
          )}
          {ready && user?.verified && user.admin && (
            <NavLink to="/admin" onClick={() => setOpen(false)}>
              ניהול
            </NavLink>
          )}
          <a
            className="button primary small"
            href="/#pricing"
            onClick={() => setOpen(false)}
          >
            הצטרפות לקורס
          </a>
        </nav>
      </div>
      {user && (
        <div className="account-bar">
          <div className="wrap account-inner">
            <Link to="/profile" className="account-identity">
              <UserRound size={17} aria-hidden="true" />
              <span>מחובר לחשבון</span>
              <bdi>{user.email}</bdi>
            </Link>
            <button
              type="button"
              className="account-signout"
              onClick={() => void leaveAccount()}
              disabled={signingOut}
            >
              <LogOut size={17} aria-hidden="true" />
              {signingOut ? "מתנתק…" : "התנתקות"}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
export function Footer() {
  const { data } = useQuery({ queryKey: ["landing"], queryFn: getLanding });
  const s = data?.settings ?? defaults;
  return (
    <footer>
      <div className="wrap footer-inner">
        <Brand name={s.brand} logo={s.logo} />
        <div>
          <b>יצירת קשר</b>
          <p>{s.contact || "פרטי הקשר יפורסמו לקראת פתיחת ההרשמה."}</p>
        </div>
        <nav aria-label="מידע משפטי">
          {legal.map(([id, title]) => (
            <Link key={id} to={"/legal/" + id}>
              {title}
            </Link>
          ))}
        </nav>
        <small>
          © {new Date().getFullYear()} {s.brand}
        </small>
      </div>
    </footer>
  );
}
export function CheckoutLink() {
  return (
    <Button asChild>
      <Link to={"/checkout?course=" + courseId}>
        {demo ? "התנסות ברכישה מקומית" : "מעבר לרכישה"}
      </Link>
    </Button>
  );
}

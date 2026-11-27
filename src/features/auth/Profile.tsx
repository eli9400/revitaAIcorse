import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "../../providers/auth";
import { db, demo } from "../../services/data";
export default function Profile() {
  const { user, ready, signOut } = useAuth();
  const query = useQueryClient();
  const navigate = useNavigate();
  const profile = useQuery({
    queryKey: ["profile", user?.id],
    enabled: !!user,
    queryFn: async () => {
      if (!db) return sessionStorage.getItem("revita.name." + user!.id) ?? "";
      const r = await db
        .from("profiles")
        .select("display_name")
        .eq("id", user!.id)
        .single();
      if (r.error) throw r.error;
      return r.data.display_name as string;
    },
  });
  if (!ready) return <p role="status">טוען…</p>;
  if (!user) return <Navigate to="/login" replace />;
  const id = user.id;
  return (
    <section className="wrap page narrow">
      <div className="panel stack">
        <h1>הפרופיל שלי</h1>
        <p dir="auto">{user.email}</p>
        {profile.isSuccess && (
          <form
            key={profile.data}
            className="fields"
            onSubmit={async (e) => {
              e.preventDefault();
              const name = String(
                new FormData(e.currentTarget).get("name") ?? "",
              ).trim();
              if (db) {
                const r = await db
                  .from("profiles")
                  .update({ display_name: name })
                  .eq("id", id);
                if (r.error) {
                  toast.error("שמירת הפרופיל נכשלה");
                  return;
                }
              } else if (demo)
                sessionStorage.setItem("revita.name." + id, name);
              await query.invalidateQueries({ queryKey: ["profile", id] });
              toast.success("הפרופיל נשמר");
            }}
          >
            <label>
              שם לתצוגה
              <input name="name" maxLength={120} defaultValue={profile.data} />
            </label>
            <button className="button primary">שמירה</button>
          </form>
        )}
        {profile.isError && <p role="alert">לא ניתן לטעון את הפרופיל.</p>}
        <Link to="/dashboard">אזור הלמידה</Link>
        {user.admin && <Link to="/admin">ממשק הניהול</Link>}
        <button
          className="button ghost"
          onClick={() =>
            void signOut()
              .then(() => navigate("/"))
              .catch(() => toast.error("ההתנתקות נכשלה"))
          }
        >
          התנתקות
        </button>
      </div>
    </section>
  );
}

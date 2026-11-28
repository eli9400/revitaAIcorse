import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { db, money } from "../../services/data";
import { toast } from "sonner";
const labels: Record<string, string> = {
  pending: "ממתינה לשיוך",
  matched: "שויכה",
  review: "לבדיקה ידנית",
  refunded: "הוחזרה",
  duplicate: "כפולה",
};
export default function RivhitReceipts() {
  const query = useQueryClient();
  const q = useQuery({
    queryKey: ["rivhit-receipts"],
    enabled: !!db,
    queryFn: async () => {
      const result = await db!
        .from("rivhit_receipts")
        .select(
          "id,customer_email,voucher_number,terminal_number,amount_agorot,currency,transaction_timestamp,created_at,status,verification_status,user_id,purchase_id",
        )
        .order("created_at", { ascending: false })
        .limit(100);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const action = useMutation({
    mutationFn: async ({
      id,
      operation,
      email,
    }: {
      id: string;
      operation: string;
      email?: string;
    }) => {
      const r = await db!.rpc("review_rivhit_receipt", {
        receipt: id,
        operation,
        target_email: email ?? null,
      });
      if (r.error) throw r.error;
    },
    onSuccess: () => {
      void query.invalidateQueries({ queryKey: ["rivhit-receipts"] });
      void query.invalidateQueries({ queryKey: ["admin"] });
      toast.success("הפעולה נשמרה ביומן הביקורת");
    },
    onError: () =>
      toast.error("הפעולה נכשלה. בדקו את פרטי האישור ואת אימות החשבון."),
  });
  const rows = q.data ?? [];
  const date = (value: string) =>
    new Date(value).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem" });
  if (!db) return null;
  return (
    <div className="panel stack">
      <h2>אישורי תשלום מריווחית</h2>
      <p>
        {rows.length
          ? "זמן קליטת האישור האחרון · " + date(rows[0].created_at)
          : "עדיין אין אישורים שנקלטו."}
      </p>
      {q.isError && <p role="alert">טעינת אישורי התשלום נכשלה.</p>}
      {q.isFetching && <p role="status">טוענים אישורי תשלום…</p>}
      {!!rows.length && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>שובר</th>
                <th>דוא״ל</th>
                <th>סכום</th>
                <th>תאריך עסקה</th>
                <th>מצב</th>
                <th>הרשאה</th>
                <th>פעולות</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    {row.terminal_number} / {row.voucher_number}
                  </td>
                  <td>
                    <bdi>{row.customer_email}</bdi>
                  </td>
                  <td>
                    {row.currency === "ILS"
                      ? money(row.amount_agorot)
                      : row.amount_agorot / 100 + " " + row.currency}
                  </td>
                  <td>{date(row.transaction_timestamp)}</td>
                  <td>{labels[row.status]}</td>
                  <td>
                    {row.status === "matched"
                      ? "שויכה רכישה"
                      : row.status === "refunded"
                        ? "נרשם החזר"
                        : "ממתינה"}
                  </td>
                  <td>
                    {["pending", "review"].includes(row.status) && (
                      <form
                        className="fields"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const email = String(
                            new FormData(e.currentTarget).get("target_email") ??
                              "",
                          ).trim();
                          if (
                            window.confirm(
                              "האם אישרת את העסקה מול הספק ואת שיוכה לתלמיד?",
                            )
                          )
                            action.mutate({
                              id: row.id,
                              operation: "approve",
                              email: email || undefined,
                            });
                        }}
                      >
                        <label>
                          חשבון חלופי מאומת לפי הצורך
                          <input
                            type="email"
                            name="target_email"
                            placeholder={row.customer_email}
                            dir="ltr"
                          />
                        </label>
                        <button
                          className="button ghost"
                          disabled={action.isPending}
                        >
                          אישור לאחר בדיקה
                        </button>
                      </form>
                    )}
                    {row.status === "matched" && (
                      <button
                        className="button ghost"
                        disabled={action.isPending}
                        onClick={() => {
                          if (window.confirm("האם ההחזר בוצע אצל הספק?"))
                            action.mutate({ id: row.id, operation: "refund" });
                        }}
                      >
                        רישום החזר
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted">
        מוצגים עד 100 אישורים עדכניים. שגיאות גישה לשרת והודעות חסרות נתונים
        מופיעות בתוויות Gmail.
      </p>
    </div>
  );
}

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { db, demo } from "../services/data";
import { useQueryClient } from "@tanstack/react-query";
type Identity = {
  id: string;
  email: string;
  verified: boolean;
  admin: boolean;
};
type State = {
  user: Identity | null;
  ready: boolean;
  setDemo: (role: "student" | "admin") => void;
  signOut: () => Promise<void>;
};
const Auth = createContext<State>(null!);
export const useAuth = () => useContext(Auth);
export function AuthProvider({ children }: { children: ReactNode }) {
  const query = useQueryClient();
  const [user, setUser] = useState<Identity | null>(() =>
    demo
      ? JSON.parse(sessionStorage.getItem("revita.identity") ?? "null")
      : null,
  );
  const [ready, setReady] = useState(!db);
  useEffect(() => {
    const client = db;
    if (!client) return;
    let revision = 0;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, session) => {
      const current = ++revision;
      clearTimeout(timer);
      const account = session?.user;
      if (!account) {
        setUser(null);
        setReady(true);
        return;
      }
      timer = setTimeout(async () => {
        const role = await client.rpc("is_admin");
        if (account.email_confirmed_at)
          void client.rpc("claim_rivhit_receipts").then((result) => {
            if (result.data)
              void query.invalidateQueries({
                queryKey: ["learning", account.id],
              });
          });
        if (active && current === revision) {
          setUser({
            id: account.id,
            email: account.email ?? "",
            verified: Boolean(account.email_confirmed_at),
            admin: role.data === true,
          });
          setReady(true);
        }
      }, 0);
    });
    return () => {
      active = false;
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, []);
  const setDemo = (role: "student" | "admin") => {
    if (!demo) return;
    const identity = {
      id: "demo-" + role,
      email: role + "@example.test",
      verified: true,
      admin: role === "admin",
    };
    query.clear();
    sessionStorage.setItem("revita.identity", JSON.stringify(identity));
    setUser(identity);
  };
  const signOut = async () => {
    if (db) {
      const { error } = await db.auth.signOut();
      if (error) throw error;
    }
    if (demo) sessionStorage.removeItem("revita.identity");
    query.clear();
    setUser(null);
  };
  return (
    <Auth.Provider value={{ user, ready, setDemo, signOut }}>
      {children}
    </Auth.Provider>
  );
}

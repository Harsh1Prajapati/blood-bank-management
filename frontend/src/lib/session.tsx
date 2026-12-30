import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { api, resetDemo } from "./api";
import type { Role, User } from "./types";

interface Session {
  user: User | null;
  demo: boolean;
  ready: boolean;
  setUser: (user: User | null) => void;
  enterDemo: (role: Role) => Promise<User>;
  logout: () => Promise<void>;
  restartDemo: () => Promise<void>;
}

const Context = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ user: User | null; demo: boolean; ready: boolean }>({ user: null, demo: false, ready: false });

  useEffect(() => {
    api<{ user: User | null; demo: boolean }>("GET", "/auth/me")
      .then((r) => setState({ ...r, ready: true }))
      .catch(() => setState({ user: null, demo: false, ready: true }));
  }, []);

  const setUser = useCallback((user: User | null) => setState((s) => ({ ...s, user })), []);
  const enterDemo = useCallback(async (role: Role) => {
    const { user } = await api<{ user: User }>("POST", "/demo/start", { role });
    setUser(user);
    return user;
  }, [setUser]);
  const logout = useCallback(async () => {
    await api("POST", "/auth/logout");
    setUser(null);
  }, [setUser]);
  const restartDemo = useCallback(async () => {
    const role = state.user?.role ?? "admin";
    resetDemo();
    await enterDemo(role);
  }, [enterDemo, state.user]);

  const value = useMemo(() => ({ ...state, setUser, enterDemo, logout, restartDemo }), [state, setUser, enterDemo, logout, restartDemo]);
  return <Context value={value}>{children}</Context>;
}

export function useSession(): Session {
  const session = useContext(Context);
  if (!session) throw new Error("SessionProvider is missing");
  return session;
}

export const homeOf = (role: Role) => ({ admin: "/app", staff: "/app", hospital: "/app/requests", donor: "/app/me" })[role];

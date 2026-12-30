import { useEffect, useState } from "react";
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { Activity, CalendarDays, ClipboardList, Droplet, FlaskConical, History, LayoutDashboard, LogOut, Menu, Moon, RotateCcw, Search, Settings, Sun, UserRound, Users, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { homeOf, useSession } from "../lib/session";
import type { Role } from "../lib/types";
import { Palette } from "./palette";
import { useAction } from "./ui";

const LINKS: Array<{ to: string; name: string; icon: LucideIcon; roles: Role[]; end?: boolean }> = [
  { to: "/app", name: "Dashboard", icon: LayoutDashboard, roles: ["admin", "staff"], end: true },
  { to: "/app/me", name: "My page", icon: UserRound, roles: ["donor"] },
  { to: "/app/requests", name: "Requests", icon: ClipboardList, roles: ["admin", "staff", "hospital"] },
  { to: "/app/stock", name: "Stock", icon: Droplet, roles: ["admin", "staff"] },
  { to: "/app/donations", name: "Testing", icon: FlaskConical, roles: ["admin", "staff"] },
  { to: "/app/donors", name: "Donors", icon: Users, roles: ["admin", "staff"] },
  { to: "/app/camps", name: "Camps", icon: CalendarDays, roles: ["admin", "staff", "donor"] },
  { to: "/app/reports", name: "Reports", icon: Activity, roles: ["admin", "staff"] },
  { to: "/app/history", name: "History", icon: History, roles: ["admin"] },
  { to: "/app/settings", name: "Settings", icon: Settings, roles: ["admin"] },
];
export const ROLES: Record<Role, string> = { admin: "Admin", staff: "Lab staff", hospital: "Hospital", donor: "Donor" };

export function ThemeButton() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme ?? "light");
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button type="button" className="icon-button" aria-label={`Use ${next} colours`} onClick={() => {
      document.documentElement.dataset.theme = next;
      localStorage.setItem("theme", next);
      setTheme(next);
    }}>{theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}</button>
  );
}

export const Logo = () => (
  <span className="logo"><img src="/icon.svg" alt="" width={28} height={28} />LifeLink</span>
);

export function Shell() {
  const { user, demo, ready, enterDemo, logout, restartDemo } = useSession();
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const { busy, run } = useAction();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const canSearch = user?.role === "admin" || user?.role === "staff";

  useEffect(() => {
    document.querySelector("main")?.scrollTo(0, 0);
  }, [pathname]);
  useEffect(() => {
    if (!canSearch) return;
    const press = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [canSearch]);

  if (!ready) return <div className="state full"><span className="loader" /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: pathname }} />;

  return (
    <div className="shell">
      <a className="skip" href="#content">Skip to the page</a>
      <aside className={menu ? "open" : ""}>
        <div className="aside-top"><Logo /><button type="button" className="icon-button only-small" onClick={() => setMenu(false)} aria-label="Close the menu"><X size={18} /></button></div>
        <nav aria-label="Main">
          {LINKS.filter((l) => l.roles.includes(user.role)).map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end} onClick={() => setMenu(false)}><l.icon size={18} aria-hidden="true" />{l.name}</NavLink>
          ))}
        </nav>
        {demo && (
          <div className="demo-box">
            <label htmlFor="role">Demo: view as</label>
            <select id="role" value={user.role} disabled={busy} onChange={(e) => void run(async () => {
              const next = await enterDemo(e.target.value as Role);
              setMenu(false);
              await navigate(homeOf(next.role));
            })}>{Object.entries(ROLES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select>
            <button type="button" className="text-button" disabled={busy} onClick={() => void run(async () => { await restartDemo(); await navigate(homeOf(user.role)); window.location.reload(); })}><RotateCcw size={14} aria-hidden="true" />Reset sample data</button>
          </div>
        )}
      </aside>
      {menu && <button type="button" className="shade" aria-label="Close the menu" onClick={() => setMenu(false)} />}
      <div className="body">
        <header className="topbar">
          <button type="button" className="icon-button only-small" onClick={() => setMenu(true)} aria-label="Open the menu"><Menu size={20} /></button>
          {canSearch ? <button type="button" className="search-button" onClick={() => setSearch(true)}><Search size={16} aria-hidden="true" /><span>Search donors, bags, requests</span><kbd>Ctrl K</kbd></button> : <span className="grow" />}
          <ThemeButton />
          <div className="who"><strong>{user.name}</strong><small>{user.hospital ?? ROLES[user.role]}</small></div>
          <button type="button" className="icon-button" aria-label="Log out" onClick={() => void run(async () => { await logout(); await navigate("/"); })}><LogOut size={18} /></button>
        </header>
        <main id="content" tabIndex={-1}><Outlet /></main>
      </div>
      {search && <Palette onClose={() => setSearch(false)} />}
    </div>
  );
}

/** Keeps a page for the roles that may see it. The server checks again. */
export function Only({ roles, children }: { roles: Role[]; children: React.ReactNode }) {
  const { user } = useSession();
  if (user && !roles.includes(user.role)) return <Navigate to={homeOf(user.role)} replace />;
  return children;
}

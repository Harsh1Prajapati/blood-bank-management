import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowRight, Building2, FlaskConical, HeartHandshake, ShieldCheck } from "lucide-react";

import { GROUPS } from "../lib/types";
import type { Camp, Group, Role, Stock } from "../lib/types";
import { day, plural } from "../lib/format";
import { homeOf, useSession } from "../lib/session";
import { useApi } from "../lib/use-api";
import { Rack } from "../parts/blood-bag";
import { Logo, ROLES, ThemeButton } from "../parts/shell";
import { Button, Tabs, Type, useAction } from "../parts/ui";

interface Overview { stock: Stock[]; camps: Camp[]; notice: { text: string } | null; donors: number; issued: number }

const DOORS: Array<{ role: Role; icon: typeof Building2; text: string }> = [
  { role: "admin", icon: ShieldCheck, text: "Dashboard, reports, accounts" },
  { role: "staff", icon: FlaskConical, text: "Testing, stock, issuing" },
  { role: "hospital", icon: Building2, text: "Ask for blood, follow it" },
  { role: "donor", icon: HeartHandshake, text: "History and next date" },
];

const PATH = [
  ["Donor check", "Age, weight, haemoglobin and the days since the last donation are checked before the needle."],
  ["Testing", "Five screening tests. A bag cannot enter the stock while one is open, and a reactive bag never does."],
  ["Components", "One donation becomes red cells, platelets and plasma, each with its own barcode, storage and expiry date."],
  ["Matching", "For each request the system offers safe groups only, and the bag that expires first."],
  ["Issue", "Staff confirm the cross-match and write who took the bags. The path stays on record."],
];

export function Landing() {
  const { data } = useApi<Overview>("/public/overview");
  const { user, demo, enterDemo } = useSession();
  const { busy, run } = useAction();
  const navigate = useNavigate();
  const enter = (role: Role) => void run(async () => {
    const next = await enterDemo(role);
    await navigate(homeOf(next.role));
  });

  return (
    <div className="landing">
      <header className="site-top">
        <Logo />
        <nav aria-label="Site"><a href="#match">Who can receive</a><a href="#path">How it works</a>{Boolean(data?.camps.length) && <a href="#camps">Camps</a>}</nav>
        <ThemeButton />
        {user ? <Link className="button main" to={homeOf(user.role)}>Open LifeLink</Link> : <Link className="button plain" to="/login">Log in</Link>}
      </header>

      <section className="hero">
        <h1>Every bag of blood, from donor to patient</h1>
        <p>LifeLink runs a blood bank: donors, testing, stock, hospital requests and camps. It picks safe bags, warns before blood expires and remembers who did what.</p>
        {demo ? (
          <div className="doors" role="group" aria-label="Open the demo as">
            {DOORS.map(({ role, icon: Icon, text }) => (
              <button key={role} type="button" disabled={busy} onClick={() => enter(role)}>
                <Icon size={20} aria-hidden="true" /><span><strong>Open as {ROLES[role].toLowerCase()}</strong><small>{text}</small></span><ArrowRight size={16} aria-hidden="true" />
              </button>
            ))}
          </div>
        ) : (
          <div className="actions"><Link className="button main" to="/signup">Register as a donor</Link><Link className="button plain" to="/login">Log in</Link></div>
        )}
        {demo && <p className="soft">No account needed. You get your own copy with sample data, so change anything you like.</p>}
      </section>

      <section className="wall" aria-labelledby="wall-title">
        <div className="wall-head">
          <h2 id="wall-title">Red cells in stock now</h2>
          {data?.notice && <p>{data.notice.text}</p>}
        </div>
        {data ? <Rack stock={data.stock} /> : <div className="rack empty" />}
        <p className="soft">The dashed line on each bag is the minimum the blood bank wants to keep.{demo && " Sample data."}</p>
      </section>

      <Match />

      <section id="path" className="path">
        <h2>What happens to one bag</h2>
        <ol>{PATH.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}</ol>
      </section>

      {Boolean(data?.camps.length) && (
        <section id="camps" className="camp-list">
          <h2>Coming donation camps</h2>
          <ul>{data!.camps.map((c) => <li key={c.id}><time dateTime={c.day}>{day(c.day)}</time><strong>{c.name}</strong><span>{c.venue}, {c.city}</span><span className="soft">Target {plural(c.target, "bag")}</span></li>)}</ul>
        </section>
      )}

      <footer className="site-foot">
        <p>Built by <a href="https://github.com/Harsh1Prajapati">Harsh Prajapati</a> and <a href="https://github.com/Souvik-Routh">Souvik Routh</a>. <a href="https://github.com/Harsh1Prajapati/blood-bank-management">Source code on GitHub</a></p>
        <p className="soft">A software project, not a real blood bank. In an emergency, contact your nearest hospital.</p>
      </footer>
    </div>
  );
}

function Match() {
  const [mode, setMode] = useState<"Red cells" | "Plasma">("Red cells");
  const [group, setGroup] = useState<Group>("A+");
  const { data } = useApi<Record<Group, Group[]>>(`/public/compatibility?component=${encodeURIComponent(mode)}`);
  const from = data?.[group] ?? [];
  const to = data ? GROUPS.filter((g) => data[g].includes(group)) : [];
  return (
    <section id="match" className="match">
      <h2>Who can receive from whom</h2>
      <Tabs label="Component" value={mode} onChange={setMode} options={[{ value: "Red cells", label: "Red cells" }, { value: "Plasma", label: "Plasma" }]} />
      <div className="match-board">
        <div><h3>Can give to {group.replace("-", "\u2212")}</h3><div className="chips">{GROUPS.map((g) => <span key={g} className={from.includes(g) ? "on" : ""}><Type of={g} /></span>)}</div></div>
        <div className="picker" role="group" aria-label="Blood group">{GROUPS.map((g) => <Button key={g} kind={g === group ? "main" : "quiet"} aria-pressed={g === group} onClick={() => setGroup(g)}><Type of={g} /></Button>)}</div>
        <div><h3>Can receive from {group.replace("-", "\u2212")}</h3><div className="chips">{GROUPS.map((g) => <span key={g} className={to.includes(g) ? "on" : ""}><Type of={g} /></span>)}</div></div>
      </div>
    </section>
  );
}

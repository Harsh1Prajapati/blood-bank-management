import { Link, useNavigate } from "react-router";
import { AlertTriangle, ArrowDown, ArrowUp } from "lucide-react";

import { change, day, fromNow, requestCode, shortDay, time } from "../lib/format";
import type { Bag, BloodRequest, LogEntry, Stock } from "../lib/types";
import { useApi } from "../lib/use-api";
import { Rack } from "../parts/blood-bag";
import { Lines } from "../parts/charts";
import { Empty, Heading, State, Tag, Type } from "../parts/ui";

interface Data {
  stock: Stock[];
  figures: Record<"available" | "expiring" | "open_requests" | "emergencies" | "testing" | "donations" | "donations_before" | "issued" | "issued_before", number>;
  flow: Array<{ day: string; collected: number; issued: number }>;
  expiring: Bag[];
  requests: BloodRequest[];
  events: LogEntry[];
}

export function Dashboard() {
  const { data, error, loading, reload } = useApi<Data>("/dashboard");
  const navigate = useNavigate();
  if (!data) return <><Heading title="Dashboard" /><State loading={loading} error={error} onRetry={reload} /></>;
  const { figures: f, stock } = data;
  const short = stock.filter((s) => s.status !== "good");
  const urgent = data.requests.find((r) => r.urgency === "Emergency" && r.status === "pending");
  return (
    <>
      <Heading title="Dashboard" note={day(new Date().toISOString())} />
      {urgent && (
        <Link className="alarm" to={`/app/requests/${urgent.id}`}>
          <AlertTriangle size={20} aria-hidden="true" />
          <span><strong>Emergency: {urgent.units} × {urgent.blood_group.replace("-", "\u2212")} {urgent.component.toLowerCase()}</strong>{urgent.hospital} needs it {fromNow(urgent.needed_by)}</span><b>Open</b>
        </Link>
      )}
      <section className="figures" aria-label="Key figures">
        <Figure name="Bags in stock" value={f.available} to="/app/stock" />
        <Figure name="Expire within 7 days" value={f.expiring} to="/app/stock?expiring=1" />
        <Figure name="Open requests" value={f.open_requests} to="/app/requests" />
        <Figure name="Waiting for tests" value={f.testing} to="/app/donations" />
        <Figure name="Donations, 30 days" value={f.donations} before={f.donations_before} to="/app/reports" />
        <Figure name="Bags issued, 30 days" value={f.issued} before={f.issued_before} to="/app/reports" />
      </section>

      <section className="panel">
        <header><h2>Red cells by group</h2><p className="soft">{short.length ? `Below the minimum: ${short.map((s) => s.group.replace("-", "\u2212")).join(", ")}` : "Every group is above its minimum."}</p></header>
        <Rack stock={stock} onPick={(s) => void navigate(`/app/stock?blood_group=${encodeURIComponent(s.group)}&component=Red+cells&status=available`)} />
        <div className="scroll"><table className="cover">
          <thead><tr><th>Group</th>{stock.map((s) => <th key={s.group} className="right">{s.group.replace("-", "\u2212")}</th>)}</tr></thead>
          <tbody>
            <tr><th>Reserved</th>{stock.map((s) => <td key={s.group} className="right">{s.reserved}</td>)}</tr>
            <tr><th>Lasts, at the use of the last 30 days</th>{stock.map((s) => <td key={s.group} className="right">{s.days_left == null ? "Not used" : `${Math.round(s.days_left)} d`}</td>)}</tr>
          </tbody>
        </table></div>
      </section>

      <div className="columns">
        <section className="panel">
          <header><h2>Open requests</h2><Link to="/app/requests">See all</Link></header>
          {data.requests.length ? <ul className="rows">{data.requests.map((r) => (
            <li key={r.id}><Link to={`/app/requests/${r.id}`}><Type of={r.blood_group} /><span><strong>{r.units} × {r.component}</strong><small>{r.hospital}, {requestCode(r.id)}</small></span><Tag of={r.status === "reserved" ? "reserved" : r.urgency} /><time>{fromNow(r.needed_by)}</time></Link></li>
          ))}</ul> : <Empty title="No open requests" />}
        </section>
        <section className="panel">
          <header><h2>Use these first</h2><Link to="/app/stock?expiring=1">See all</Link></header>
          {data.expiring.length ? <ul className="rows">{data.expiring.map((b) => (
            <li key={b.id}><Link to={`/app/stock/${b.id}`}><Type of={b.blood_group} /><span><strong>{b.component}</strong><small className="code">{b.number}</small></span><time>Expires {fromNow(b.expires_on)}</time></Link></li>
          ))}</ul> : <Empty title="Nothing expires this week" />}
        </section>
      </div>

      <div className="columns wide-left">
        <section className="panel">
          <header><h2>Collected and issued, last 30 days</h2></header>
          <Lines title="Donations collected and bags issued each day" label="day" format={shortDay} rows={data.flow} series={[{ key: "collected", name: "Donations collected", tone: "blue" }, { key: "issued", name: "Bags issued", tone: "red" }]} />
        </section>
        <section className="panel">
          <header><h2>Latest work</h2></header>
          <ol className="steps small">{data.events.map((e) => <li key={e.id}><span>{e.what}</span><small>{e.who}, {time(e.at)}</small></li>)}</ol>
        </section>
      </div>
    </>
  );
}

function Figure({ name, value, before, to }: { name: string; value: number; before?: number; to: string }) {
  const moved = before === undefined ? null : change(value, before);
  return (
    <Link to={to} className="figure">
      <span>{name}</span><strong>{value.toLocaleString("en-IN")}</strong>
      {moved !== null && <small>{moved >= 0 ? <ArrowUp size={13} aria-hidden="true" /> : <ArrowDown size={13} aria-hidden="true" />}{Math.abs(moved)}% {moved >= 0 ? "more" : "less"} than the 30 days before</small>}
    </Link>
  );
}

import { useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { Printer, Search } from "lucide-react";

import { api } from "../lib/api";
import { day, daysUntil, fromNow } from "../lib/format";
import { COMPONENTS, GROUPS } from "../lib/types";
import type { Bag, Page, Step } from "../lib/types";
import { useApi, useSlow } from "../lib/use-api";
import { Barcode } from "../parts/barcode";
import { Button, Dialog, Empty, Heading, Pager, Select, State, Tag, Type, useAction } from "../parts/ui";

const STATUS = ["available", "reserved", "issued", "expired", "discarded"].map((s) => ({ value: s, label: s.charAt(0).toUpperCase() + s.slice(1) }));

export function StockPage() {
  const { id } = useParams();
  const { search } = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const set = (name: string, value: string) => setParams((old) => {
    if (value) old.set(name, value);
    else old.delete(name);
    if (name !== "page") old.delete("page");
    return old;
  }, { replace: true });
  const query = new URLSearchParams(params);
  if (!query.has("status") && !query.has("q") && !query.has("expiring")) query.set("status", "available");
  const { data, error, loading, reload } = useApi<Page<Bag> & { stock: Array<{ component: string; available: number }> }>(`/bags?${useSlow(query.toString())}`);

  return (
    <>
      <Heading title="Stock" note={data && data.stock.map((s) => `${s.available} ${s.component.toLowerCase()}`).join(", ")} />
      <div className="filters">
        <div className="search-box"><Search size={16} aria-hidden="true" /><input aria-label="Bag number" placeholder="Bag number, or scan it" value={params.get("q") ?? ""} onChange={(e) => set("q", e.target.value)} /></div>
        <Select label="Group" empty="All groups" options={GROUPS} value={params.get("blood_group") ?? ""} onChange={(e) => set("blood_group", e.target.value)} />
        <Select label="Component" empty="All components" options={COMPONENTS} value={params.get("component") ?? ""} onChange={(e) => set("component", e.target.value)} />
        <Select label="Status" empty={params.get("q") ? "Any status" : undefined} options={STATUS} value={params.get("expiring") ? "available" : (params.get("status") ?? (params.get("q") ? "" : "available"))} onChange={(e) => set("status", e.target.value)} />
        <label className="check"><input type="checkbox" checked={params.has("expiring")} onChange={(e) => set("expiring", e.target.checked ? "1" : "")} /><span>Expires within 7 days</span></label>
      </div>
      {!data ? <State loading={loading} error={error} onRetry={reload} /> : !data.items.length ? <Empty title="No bags match">Change the filters to see more.</Empty> : (
        <div className="scroll panel flush"><table className={loading ? "stale" : ""}>
          <thead><tr><th>Bag</th><th>Group</th><th>Component</th><th>Collected</th><th>Expires</th><th>Status</th></tr></thead>
          <tbody>{data.items.map((b) => {
            const left = daysUntil(b.expires_on);
            const live = b.status === "available" || b.status === "reserved";
            return (
              <tr key={b.id}>
                <td><Link className="row-link code" to={{ pathname: `/app/stock/${b.id}`, search }}>{b.number}</Link></td><td><Type of={b.blood_group} /></td><td>{b.component}</td><td>{day(b.collected_on)}</td>
                <td>{day(b.expires_on)}{live && left <= 7 && <small className="soon"> {fromNow(b.expires_on)}</small>}</td><td><Tag of={b.status} /></td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
      {data && <Pager {...data} onPage={(p) => set("page", String(p))} />}
      {id && <BagCard key={id} id={id} onClose={() => void navigate({ pathname: "/app/stock", search })} onChange={reload} />}
    </>
  );
}

type Detail = { bag: Bag & { donor: string; donor_id: number; store: string; hospital: string | null; siblings: Array<{ id: number; number: string; component: string; status: string }> }; steps: Step[]; discard_reasons: string[] };

function BagCard({ id, onClose, onChange }: { id: string; onClose: () => void; onChange: () => Promise<void> }) {
  const { data, error, loading, reload } = useApi<Detail>(`/bags/${id}`);
  const [reason, setReason] = useState("");
  const { busy, run } = useAction();
  const { search } = useLocation();
  if (!data) return <Dialog side title="Bag" onClose={onClose}><State loading={loading} error={error} onRetry={reload} /></Dialog>;
  const { bag, steps } = data;
  return (
    <Dialog side title="Bag" onClose={onClose}>
      <div className="bag-tag">
        <div><Type of={bag.blood_group} /><span><strong>{bag.component}</strong><small>{bag.volume_ml} ml</small></span></div>
        <Barcode text={bag.number} /><p className="code">{bag.number}</p>
        <dl><div><dt>Collected</dt><dd>{day(bag.collected_on)}</dd></div><div><dt>Expires</dt><dd>{day(bag.expires_on)}</dd></div><div><dt>Store</dt><dd>{bag.store}</dd></div></dl>
      </div>
      <div className="actions"><Tag of={bag.status} /><Button onClick={() => window.print()}><Printer size={16} />Print label</Button></div>
      <h3>The path of this bag</h3>
      <ol className="steps">{steps.map((s, i) => <li key={i}><span>{s.text}</span><small>{day(s.at)}{s.who && `, ${s.who}`}</small></li>)}</ol>
      <p className="soft">Donor: <Link to={`/app/donors/${bag.donor_id}`}>{bag.donor}</Link></p>
      {bag.siblings.length > 0 && <><h3>From the same donation</h3><ul className="items">{bag.siblings.map((s) => <li key={s.id}><Link className="code" to={{ pathname: `/app/stock/${s.id}`, search }}>{s.number}</Link> {s.component} <Tag of={s.status} /></li>)}</ul></>}
      {bag.status === "available" && (
        <form className="inline" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api("POST", `/bags/${bag.id}/discard`, { reason }); await reload(); await onChange(); }, "The bag was discarded"); }}>
          <Select label="Discard this bag" empty="Choose a reason" options={data.discard_reasons} value={reason} onChange={(e) => setReason(e.target.value)} /><Button type="submit" kind="danger" disabled={!reason} busy={busy}>Discard</Button>
        </form>
      )}
    </Dialog>
  );
}

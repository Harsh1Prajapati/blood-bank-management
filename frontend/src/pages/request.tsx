import { useState } from "react";
import { Link, useParams } from "react-router";
import { ArrowLeft, Check, Phone } from "lucide-react";

import { api } from "../lib/api";
import { day, fromNow, plural, requestCode, shortDay, time } from "../lib/format";
import { useSession } from "../lib/session";
import type { Bag, BloodRequest, Donor, Group, Step } from "../lib/types";
import { useApi } from "../lib/use-api";
import { Button, Dialog, Heading, Input, State, Tag, Type, useAction, useForm, useToast } from "../parts/ui";

interface Data { request: BloodRequest; bags: Bag[]; steps: Step[]; groups: Group[]; suggested?: Bag[]; stock?: Partial<Record<Group, number>>; donors?: Donor[] }

export function RequestPage() {
  const { id } = useParams();
  const { user } = useSession();
  const { data, error, loading, reload } = useApi<Data>(`/requests/${id}`);
  const { busy, run } = useAction();
  const [issuing, setIssuing] = useState(false);
  if (!data) return <State loading={loading} error={error} onRetry={reload} />;

  const { request: r, bags, suggested = [], stock = {}, donors } = data;
  const team = user?.role !== "hospital";
  const open = r.status === "pending" || r.status === "reserved";
  const missing = r.units - r.bags;
  const act = (what: string, done: string) => void run(async () => { await api("POST", `/requests/${r.id}/${what}`); await reload(); }, done);

  return (
    <>
      <Link className="back" to="/app/requests"><ArrowLeft size={16} aria-hidden="true" />Requests</Link>
      <Heading title={`${r.units} × ${r.blood_group.replace("-", "\u2212")} ${r.component.toLowerCase()}`} note={`${requestCode(r.id)}, ${r.hospital}, ${r.city}`}>
        {team && r.status === "reserved" && <Button kind="main" onClick={() => setIssuing(true)}>Issue the bags</Button>}
        {team && r.status === "pending" && suggested.length > 0 && <Button kind="main" busy={busy} onClick={() => act("reserve", `Reserved ${plural(suggested.length, "bag")}`)}>Reserve {plural(suggested.length, "bag")}</Button>}
        {team && open && r.bags > 0 && <Button busy={busy} onClick={() => act("release", "The bags are back in stock")}>Release</Button>}
        {open && <Button kind="danger" busy={busy} onClick={() => window.confirm("Cancel this request? Reserved bags go back into stock.") && act("cancel", "Request cancelled")}>Cancel request</Button>}
      </Heading>

      <dl className="facts">
        <div><dt>Status</dt><dd><Tag of={r.status} /> {open && <Tag of={r.urgency} />}</dd></div>
        <div><dt>Patient</dt><dd className="code">{r.patient_ref}</dd></div>
        <div><dt>Needed on</dt><dd>{day(r.needed_by)}{open && ` (${fromNow(r.needed_by)})`}</dd></div>
        <div><dt>Reason</dt><dd>{r.reason ?? "Not given"}</dd></div>
        {r.received_by && <div><dt>Taken by</dt><dd>{r.received_by}</dd></div>}
      </dl>

      {bags.length > 0 && <section className="panel"><header><h2>{r.status === "issued" ? "Issued bags" : "Reserved bags"}</h2><p className="soft">{r.bags} of {r.units}</p></header><BagRows bags={bags} link={team} /></section>}

      {team && r.status === "pending" && (
        <section className="panel">
          <header><h2>Matching stock</h2><p className="soft">{plural(missing, "bag")} still needed</p></header>
          <ol className="match-order">{data.groups.map((g, i) => <li key={g} className={stock[g] ? "on" : ""}><Type of={g} /><span>{plural(stock[g] ?? 0, "bag")}</span>{i === 0 && <small>Same group</small>}</li>)}</ol>
          {suggested.length ? <><h3>Suggested, the soonest expiry first</h3><BagRows bags={suggested} link /></> : <p className="soft">No bag of a safe group lasts until {shortDay(r.needed_by)}.</p>}
        </section>
      )}

      {donors && (
        <section className="panel">
          <header><h2>Donors who can give now</h2><p className="soft">Stock is not enough. These people are eligible today and their group is safe for the patient.</p></header>
          {donors.length ? <div className="scroll"><table><thead><tr><th>Donor</th><th>Group</th><th>City</th><th>Last donation</th><th>Phone</th></tr></thead><tbody>{donors.map((d) => (
            <tr key={d.id}><td><Link to={`/app/donors/${d.id}`}>{d.name}</Link></td><td><Type of={d.blood_group} /></td><td>{d.city}</td><td>{d.last_donation ? day(d.last_donation) : "Never"}</td><td className="code"><Phone size={13} aria-hidden="true" /> {d.phone}</td></tr>
          ))}</tbody></table></div> : <p className="soft">No registered donor can give today.</p>}
        </section>
      )}

      <section className="panel"><header><h2>What happened</h2></header>
        <ol className="steps">{data.steps.length ? data.steps.map((s, i) => <li key={i}><span>{s.what}</span><small>{s.who}, {time(s.at)}</small></li>) : <li><span>Request received</span><small>{time(r.created_at)}</small></li>}</ol>
      </section>
      {issuing && <Issue request={r} onClose={() => setIssuing(false)} onDone={reload} />}
    </>
  );
}

export const BagRows = ({ bags, link }: { bags: Bag[]; link?: boolean }) => (
  <div className="scroll"><table><thead><tr><th>Bag</th><th>Group</th><th>Component</th><th>Volume</th><th>Expires</th></tr></thead><tbody>{bags.map((b) => (
    <tr key={b.id}><td>{link ? <Link className="code" to={`/app/stock/${b.id}`}>{b.number}</Link> : <span className="code">{b.number}</span>}</td><td><Type of={b.blood_group} /></td><td>{b.component}</td><td>{b.volume_ml} ml</td><td>{day(b.expires_on)}</td></tr>
  ))}</tbody></table></div>
);

function Issue({ request, onClose, onDone }: { request: BloodRequest; onClose: () => void; onDone: () => Promise<void> }) {
  const toast = useToast();
  const { submit, busy, problems } = useForm(async (v) => {
    await api("POST", `/requests/${request.id}/issue`, { received_by: v.received_by, crossmatch: v.crossmatch === "on" });
    toast(`Issued ${plural(request.units, "bag")}`);
    onClose();
    await onDone();
  });
  return (
    <Dialog title={`Issue ${plural(request.units, "bag")}`} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <label className="check"><input type="checkbox" name="crossmatch" aria-invalid={Boolean(problems.crossmatch)} /><span>The cross-match with patient <b className="code">{request.patient_ref}</b> is compatible</span></label>
        {problems.crossmatch && <small className="problem">{problems.crossmatch}</small>}
        <Input label="Who takes the bags" name="received_by" placeholder="Name of the nurse or driver" error={problems.received_by} />
        <Button type="submit" kind="main" busy={busy}><Check size={16} />Issue</Button>
      </form>
    </Dialog>
  );
}

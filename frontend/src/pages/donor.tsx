import { useState } from "react";
import { Link, useParams } from "react-router";
import { ArrowLeft } from "lucide-react";

import { api } from "../lib/api";
import { age, day, fromNow, plural } from "../lib/format";
import type { Donor, Group } from "../lib/types";
import { useApi } from "../lib/use-api";
import { Button, Dialog, Empty, Heading, Input, Ready, State, Tag, Type, useAction, useForm, useToast } from "../parts/ui";
import { Collect } from "./donations";
import { DonorForm } from "./donors";

interface Item { id: number; collected_on: string; hemoglobin: number; status: string; camp: string | null; bags: number; used: number }
interface Data { donor: Donor; history: Item[]; helps?: Group[] }

const Past = ({ history }: { history: Item[] }) => (history.length ? (
  <div className="scroll"><table><thead><tr><th>Date</th><th>Place</th><th>Haemoglobin</th><th>Tests</th><th>Bags used for patients</th></tr></thead><tbody>{history.map((h) => (
    <tr key={h.id}><td>{day(h.collected_on)}</td><td>{h.camp ?? "Blood bank"}</td><td>{h.hemoglobin} g/dL</td><td><Tag of={h.status}>{{ passed: "Clear", failed: "Discarded", testing: "Waiting" }[h.status]}</Tag></td><td>{h.bags ? `${h.used} of ${h.bags}` : "None yet"}</td></tr>
  ))}</tbody></table></div>
) : <Empty title="No donations yet" />);

export function DonorPage() {
  const { id } = useParams();
  const { data, error, loading, reload } = useApi<Data>(`/donors/${id}`);
  const [open, setOpen] = useState<"edit" | "collect" | "wait" | null>(null);
  const { busy, run } = useAction();
  if (!data) return <State loading={loading} error={error} onRetry={reload} />;
  const { donor: d, history } = data;
  const close = () => setOpen(null);
  return (
    <>
      <Link className="back" to="/app/donors"><ArrowLeft size={16} aria-hidden="true" />Donors</Link>
      <Heading title={d.name} note={`${d.gender}, ${age(d.birth_date)} years, ${d.city}`}>
        <Button kind="main" disabled={!d.eligibility.ok} onClick={() => setOpen("collect")}>Record a donation</Button>
        <Button onClick={() => setOpen("edit")}>Change details</Button>
        {d.deferred_until ? <Button busy={busy} onClick={() => void run(async () => { await api("POST", `/donors/${d.id}/defer`, { days: 0 }); await reload(); }, "Waiting period removed")}>Remove waiting period</Button> : !d.permanent && <Button onClick={() => setOpen("wait")}>Ask to wait</Button>}
      </Heading>
      <dl className="facts">
        <div><dt>Blood group</dt><dd><Type of={d.blood_group} /></dd></div><div><dt>Now</dt><dd><Ready of={d.eligibility} /></dd></div><div><dt>Phone</dt><dd className="code">{d.phone}</dd></div>
        <div><dt>Weight</dt><dd>{d.weight_kg ? `${d.weight_kg} kg` : "Not known"}</dd></div><div><dt>Donations</dt><dd>{d.donations}</dd></div>
      </dl>
      {!d.eligibility.ok && <p className="warning">{d.eligibility.reasons.join(" ")}</p>}
      <section className="panel"><header><h2>Donations</h2></header><Past history={history} /></section>
      {open === "edit" && <DonorForm donor={d} onClose={close} onDone={reload} />}
      {open === "collect" && <Collect donor={d} onClose={close} onDone={reload} />}
      {open === "wait" && <Wait id={d.id} onClose={close} onDone={reload} />}
    </>
  );
}

function Wait({ id, onClose, onDone }: { id: number; onClose: () => void; onDone: () => Promise<void> }) {
  const { submit, busy, problems } = useForm(async (v) => {
    await api("POST", `/donors/${id}/defer`, v);
    onClose();
    await onDone();
  });
  return (
    <Dialog title="Ask to wait" onClose={onClose}><form onSubmit={submit} noValidate>
      <Input label="Days to wait" name="days" type="number" min={1} defaultValue={30} error={problems.days} /><Input label="Reason" name="reason" placeholder="Fever, medicine, recent travel" error={problems.reason} /><Button type="submit" kind="main" busy={busy}>Save</Button>
    </form></Dialog>
  );
}

export function MyPage() {
  const { data, error, loading, reload } = useApi<Data>("/me/donor");
  const toast = useToast();
  const { submit, busy, problems } = useForm(async (v) => {
    await api("PUT", "/me/donor", v);
    toast("Saved");
    await reload();
  });
  if (!data) return <State loading={loading} error={error} onRetry={reload} />;
  const { donor: d, history, helps = [] } = data;
  const used = history.reduce((n, h) => n + h.used, 0);
  const e = d.eligibility;
  return (
    <>
      <Heading title={`Hello, ${d.name.split(" ")[0]}`} note={history.length ? `${plural(history.length, "donation")} so far. ${used ? `${plural(used, "bag")} from your blood reached patients.` : ""}` : "Thank you for registering."} />
      <section className={`next ${e.ok ? "ok" : ""}`}>
        <Type of={d.blood_group} />
        <div><h2>{e.ok ? "You can donate today" : e.next_date ? `You can donate from ${day(e.next_date)}` : "You cannot donate at the moment"}</h2><p>{e.ok ? "Drink water, eat something and bring a photo ID." : `${e.reasons.join(" ")}${e.next_date ? ` That is ${fromNow(e.next_date)}.` : ""}`}</p></div>
        <Link className="button plain" to="/app/camps">Find a camp</Link>
      </section>
      <div className="columns">
        <section className="panel"><header><h2>Your red cells can help</h2></header><div className="chips on">{helps.map((g) => <span key={g} className="on"><Type of={g} /></span>)}</div><p className="soft">Patients of {helps.length === 8 ? "every group" : plural(helps.length, "group")} can receive them.</p></section>
        <section className="panel"><header><h2>Your contact details</h2></header>
          <form onSubmit={submit} noValidate className="compact"><div className="pair"><Input label="Phone" name="phone" type="tel" defaultValue={d.phone} error={problems.phone} /><Input label="City" name="city" defaultValue={d.city} error={problems.city} /></div><div className="pair"><Input label="Weight in kg" name="weight_kg" type="number" defaultValue={d.weight_kg ?? ""} error={problems.weight_kg} /><Button type="submit" busy={busy}>Save</Button></div></form>
        </section>
      </div>
      <section className="panel"><header><h2>Your donations</h2></header><Past history={history} /></section>
    </>
  );
}

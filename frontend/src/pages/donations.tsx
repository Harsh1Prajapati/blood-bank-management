import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Plus } from "lucide-react";

import { api } from "../lib/api";
import { day, plural } from "../lib/format";
import type { Camp, Donation, Donor, Page } from "../lib/types";
import { useApi, useSlow } from "../lib/use-api";
import { Button, Dialog, Empty, Heading, Input, Pager, Ready, Select, State, Tabs, Type, useForm, useToast } from "../parts/ui";

type List = Page<Donation> & { tests: string[]; counts: Record<string, number> };

export function Donations() {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "testing";
  const [testing, setTesting] = useState<Donation | null>(null);
  const [adding, setAdding] = useState(false);
  const { data, error, loading, reload } = useApi<List>(`/donations?status=${status}&page=${params.get("page") ?? 1}`);
  return (
    <>
      <Heading title="Testing" note="Blood enters the stock only after all five tests are clear.">
        <Button kind="main" onClick={() => setAdding(true)}><Plus size={16} />Record a donation</Button>
      </Heading>
      <Tabs label="Status" value={status} onChange={(s) => setParams(s === "testing" ? {} : { status: s })} options={[
        { value: "testing", label: "Waiting", count: data?.counts.testing ?? 0 }, { value: "passed", label: "Clear", count: data?.counts.passed ?? 0 }, { value: "failed", label: "Discarded", count: data?.counts.failed ?? 0 }]} />
      {!data ? <State loading={loading} error={error} onRetry={reload} /> : !data.items.length ? <Empty title={status === "testing" ? "Nothing is waiting for tests" : "Nothing here"} /> : (
        <div className="scroll panel flush"><table className={loading ? "stale" : ""}>
          <thead><tr><th>Donor</th><th>Group</th><th>Collected</th><th>Haemoglobin</th><th>Camp</th><th>{status === "testing" ? "" : "Tested"}</th></tr></thead>
          <tbody>{data.items.map((d) => (
            <tr key={d.id}><td><Link to={`/app/donors/${d.donor_id}`}>{d.donor}</Link></td><td><Type of={d.blood_group} /></td><td>{day(d.collected_on)}</td><td>{d.hemoglobin} g/dL</td><td>{d.camp ?? "Blood bank"}</td>
              <td>{status === "testing" ? <Button onClick={() => setTesting(d)}>Enter results</Button> : d.tested_on && day(d.tested_on)}</td></tr>
          ))}</tbody>
        </table></div>
      )}
      {data && <Pager {...data} onPage={(p) => setParams((old) => { old.set("page", String(p)); return old; })} />}
      {testing && data && <Results donation={testing} tests={data.tests} onClose={() => setTesting(null)} onDone={reload} />}
      {adding && <Collect onClose={() => setAdding(false)} onDone={reload} />}
    </>
  );
}

function Results({ donation, tests, onClose, onDone }: { donation: Donation; tests: string[]; onClose: () => void; onDone: () => Promise<void> }) {
  const [results, setResults] = useState<Record<string, "clear" | "reactive">>({});
  const toast = useToast();
  const reactive = tests.filter((t) => results[t] === "reactive");
  const complete = tests.every((t) => results[t]);
  const { submit, busy } = useForm(async (v) => {
    const { status, bags } = await api<{ status: string; bags: string[] }>("POST", `/donations/${donation.id}/results`, { reactive, separate: v.separate !== "no" });
    toast(status === "passed" ? `Clear. ${plural(bags.length, "bag")} added to stock` : "The blood was discarded and the donor needs a counsellor");
    onClose();
    await onDone();
  });
  return (
    <Dialog title={`Tests for ${donation.donor}`} onClose={onClose}>
      <form onSubmit={submit}>
        <fieldset className="tests"><legend className="hidden">Results</legend>
          {tests.map((t) => (
            <div key={t}><span>{t}</span><span className="switch">
              {(["clear", "reactive"] as const).map((r) => <label key={r}><input type="radio" name={t} checked={results[t] === r} onChange={() => setResults((old) => ({ ...old, [t]: r }))} /><span className={r}>{r === "clear" ? "Clear" : "Reactive"}</span></label>)}
            </span></div>
          ))}
        </fieldset>
        {!complete && <Button kind="quiet" onClick={() => setResults(Object.fromEntries(tests.map((t) => [t, results[t] ?? "clear"])))}>Mark the rest clear</Button>}
        {complete && !reactive.length && <Select label="Make from this donation" name="separate" options={[{ value: "yes", label: "Red cells, platelets and plasma" }, { value: "no", label: "Keep as whole blood" }]} />}
        {reactive.length > 0 && <p className="warning">The blood will be discarded and the donor cannot donate again until a counsellor has spoken to them.</p>}
        <Button type="submit" kind={reactive.length ? "danger" : "main"} busy={busy} disabled={!complete}>{reactive.length ? "Save and discard" : "Save and add to stock"}</Button>
      </form>
    </Dialog>
  );
}

export function Collect({ donor: chosen, onClose, onDone }: { donor?: Donor; onClose: () => void; onDone: () => Promise<void> }) {
  const [donor, setDonor] = useState<Donor | null>(chosen ?? null);
  const [text, setText] = useState("");
  const query = useSlow(text.trim());
  const { data } = useApi<Page<Donor>>(!donor && query.length > 1 ? `/donors?q=${encodeURIComponent(query)}` : null);
  const { data: camps } = useApi<{ upcoming: Camp[] }>("/camps");
  const toast = useToast();
  const { submit, busy, problems } = useForm(async (v) => {
    await api("POST", "/donations", { donor_id: donor?.id, hemoglobin: v.hemoglobin, camp_id: v.camp_id || null });
    toast("Donation recorded. It now waits for tests");
    onClose();
    await onDone();
  });
  return (
    <Dialog title="Record a donation" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        {donor ? (
          <div className="chosen"><Type of={donor.blood_group} /><span><strong>{donor.name}</strong><small>{donor.city}, {plural(donor.donations, "donation")}</small></span><Ready of={donor.eligibility} />{!chosen && <Button kind="quiet" onClick={() => setDonor(null)}>Change</Button>}</div>
        ) : (
          <>
            <Input label="Donor" placeholder="Name or phone" value={text} onChange={(e) => setText(e.target.value)} error={problems.donor_id} />
            {query.length > 1 && data && <ul className="found">{data.items.slice(0, 6).map((d) => <li key={d.id}><button type="button" onClick={() => setDonor(d)}><Type of={d.blood_group} /><span>{d.name}<small>{d.city}</small></span><Ready of={d.eligibility} /></button></li>)}{!data.items.length && <li className="soft">No donor found. Register them on the Donors page first.</li>}</ul>}
          </>
        )}
        {donor && !donor.eligibility.ok && <p className="warning">{donor.eligibility.reasons.join(" ")}</p>}
        <Input label="Haemoglobin in g/dL" name="hemoglobin" type="number" step="0.1" inputMode="decimal" hint="At least 12.5" error={problems.hemoglobin} />
        <Select label="Place" name="camp_id" empty="Blood bank" options={(camps?.upcoming ?? []).filter((c) => new Date(c.day) <= new Date()).map((c) => ({ value: c.id, label: c.name }))} />
        <Button type="submit" kind="main" busy={busy} disabled={!donor || !donor.eligibility.ok}>Record</Button>
      </form>
    </Dialog>
  );
}

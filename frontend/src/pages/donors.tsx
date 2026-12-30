import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Plus, Search } from "lucide-react";

import { api } from "../lib/api";
import { day } from "../lib/format";
import { GROUPS } from "../lib/types";
import type { Donor, Page } from "../lib/types";
import { useApi, useSlow } from "../lib/use-api";
import { Button, Dialog, Empty, Heading, Input, Pager, Ready, Select, State, Type, useForm, useToast } from "../parts/ui";
import { DonorFields } from "./login";

export function Donors() {
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const set = (name: string, value: string) => setParams((old) => {
    if (value) old.set(name, value);
    else old.delete(name);
    if (name !== "page") old.delete("page");
    return old;
  }, { replace: true });
  const { data, error, loading, reload } = useApi<Page<Donor>>(`/donors?${useSlow(params.toString())}`);
  return (
    <>
      <Heading title="Donors" note={data && `${data.total.toLocaleString("en-IN")} ${params.size ? "found" : "registered"}`}><Button kind="main" onClick={() => setAdding(true)}><Plus size={16} />Register a donor</Button></Heading>
      <div className="filters">
        <div className="search-box"><Search size={16} aria-hidden="true" /><input aria-label="Search donors" placeholder="Name, phone or city" value={params.get("q") ?? ""} onChange={(e) => set("q", e.target.value)} /></div>
        <Select label="Group" empty="All groups" options={GROUPS} value={params.get("blood_group") ?? ""} onChange={(e) => set("blood_group", e.target.value)} />
        <label className="check"><input type="checkbox" checked={params.has("ready")} onChange={(e) => set("ready", e.target.checked ? "1" : "")} /><span>Can donate today</span></label>
      </div>
      {!data ? <State loading={loading} error={error} onRetry={reload} /> : !data.items.length ? <Empty title="No donors match" /> : (
        <div className="scroll panel flush"><table className={loading ? "stale" : ""}>
          <thead><tr><th>Name</th><th>Group</th><th>City</th><th>Phone</th><th className="right">Donations</th><th>Last donation</th><th>Now</th></tr></thead>
          <tbody>{data.items.map((d) => <tr key={d.id}><td><Link className="row-link" to={`/app/donors/${d.id}`}>{d.name}</Link></td><td><Type of={d.blood_group} /></td><td>{d.city}</td><td className="code">{d.phone}</td><td className="right">{d.donations}</td><td>{d.last_donation ? day(d.last_donation) : "Never"}</td><td><Ready of={d.eligibility} /></td></tr>)}</tbody>
        </table></div>
      )}
      {data && <Pager {...data} onPage={(p) => set("page", String(p))} />}
      {adding && <DonorForm onClose={() => setAdding(false)} />}
    </>
  );
}

export function DonorForm({ donor, onClose, onDone }: { donor?: Donor; onClose: () => void; onDone?: () => Promise<void> }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { submit, busy, problems } = useForm(async (v) => {
    const saved = await api<Donor>(donor ? "PUT" : "POST", donor ? `/donors/${donor.id}` : "/donors", v);
    toast(donor ? "Saved" : `${saved.name} is registered`);
    onClose();
    if (onDone) await onDone();
    else await navigate(`/app/donors/${saved.id}`);
  });
  return (
    <Dialog title={donor ? "Change details" : "Register a donor"} onClose={onClose}>
      <form onSubmit={submit} noValidate><DonorFields problems={problems} donor={donor} /><Input label="Email (optional)" name="email" type="email" defaultValue={donor?.email ?? ""} error={problems.email} /><Button type="submit" kind="main" busy={busy}>{donor ? "Save" : "Register"}</Button></form>
    </Dialog>
  );
}

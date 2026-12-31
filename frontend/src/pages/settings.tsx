import { useState } from "react";
import { useSearchParams } from "react-router";
import { Plus, Search } from "lucide-react";

import { api } from "../lib/api";
import { time } from "../lib/format";
import { useSession } from "../lib/session";
import { GROUPS } from "../lib/types";
import type { Group, Hospital, LogEntry, Page, Role } from "../lib/types";
import { useApi, useSlow } from "../lib/use-api";
import { ROLES } from "../parts/shell";
import { Button, Dialog, Empty, Heading, Input, Pager, Select, State, Tag, useAction, useForm, useToast } from "../parts/ui";

export function HistoryPage() {
  const [params, setParams] = useSearchParams();
  const { data, error, loading, reload } = useApi<Page<LogEntry>>(`/audit?${useSlow(params.toString())}`);
  return (
    <>
      <Heading title="History" note="Every change, with the person who made it. Entries cannot be edited." />
      <div className="filters"><div className="search-box"><Search size={16} aria-hidden="true" /><input aria-label="Search the history" placeholder="Person or action" value={params.get("q") ?? ""} onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })} /></div></div>
      {!data ? <State loading={loading} error={error} onRetry={reload} /> : !data.items.length ? <Empty title="Nothing found" /> : (
        <div className="scroll panel flush"><table><thead><tr><th>Time</th><th>Person</th><th>What</th><th>About</th></tr></thead><tbody>{data.items.map((e) => <tr key={e.id}><td>{time(e.at)}</td><td>{e.who}</td><td>{e.what}</td><td className="soft">{e.kind}{e.ref_id ? ` ${e.ref_id}` : ""}</td></tr>)}</tbody></table></div>
      )}
      {data && <Pager {...data} onPage={(p) => setParams((old) => { old.set("page", String(p)); return old; })} />}
    </>
  );
}

interface Data { minimums: Record<Group, number>; users: Array<{ id: number; name: string; username: string; role: Role; active: number; hospital: string | null }>; hospitals: Hospital[]; notice: string | null; components: Array<{ name: string; days: number; volume: number; store: string }> }

export function SettingsPage() {
  const { user } = useSession();
  const { data, error, loading, reload } = useApi<Data>("/settings");
  const [adding, setAdding] = useState<"user" | "hospital" | null>(null);
  const toast = useToast();
  const { busy, run } = useAction();
  const minimums = useForm(async (v) => { await api("PUT", "/settings/minimums", v); toast("Minimum levels saved"); });
  const notice = useForm(async (v) => { await api("POST", "/notices", v); toast("The notice is on the public page"); });
  if (!data) return <><Heading title="Settings" /><State loading={loading} error={error} onRetry={reload} /></>;
  return (
    <>
      <Heading title="Settings" />
      <section className="panel"><header><h2>Minimum red cell stock</h2><p className="soft">Below this number a group is marked as low.</p></header>
        <form onSubmit={minimums.submit} noValidate className="compact"><div className="eight">{GROUPS.map((g) => <Input key={g} label={g.replace("-", "\u2212")} name={g} type="number" min={0} defaultValue={data.minimums[g]} error={minimums.problems[g]} />)}</div><Button type="submit" kind="main" busy={minimums.busy}>Save levels</Button></form>
      </section>
      <section className="panel"><header><h2>Public notice</h2></header>
        <form onSubmit={notice.submit} noValidate className="compact"><Input label="Shown on the first page" name="text" maxLength={240} defaultValue={data.notice ?? ""} error={notice.problems.text} /><Button type="submit" busy={notice.busy}>Save notice</Button></form>
      </section>
      <section className="panel"><header><h2>Accounts</h2><Button onClick={() => setAdding("user")}><Plus size={16} />New account</Button></header>
        <div className="scroll"><table><thead><tr><th>Name</th><th>User ID</th><th>Role</th><th>Status</th><th /></tr></thead><tbody>{data.users.map((u) => (
          <tr key={u.id}><td>{u.name}</td><td>{u.username}</td><td>{u.hospital ?? ROLES[u.role]}</td><td><Tag of={u.active ? "good" : "cancelled"}>{u.active ? "Active" : "Off"}</Tag></td>
            <td className="right">{u.id !== user?.id && <Button kind="quiet" busy={busy} onClick={() => void run(async () => { await api("POST", `/users/${u.id}/active`, { active: !u.active }); await reload(); }, u.active ? "Account switched off" : "Account switched on")}>{u.active ? "Switch off" : "Switch on"}</Button>}</td></tr>
        ))}</tbody></table></div>
      </section>
      <div className="columns">
        <section className="panel"><header><h2>Hospitals</h2><Button onClick={() => setAdding("hospital")}><Plus size={16} />Add</Button></header><ul className="items lines">{data.hospitals.map((h) => <li key={h.id}><strong>{h.name}</strong> <span className="soft">{h.city}</span></li>)}</ul></section>
        <section className="panel"><header><h2>Shelf life</h2></header><div className="scroll"><table><thead><tr><th>Component</th><th className="right">Days</th><th>Store</th></tr></thead><tbody>{data.components.map((c) => <tr key={c.name}><td>{c.name}</td><td className="right">{c.days}</td><td>{c.store}</td></tr>)}</tbody></table></div></section>
      </div>
      {adding && <Add kind={adding} hospitals={data.hospitals} onClose={() => setAdding(null)} onDone={reload} />}
    </>
  );
}

function Add({ kind, hospitals, onClose, onDone }: { kind: "user" | "hospital"; hospitals: Hospital[]; onClose: () => void; onDone: () => Promise<void> }) {
  const [role, setRole] = useState("staff");
  const toast = useToast();
  const { submit, busy, problems } = useForm(async (v) => {
    await api("POST", kind === "user" ? "/users" : "/hospitals", v);
    toast(`${v.name} was added`);
    onClose();
    await onDone();
  });
  return (
    <Dialog title={kind === "user" ? "New account" : "Add a hospital"} onClose={onClose}><form onSubmit={submit} noValidate>
      <Input label="Name" name="name" error={problems.name} />
      {kind === "hospital" ? <div className="pair"><Input label="City" name="city" error={problems.city} /><Input label="Phone" name="phone" type="tel" error={problems.phone} /></div> : (
        <>
          <Input label="User ID" name="username" autoComplete="off" autoCapitalize="none" hint="Letters or numbers, without spaces" error={problems.username} />
          <Select label="Role" name="role" value={role} onChange={(e) => setRole(e.target.value)} options={(["staff", "hospital", "admin"] as const).map((r) => ({ value: r, label: ROLES[r] }))} />
          {role === "hospital" && <Select label="Hospital" name="hospital_id" empty="Choose" options={hospitals.map((h) => ({ value: h.id, label: h.name }))} error={problems.hospital_id} />}
          <Input label="First password" name="password" type="password" autoComplete="new-password" hint="At least 8 characters" error={problems.password} />
        </>
      )}
      <Button type="submit" kind="main" busy={busy}>Add</Button>
    </form></Dialog>
  );
}

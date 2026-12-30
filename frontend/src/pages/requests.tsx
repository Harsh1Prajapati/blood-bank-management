import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Plus } from "lucide-react";

import { api } from "../lib/api";
import { fromNow, isoDay, requestCode, shortDay } from "../lib/format";
import { useSession } from "../lib/session";
import { COMPONENTS, GROUPS } from "../lib/types";
import type { BloodRequest, Hospital, Page, Stock } from "../lib/types";
import { useApi } from "../lib/use-api";
import { Rack } from "../parts/blood-bag";
import { Button, Dialog, Empty, Heading, Input, Pager, Select, State, Tabs, Tag, Type, useForm, useToast } from "../parts/ui";

type List = Page<BloodRequest> & { counts: Record<string, number>; stock?: Stock[] };

export function Requests() {
  const { user } = useSession();
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const status = params.get("status") ?? "open";
  const page = Number(params.get("page") ?? 1);
  const { data, error, loading, reload } = useApi<List>(`/requests?status=${status}&page=${page}`);
  const isHospital = user?.role === "hospital";
  const c = data?.counts ?? {};
  return (
    <>
      <Heading title="Requests" note={isHospital ? user.hospital : "The most urgent first"}>
        <Button kind="main" onClick={() => setAdding(true)}><Plus size={16} />{isHospital ? "Ask for blood" : "New request"}</Button>
      </Heading>
      {data?.stock && <section className="panel"><header><h2>Red cells in stock at the blood bank</h2></header><Rack stock={data.stock} /></section>}
      <Tabs label="Status" value={status} onChange={(s) => setParams(s === "open" ? {} : { status: s })} options={[
        { value: "open", label: "Open", count: (c.pending ?? 0) + (c.reserved ?? 0) }, { value: "issued", label: "Issued", count: c.issued ?? 0 }, { value: "cancelled", label: "Cancelled", count: c.cancelled ?? 0 }]} />
      {!data ? <State loading={loading} error={error} onRetry={reload} /> : !data.items.length ? <Empty title="No requests here" /> : (
        <div className="scroll panel flush"><table className={loading ? "stale" : ""}>
          <thead><tr><th>Request</th><th>Blood</th><th>Bags</th>{!isHospital && <th>Hospital</th>}<th>Patient</th><th>{status === "open" ? "Needed" : "Closed"}</th><th>Status</th></tr></thead>
          <tbody>{data.items.map((r) => (
            <tr key={r.id}>
              <td><Link className="row-link code" to={`/app/requests/${r.id}`}>{requestCode(r.id)}</Link></td>
              <td><Type of={r.blood_group} /> {r.component}</td>
              <td>{status === "open" ? `${r.bags} of ${r.units}` : r.units}</td>
              {!isHospital && <td>{r.hospital}</td>}
              <td className="code">{r.patient_ref}</td>
              <td>{status === "open" ? fromNow(r.needed_by) : shortDay(r.closed_at ?? r.created_at)}</td>
              <td><Tag of={r.status === "pending" ? r.urgency : r.status} /></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {data && <Pager {...data} onPage={(p) => setParams((old) => { old.set("page", String(p)); return old; })} />}
      {adding && <NewRequest onClose={() => setAdding(false)} />}
    </>
  );
}

function NewRequest({ onClose }: { onClose: () => void }) {
  const { user } = useSession();
  const isHospital = user?.role === "hospital";
  const { data: hospitals } = useApi<Hospital[]>(isHospital ? null : "/hospitals");
  const navigate = useNavigate();
  const toast = useToast();
  const { submit, busy, problems } = useForm(async (v) => {
    const { id } = await api<{ id: number }>("POST", "/requests", v);
    toast(`Request ${requestCode(id)} sent`);
    onClose();
    await navigate(`/app/requests/${id}`);
  });
  return (
    <Dialog title={isHospital ? "Ask for blood" : "New request"} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        {!isHospital && <Select label="Hospital" name="hospital_id" empty="Choose" options={(hospitals ?? []).map((h) => ({ value: h.id, label: `${h.name}, ${h.city}` }))} error={problems.hospital_id} />}
        <Input label="Patient number" name="patient_ref" placeholder="IP-20418" hint="Use the hospital number, not the name" error={problems.patient_ref} />
        <div className="pair"><Select label="Blood group" name="blood_group" empty="Choose" options={GROUPS} error={problems.blood_group} /><Select label="Component" name="component" options={COMPONENTS} error={problems.component} /></div>
        <div className="pair"><Input label="Bags" name="units" type="number" min={1} max={20} defaultValue={1} error={problems.units} /><Input label="Needed on" name="needed_by" type="date" min={isoDay()} max={isoDay(60)} defaultValue={isoDay()} error={problems.needed_by} /></div>
        <Select label="Urgency" name="urgency" options={["Routine", "Urgent", "Emergency"]} error={problems.urgency} />
        <Input label="Reason (optional)" name="reason" error={problems.reason} />
        <Button type="submit" kind="main" busy={busy}>Send the request</Button>
      </form>
    </Dialog>
  );
}

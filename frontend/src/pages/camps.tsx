import { useState } from "react";
import { CalendarCheck, Plus } from "lucide-react";

import { api } from "../lib/api";
import { day, fromNow, isoDay, plural } from "../lib/format";
import { useSession } from "../lib/session";
import type { Camp } from "../lib/types";
import { useApi } from "../lib/use-api";
import { Button, Dialog, Empty, Heading, Input, State, useAction, useForm, useToast } from "../parts/ui";

export function Camps() {
  const { user } = useSession();
  const { data, error, loading, reload } = useApi<{ upcoming: Camp[]; past: Camp[] }>("/camps");
  const [adding, setAdding] = useState(false);
  const { busy, run } = useAction();
  const isDonor = user?.role === "donor";
  return (
    <>
      <Heading title="Donation camps">{!isDonor && <Button kind="main" onClick={() => setAdding(true)}><Plus size={16} />Plan a camp</Button>}</Heading>
      {!data ? <State loading={loading} error={error} onRetry={reload} /> : (
        <>
          {data.upcoming.length ? <div className="camps">{data.upcoming.map((c) => {
            const n = c.signups ?? 0;
            return (
              <article key={c.id} className="panel">
                <p className="soft">{day(c.day)}, {fromNow(c.day)}</p><h2>{c.name}</h2><p>{c.venue}, {c.city}</p>
                <div className="meter" role="img" aria-label={`${n} of ${c.target} donors`}><i style={{ width: `${Math.min(100, (100 * n) / c.target)}%` }} /></div><p className="soft">{plural(n, "donor")} coming, target {c.target}</p>
                {isDonor && <Button kind={c.joined ? "plain" : "main"} busy={busy} onClick={() => void run(async () => { await api("POST", `/camps/${c.id}/join`); await reload(); }, c.joined ? "You are off the list" : "See you there")}>{c.joined ? <><CalendarCheck size={16} />You are coming. Undo</> : "I will come"}</Button>}
              </article>
            );
          })}</div> : <Empty title="No camp is planned" />}
          {data.past.length > 0 && <section className="panel"><header><h2>Past camps</h2></header><div className="scroll"><table><thead><tr><th>Camp</th><th>Place</th><th>Date</th><th className="right">Donations</th><th className="right">Target</th></tr></thead><tbody>{data.past.map((c) => <tr key={c.id}><td>{c.name}</td><td>{c.venue}, {c.city}</td><td>{day(c.day)}</td><td className="right">{c.collected}</td><td className="right">{c.target}</td></tr>)}</tbody></table></div></section>}
        </>
      )}
      {adding && <NewCamp onClose={() => setAdding(false)} onDone={reload} />}
    </>
  );
}

function NewCamp({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<void> }) {
  const toast = useToast();
  const { submit, busy, problems } = useForm(async (v) => {
    await api("POST", "/camps", v);
    toast("The camp is planned and shown on the public page");
    onClose();
    await onDone();
  });
  return (
    <Dialog title="Plan a camp" onClose={onClose}><form onSubmit={submit} noValidate>
      <Input label="Name" name="name" error={problems.name} /><div className="pair"><Input label="Place" name="venue" error={problems.venue} /><Input label="City" name="city" error={problems.city} /></div>
      <div className="pair"><Input label="Date" name="day" type="date" min={isoDay()} error={problems.day} /><Input label="Target in bags" name="target" type="number" defaultValue={40} error={problems.target} /></div><Button type="submit" kind="main" busy={busy}>Plan the camp</Button>
    </form></Dialog>
  );
}

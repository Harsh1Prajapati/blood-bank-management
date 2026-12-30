import { useSearchParams } from "react-router";
import { Download } from "lucide-react";

import { download } from "../lib/api";
import { month } from "../lib/format";
import { useApi } from "../lib/use-api";
import { Columns, Ranks } from "../parts/charts";
import { Button, Heading, State, Tabs, useAction } from "../parts/ui";

interface Data {
  months: Array<{ month: string; donations: number; issued: number; expired: number; discarded: number }>;
  components: Array<{ component: string; issued: number; expired: number; discarded: number }>;
  hospitals: Array<{ name: string; requests: number; units: number }>;
  donors: Array<{ name: string; n: number }>;
  middle_wait: number | null;
  repeat: number | null;
}

export function Reports() {
  const [params, setParams] = useSearchParams();
  const months = params.get("months") ?? "6";
  const { data, error, loading, reload } = useApi<Data>(`/reports?months=${months}`);
  const { busy, run } = useAction();
  const lost = data?.components.reduce((n, c) => n + c.expired + c.discarded, 0) ?? 0;
  const left = data?.components.reduce((n, c) => n + c.issued + c.expired + c.discarded, 0) ?? 0;
  return (
    <>
      <Heading title="Reports">{["stock", "requests", "donations"].map((k) => <Button key={k} busy={busy} onClick={() => void run(() => download(`/reports/${k}.csv`))}><Download size={16} />{k.charAt(0).toUpperCase() + k.slice(1)} (CSV)</Button>)}</Heading>
      <Tabs label="Period" value={months} onChange={(m) => setParams(m === "6" ? {} : { months: m }, { replace: true })} options={[{ value: "3", label: "3 months" }, { value: "6", label: "6 months" }, { value: "12", label: "12 months" }]} />
      {!data ? <State loading={loading} error={error} onRetry={reload} /> : (
        <>
          <section className="figures three" aria-label="Key figures">
            <div className="figure"><span>Bags lost to expiry or damage</span><strong>{left ? Math.round((100 * lost) / left) : 0}%</strong><small>{lost} of {left} bags that left the stock</small></div>
            <div className="figure"><span>Usual time from request to issue</span><strong>{data.middle_wait ?? 0} h</strong><small>Half of the requests were faster</small></div>
            <div className="figure"><span>Donors who came back</span><strong>{data.repeat ?? 0}%</strong><small>Donated two times or more</small></div>
          </section>
          <section className="panel"><header><h2>Donations, issued bags and expired bags by month</h2></header>
            <Columns title="Donations, issued bags and expired bags by month" label="month" format={month} rows={data.months} series={[{ key: "donations", name: "Donations", tone: "blue" }, { key: "issued", name: "Bags issued", tone: "red" }, { key: "expired", name: "Bags expired", tone: "gray" }]} />
          </section>
          <div className="columns">
            <section className="panel"><header><h2>Bags issued to each hospital</h2></header><Ranks unit="bags" rows={data.hospitals.map((h) => ({ name: h.name, value: h.units, note: `${h.requests} requests` }))} /></section>
            <section className="panel"><header><h2>Where bags go</h2></header>
              <div className="scroll"><table><thead><tr><th>Component</th><th className="right">Issued</th><th className="right">Expired</th><th className="right">Discarded</th><th className="right">Lost</th></tr></thead><tbody>{data.components.map((c) => {
                const all = c.issued + c.expired + c.discarded;
                return <tr key={c.component}><td>{c.component}</td><td className="right">{c.issued}</td><td className="right">{c.expired}</td><td className="right">{c.discarded}</td><td className="right">{Math.round((100 * (all - c.issued)) / all)}%</td></tr>;
              })}</tbody></table></div>
              <p className="soft">Platelets keep only 5 days, so most of the loss is there.</p>
            </section>
          </div>
          <section className="panel"><header><h2>Registered donors by group</h2></header><Ranks unit="donors" rows={data.donors.map((d) => ({ name: d.name.replace("-", "\u2212"), value: d.n }))} /></section>
        </>
      )}
    </>
  );
}

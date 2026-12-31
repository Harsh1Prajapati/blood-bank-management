import type { ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";

import { api } from "../lib/api";
import { isoDay } from "../lib/format";
import { homeOf, useSession } from "../lib/session";
import { GROUPS } from "../lib/types";
import type { Role, User } from "../lib/types";
import { Logo, ROLES } from "../parts/shell";
import { Button, Heading, Input, Select, useAction, useForm } from "../parts/ui";

function Card({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return <main className="entry"><Link to="/" aria-label="LifeLink home"><Logo /></Link><div className="card"><Heading title={title} note={note} />{children}</div></main>;
}

/** The sample accounts of the demo. Each password is the user ID followed by 123. */
const SAMPLES = ["admin", "lab", "hospital", "donor"];

export function Login() {
  const { user, demo, setUser, enterDemo } = useSession();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const { busy: entering, run } = useAction();
  const { submit, busy, problems } = useForm(async (v) => {
    const { user } = await api<{ user: User }>("POST", "/auth/login", v);
    setUser(user);
    await navigate(from ?? homeOf(user.role), { replace: true });
  });
  if (user) return <Navigate to={from ?? homeOf(user.role)} replace />;
  return (
    <Card title="Log in" note={<>New donor? <Link to="/signup">Register here</Link></>}>
      {demo && (
        <div className="quick">
          <p>This is the demo. Open it as:</p>
          <div>{(Object.keys(ROLES) as Role[]).map((r) => <Button key={r} disabled={entering} onClick={() => void run(async () => { await navigate(homeOf((await enterDemo(r)).role)); })}>{ROLES[r]}</Button>)}</div>
          <p>Or log in below with a user ID and password:</p>
          <ul>{SAMPLES.map((id) => <li key={id}><code>{id}</code> / <code>{id}123</code></li>)}</ul>
        </div>
      )}
      <form onSubmit={submit} noValidate>
        <Input label="User ID" name="username" autoComplete="username" autoCapitalize="none" error={problems.username} />
        <Input label="Password" name="password" type="password" autoComplete="current-password" error={problems.password} />
        <Button type="submit" kind="main" busy={busy}>Log in</Button>
      </form>
    </Card>
  );
}

export function DonorFields({ problems, donor }: { problems: Record<string, string>; donor?: { name: string; gender: string; birth_date: string; blood_group: string; phone: string; city: string; weight_kg: number | null } }) {
  return (
    <>
      <Input label="Full name" name="name" autoComplete="name" defaultValue={donor?.name} error={problems.name} />
      <div className="pair">
        <Select label="Gender" name="gender" empty="Choose" options={["Female", "Male", "Other"]} defaultValue={donor?.gender} error={problems.gender} />
        <Input label="Date of birth" name="birth_date" type="date" max={isoDay()} defaultValue={donor?.birth_date} error={problems.birth_date} />
      </div>
      <div className="pair">
        <Select label="Blood group" name="blood_group" empty="Choose" options={GROUPS} defaultValue={donor?.blood_group} error={problems.blood_group} />
        <Input label="Weight in kg" name="weight_kg" type="number" inputMode="decimal" defaultValue={donor?.weight_kg ?? ""} error={problems.weight_kg} />
      </div>
      <div className="pair">
        <Input label="Phone" name="phone" type="tel" autoComplete="tel" defaultValue={donor?.phone} error={problems.phone} />
        <Input label="City" name="city" autoComplete="address-level2" defaultValue={donor?.city} error={problems.city} />
      </div>
    </>
  );
}

export function Signup() {
  const { setUser } = useSession();
  const navigate = useNavigate();
  const { submit, busy, problems } = useForm(async (v) => {
    const { user } = await api<{ user: User }>("POST", "/auth/signup", v);
    setUser(user);
    await navigate("/app/me", { replace: true });
  });
  return (
    <Card title="Register as a donor" note={<>Already registered? <Link to="/login">Log in</Link></>}>
      <form onSubmit={submit} noValidate>
        <DonorFields problems={problems} />
        <Input label="User ID" name="username" autoComplete="username" autoCapitalize="none" hint="Letters or numbers, without spaces" error={problems.username} />
        <Input label="Password" name="password" type="password" autoComplete="new-password" hint="At least 8 characters" error={problems.password} />
        <Button type="submit" kind="main" busy={busy}>Register</Button>
      </form>
    </Card>
  );
}

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import type { ButtonHTMLAttributes, FormEvent, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

import { ApiError } from "../lib/api";
import type { Eligibility } from "../lib/types";
import { day } from "../lib/format";

/* Messages */

const ToastContext = createContext<(text: string, kind?: "ok" | "error") => void>(() => undefined);
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Array<{ id: number; text: string; kind: "ok" | "error" }>>([]);
  const show = useCallback((text: string, kind: "ok" | "error" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 7000 : 4000);
  }, []);
  return (
    <ToastContext value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => <p key={t.id} className={`toast ${t.kind}`}>{t.text}</p>)}
      </div>
    </ToastContext>
  );
}

/* Buttons and fields */

export function Button({ kind = "plain", busy, children, className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "main" | "plain" | "quiet" | "danger"; busy?: boolean }) {
  return <button type="button" {...rest} className={`button ${kind} ${className}`} disabled={rest.disabled || busy} aria-busy={busy}>{children}</button>;
}

interface FieldProps { label: string; error?: string; hint?: string }

export function Input({ label, error, hint, ...rest }: InputHTMLAttributes<HTMLInputElement> & FieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} {...rest} aria-invalid={Boolean(error)} aria-describedby={error || hint ? `${id}-note` : undefined} />
      {(error || hint) && <small id={`${id}-note`} className={error ? "problem" : ""}>{error ?? hint}</small>}
    </div>
  );
}

export function Select({ label, error, options, empty, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & FieldProps & { options: ReadonlyArray<string | { value: string | number; label: string }>; empty?: string }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} {...rest} aria-invalid={Boolean(error)}>
        {empty !== undefined && <option value="">{empty}</option>}
        {options.map((o) => (typeof o === "string" ? <option key={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
      </select>
      {error && <small className="problem">{error}</small>}
    </div>
  );
}

/** Reads a form, sends it, and shows each problem next to its field. */
export function useForm(send: (values: Record<string, string>) => Promise<unknown>) {
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setFields({});
    try {
      await send(Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v)])));
    } catch (error) {
      const known = error instanceof ApiError;
      if (known) setFields(error.fields);
      if (!known || !Object.keys(error.fields).length) toast(known ? error.message : "Something went wrong. Please try again.", "error");
      requestAnimationFrame(() => form.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
    } finally {
      setBusy(false);
    }
  };
  return { submit, busy, problems: fields };
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const run = useCallback(async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await work();
      if (done) toast(done);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Something went wrong.", "error");
    } finally {
      setBusy(false);
    }
  }, [toast]);
  return { busy, run };
}

/* Windows */

export function Dialog({ title, onClose, children, side }: { title: string; onClose: () => void; children: ReactNode; side?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog ref={ref} className={side ? "side" : ""} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()} aria-label={title}>
      <div className="dialog-body">
        <header>
          <h2>{title}</h2>
          <button type="button" className="icon-button" onClick={() => ref.current?.close()} aria-label="Close"><X size={18} /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/* Lists */

export function Heading({ title, note, children }: { title: string; note?: ReactNode; children?: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · LifeLink`;
  }, [title]);
  return (
    <div className="heading">
      <div><h1>{title}</h1>{note && <p>{note}</p>}</div>
      {children && <div className="actions">{children}</div>}
    </div>
  );
}

export function State({ loading, error, onRetry }: { loading: boolean; error: string | null; onRetry: () => void }) {
  if (error) return <div className="state"><p>{error}</p><Button onClick={onRetry}>Try again</Button></div>;
  return loading ? <div className="state" aria-busy="true"><span className="loader" /><span className="hidden">Loading</span></div> : null;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="state"><strong>{title}</strong>{children && <p>{children}</p>}</div>;
}

export function Pager({ page, pages, total, onPage }: { page: number; pages: number; total: number; onPage: (page: number) => void }) {
  if (pages < 2) return null;
  return (
    <nav className="pager" aria-label="Pages">
      <span>{total.toLocaleString("en-IN")} in all</span>
      <Button kind="quiet" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft size={16} /></Button>
      <span>{page} of {pages}</span>
      <Button kind="quiet" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight size={16} /></Button>
    </nav>
  );
}

export function Tabs<T extends string>({ value, options, onChange, label }: { value: T; options: ReadonlyArray<{ value: T; label: string; count?: number }>; onChange: (value: T) => void; label: string }) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}{o.count !== undefined && <span>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/* Small marks */

const TONES: Record<string, string> = {
  available: "good", passed: "good", issued: "good", good: "good", reserved: "info", testing: "info", pending: "warn", low: "warn", Urgent: "warn",
  expired: "off", cancelled: "off", Routine: "off", discarded: "off", empty: "bad", failed: "bad", Emergency: "bad",
};
export const Tag = ({ of: name, children }: { of: string; children?: ReactNode }) => <span className={`tag ${TONES[name] ?? "off"}`}>{children ?? name.charAt(0).toUpperCase() + name.slice(1)}</span>;
export const Type = ({ of: group }: { of: string }) => <span className="type">{group.replace("-", "\u2212")}</span>;

export function Ready({ of: e }: { of: Eligibility }) {
  if (e.ok) return <Tag of="good">Can donate</Tag>;
  return <span className="ready" title={e.reasons.join(" ")}>{e.next_date ? <Tag of="info">From {day(e.next_date)}</Tag> : <Tag of="off">Cannot donate</Tag>}</span>;
}

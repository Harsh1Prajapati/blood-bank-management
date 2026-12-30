const DAY = 86_400_000;

const toDate = (text: string) => new Date(text.length === 10 ? `${text}T00:00:00` : text);

export const day = (text: string) => toDate(text).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const shortDay = (text: string) => toDate(text).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
export const time = (text: string) => toDate(text).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const month = (text: string) => toDate(`${text}-01`).toLocaleDateString("en-GB", { month: "short" });

export const isoDay = (offset = 0) => {
  const d = new Date(Date.now() + offset * DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const daysUntil = (text: string) => Math.round((toDate(text).getTime() - toDate(isoDay()).getTime()) / DAY);

/** "today", "tomorrow", "in 4 days", "3 days ago" */
export function fromNow(text: string): string {
  const n = daysUntil(text.slice(0, 10));
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;
export const requestCode = (id: number) => `R-${String(id).padStart(4, "0")}`;
export const age = (birth: string) => Math.floor((Date.now() - toDate(birth).getTime()) / (365.25 * DAY));
export const change = (now: number, before: number) => (before ? Math.round((100 * (now - before)) / before) : null);

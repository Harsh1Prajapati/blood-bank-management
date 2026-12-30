/**
 * Talks to the server.
 *
 * In the public demo the browser keeps the visitor's private copy of the data. The server
 * returns a new copy after every change, and asks for it when a fresh server takes over.
 * On a normal installation the server ignores these headers and keeps the data itself.
 */

const NAME = "lifelink-workspace";
const VERSION = "lifelink-version";
const DATA = "lifelink-data";

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly fields: Record<string, string> = {}) {
    super(message);
  }
}

function workspace(): string {
  let name = localStorage.getItem(NAME);
  if (!name) {
    name = crypto.randomUUID();
    localStorage.setItem(NAME, name);
  }
  return name;
}

/** Start again with new sample data. */
export function resetDemo() {
  for (const key of [NAME, VERSION, DATA]) localStorage.removeItem(key);
}

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  try {
    return await fetch(path, {
      method,
      headers: {
        "X-Workspace": workspace(),
        "X-Version": localStorage.getItem(VERSION) ?? "0",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Could not reach the server. Check your internet connection and try again.", 0);
  }
}

let restoring: Promise<void> | null = null;

async function restore(): Promise<void> {
  restoring ??= (async () => {
    const data = localStorage.getItem(DATA);
    const reply = data ? await send("POST", "/api/demo/restore", { data }) : null;
    if (!reply?.ok) resetDemo();
  })().finally(() => (restoring = null));
  return restoring;
}

async function call(method: string, path: string, body?: unknown): Promise<Response> {
  let reply = await send(method, path, body);
  if (reply.status === 409) {
    const problem = (await reply.clone().json().catch(() => ({}))) as { code?: string };
    if (problem.code === "restore") {
      await restore();
      reply = await send(method, path, body);
    }
  }
  if (reply.ok) return reply;
  const problem = (await reply.json().catch(() => ({}))) as { error?: string; fields?: Record<string, string> | null };
  throw new ApiError(problem.error ?? "Something went wrong. Please try again.", reply.status, problem.fields ?? {});
}

export async function api<T>(method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<T> {
  const reply = await call(method, `/api${path}`, method === "GET" ? undefined : (body ?? {}));
  const result = (await reply.json()) as T & { _copy?: { version: number; data: string } };
  if (result && typeof result === "object" && "_copy" in result && result._copy) {
    try {
      localStorage.setItem(DATA, result._copy.data);
      localStorage.setItem(VERSION, String(result._copy.version));
    } catch {
      // Private windows can refuse storage. The demo then lasts as long as this server.
    }
  }
  return result;
}

export async function download(path: string) {
  const reply = await call("GET", `/api${path}`);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await reply.blob());
  link.download = /filename=([\w.-]+)/.exec(reply.headers.get("Content-Disposition") ?? "")?.[1] ?? "lifelink.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

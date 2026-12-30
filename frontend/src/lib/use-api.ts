import { useCallback, useEffect, useRef, useState } from "react";

import { api, ApiError } from "./api";

/** Loads a page of data and keeps the old one on screen while the next one loads. */
export function useApi<T>(path: string | null) {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!path) return;
    const turn = ++latest.current;
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await api<T>("GET", path);
      if (turn === latest.current) setState({ data, error: null, loading: false });
    } catch (error) {
      if (turn === latest.current) setState((s) => ({ ...s, error: error instanceof ApiError ? error.message : "Could not load this page.", loading: false }));
    }
  }, [path]);

  useEffect(() => {
    void load();
  }, [load]);

  return { ...state, reload: load };
}

export function useSlow<T>(value: T, wait = 250): T {
  const [slow, setSlow] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(value), wait);
    return () => clearTimeout(timer);
  }, [value, wait]);
  return slow;
}

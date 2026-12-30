import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { ClipboardList, Droplet, Search, User } from "lucide-react";

import { useApi, useSlow } from "../lib/use-api";
import { Dialog } from "./ui";

interface Found { kind: "donor" | "bag" | "request"; id: number; title: string; note: string }
const PLACE = { donor: "/app/donors/", bag: "/app/stock/", request: "/app/requests/" };
const ICON = { donor: User, bag: Droplet, request: ClipboardList };

/** Find a donor, a bag or a request from anywhere. */
export function Palette({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const query = useSlow(text.trim(), 150);
  const { data } = useApi<{ items: Found[] }>(query.length > 1 ? `/search?q=${encodeURIComponent(query)}` : null);
  const items = query.length > 1 ? (data?.items ?? []) : [];
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const open = (item?: Found) => {
    if (!item) return;
    onClose();
    void navigate(PLACE[item.kind] + item.id);
  };
  return (
    <Dialog title="Search" onClose={onClose}>
      <div className="search-box big">
        <Search size={18} aria-hidden="true" />
        <input ref={input} value={text} aria-label="Search" placeholder="Donor name, bag number or hospital"
          onChange={(e) => { setText(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setAt((i) => Math.min(items.length - 1, i + 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setAt((i) => Math.max(0, i - 1)); }
            if (e.key === "Enter") open(items[at]);
          }} />
      </div>
      <ul className="found">
        {items.map((item, i) => {
          const Icon = ICON[item.kind];
          return <li key={item.kind + item.id}><button type="button" className={i === at ? "on" : ""} onPointerEnter={() => setAt(i)} onClick={() => open(item)}><Icon size={16} aria-hidden="true" /><span>{item.title}<small>{item.note}</small></span></button></li>;
        })}
      </ul>
      {query.length > 1 && data && !items.length && <p className="soft">Nothing found for “{query}”.</p>}
    </Dialog>
  );
}

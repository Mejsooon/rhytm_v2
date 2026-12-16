import { itemType, type MenuItem } from "./menu";

// Rysunki z makiety (CMEditor, SV): siatka 24, kreska 2
const RYSUNKI: Record<string, React.ReactNode> = {
  table: <><rect width="18" height="16" x="3" y="4" rx="2" /><path d="M3 10h18M3 15h18M9 10v10" /></>,
  board: <><rect width="18" height="16" x="3" y="4" rx="2" /><path d="M9 4v16M15 4v16" /></>,
  cards: <><rect width="7" height="7" x="4" y="4" rx="1" /><rect width="7" height="7" x="13" y="4" rx="1" /><rect width="7" height="7" x="4" y="13" rx="1" /><rect width="7" height="7" x="13" y="13" rx="1" /></>,
  list: <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />,
  calendar: <><rect width="18" height="17" x="3" y="4" rx="2" /><path d="M3 10h18M8 2v4M16 2v4" /></>,
  bulletListItem: <><path d="M9 6h12M9 12h12M9 18h12" /><circle cx="4" cy="6" r="1" /><circle cx="4" cy="12" r="1" /><circle cx="4" cy="18" r="1" /></>,
  checkListItem: <path d="m3 7 2 2 4-4M3 17l2 2 4-4M13 7h8M13 17h8" />,
  toggleListItem: <path d="m4 7 4 3-4 3zM12 8h9M12 13h9M4 19h17" />,
  callout: <><rect width="18" height="16" x="3" y="4" rx="2" /><path d="M12 8v4M12 16h.01" /></>,
  quote: <path d="M4 5v14M9 7h12M9 12h12M9 17h8" />,
  codeBlock: <path d="m8 7-5 5 5 5M16 7l5 5-5 5" />,
  page: <><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8l6 6v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /></>,
  divider: <path d="M3 12h18" />,
  image: <><rect width="18" height="18" x="3" y="3" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" /></>,
  bookmark: <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />,
};

export function Drawing({ name, size = 17, stroke = 2 }: { name: string; size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {RYSUNKI[name]}
    </svg>
  );
}

// Znak pozycji menu: litera tam, gdzie mówi więcej (H1, 1.), inaczej rysunek
export function ItemIcon({ item }: { item: MenuItem }) {
  if (item.sign) return <i>{item.sign}</i>;
  return (
    <i>
      <Drawing name={item.id === "database" ? "table" : item.id.startsWith("database:") ? item.id.slice(9) : itemType(item.id).type} />
    </i>
  );
}

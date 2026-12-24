// Apart from fields.ts, because the phone app runs that file and has no icons of the web
import {
  Calendar,
  CaseSensitive,
  CircleDot,
  Contrast,
  Hash,
  KeyRound,
  Link,
  SquareCheck,
  Star,
  type LucideIcon,
} from "lucide-react";

import type { FieldType } from "./fields";

// Icon is the lucide icon of the web designs; icon is the old sign kept for the phone
export const FIELD_TYPE_META: Record<
  FieldType,
  { icon: string; Icon: LucideIcon; label: string }
> = {
  text: { icon: "Aa", Icon: CaseSensitive, label: "Tekst" },
  number: { icon: "#", Icon: Hash, label: "Liczba" },
  checkbox: { icon: "✓", Icon: SquareCheck, label: "Checkbox" },
  url: { icon: "↗", Icon: Link, label: "URL" },
  select: { icon: "◉", Icon: CircleDot, label: "Select" },
  status: { icon: "◐", Icon: Contrast, label: "Status" },
  date: { icon: "▦", Icon: Calendar, label: "Data" },
  rating: { icon: "★", Icon: Star, label: "Ocena" },
  secret: { icon: "🔑", Icon: KeyRound, label: "Sekret" },
  recurring: { icon: "↻zł", Icon: Hash, label: "Kwota cykliczna" },
  renewal: { icon: "↻", Icon: Calendar, label: "Data odnowienia" },
};

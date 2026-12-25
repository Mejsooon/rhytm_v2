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

import { FIELD_TYPE_LABELS, type FieldType } from "./fields";

// Icon is the lucide icon of the web designs; icon is the old sign kept for the phone
export const FIELD_TYPE_META: Record<
  FieldType,
  { icon: string; Icon: LucideIcon; label: string }
> = {
  text: { icon: "Aa", Icon: CaseSensitive, label: FIELD_TYPE_LABELS.text },
  number: { icon: "#", Icon: Hash, label: FIELD_TYPE_LABELS.number },
  checkbox: { icon: "✓", Icon: SquareCheck, label: FIELD_TYPE_LABELS.checkbox },
  url: { icon: "↗", Icon: Link, label: FIELD_TYPE_LABELS.url },
  select: { icon: "◉", Icon: CircleDot, label: FIELD_TYPE_LABELS.select },
  status: { icon: "◐", Icon: Contrast, label: FIELD_TYPE_LABELS.status },
  date: { icon: "▦", Icon: Calendar, label: FIELD_TYPE_LABELS.date },
  rating: { icon: "★", Icon: Star, label: FIELD_TYPE_LABELS.rating },
  secret: { icon: "🔑", Icon: KeyRound, label: FIELD_TYPE_LABELS.secret },
  recurring: { icon: "↻zł", Icon: Hash, label: FIELD_TYPE_LABELS.recurring },
  renewal: { icon: "↻", Icon: Calendar, label: FIELD_TYPE_LABELS.renewal },
};

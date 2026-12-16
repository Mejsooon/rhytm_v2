import type { ReactNode } from "react";
import { FileText } from "lucide-react";
import { DynamicIcon, type IconName } from "lucide-react/dynamic";

import { ICON_COLORS, parseIcon } from "./icons";
import { OwnIcon } from "./own-icon";
import { IKONY_POLECANE } from "./page-icons";

// Ikona strony, wiersza albo wyróżnienia z zapisu icons.ts: Lucide w swoim kolorze, emoji z czcionki systemu albo własny plik.
// Polecane ikony są importowane statycznie (od razu, bez migania), pozostałe Lucide ładują się dynamicznie.
// Brak ikony i nieznany zapis → szary dokument albo `empty` (inny element, null = nic).
// `color` zastępuje kolor z zapisu, `pageColor` to kolor strony sprzed 16.12 dla ikon zapisanych bez koloru.
export function PageIcon({
  icon,
  size = 16,
  color,
  pageColor,
  empty,
}: {
  icon: string | null | undefined;
  size?: number;
  color?: string;
  pageColor?: string;
  empty?: ReactNode;
}) {
  const ikona = parseIcon(icon, pageColor);
  if (!ikona && empty !== undefined) return empty;

  const dokument = <FileText size={size} strokeWidth={2} color={color ?? "#8a8a86"} className="block" />;
  let rysunek: ReactNode = dokument;
  if (ikona?.kind === "lucide") {
    const kolor = color ?? ICON_COLORS[ikona.color].color;
    // hasOwn: nazwy z prototypu Object (np. „constructor”) przechodzą regex, ale nie są ikonami
    const Polecana = Object.hasOwn(IKONY_POLECANE, ikona.name) ? IKONY_POLECANE[ikona.name] : null;
    rysunek = Polecana ? (
      <Polecana size={size} strokeWidth={2} color={kolor} className="block" />
    ) : (
      <DynamicIcon name={ikona.name as IconName} size={size} strokeWidth={2} color={kolor} className="block" fallback={() => dokument} />
    );
  } else if (ikona?.kind === "emoji") {
    rysunek = (
      <svg width={size} height={size} viewBox="0 0 24 24" className="block overflow-visible">
        <text x="12" y="12.5" fontSize="20" textAnchor="middle" dominantBaseline="central" fontFamily="Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, sans-serif">
          {ikona.char}
        </text>
      </svg>
    );
  } else if (ikona?.kind === "own") {
    rysunek = <OwnIcon path={ikona.path} size={size} />;
  }

  return (
    <span
      aria-hidden="true"
      data-page-icon={ikona?.kind === "lucide" ? ikona.name : (ikona?.kind ?? "file-text")}
      className="inline-flex flex-none items-center justify-center"
      style={{ width: size, height: size }}
    >
      {rysunek}
    </span>
  );
}

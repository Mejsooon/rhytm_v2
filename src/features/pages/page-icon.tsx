import type { ReactNode } from "react";
import { FileText } from "lucide-react";
import { DynamicIcon, type IconName } from "lucide-react/dynamic";

import { ICON_COLORS, parseIcon } from "./icons";
import { OwnIcon } from "./own-icon";
import { RECOMMENDED_ICONS } from "./page-icons";

// Recommended icons are imported statically (at once, no flicker), other Lucide ones load dynamically. No icon or an
// unknown format → a gray document, or `empty` (another element, null = nothing). `color` replaces the stored color,
// `pageColor` is the page color from before 16.12.2026 for icons stored without one.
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
  const parsed = parseIcon(icon, pageColor);
  if (!parsed && empty !== undefined) return empty;

  const documentIcon = <FileText size={size} strokeWidth={2} color={color ?? "#8a8a86"} className="block" />;
  let drawing: ReactNode = documentIcon;
  if (parsed?.kind === "lucide") {
    const iconColor = color ?? ICON_COLORS[parsed.color].color;
    // hasOwn: names from the Object prototype (such as "constructor") pass the regex but are not icons
    const Recommended = Object.hasOwn(RECOMMENDED_ICONS, parsed.name) ? RECOMMENDED_ICONS[parsed.name] : null;
    drawing = Recommended ? (
      <Recommended size={size} strokeWidth={2} color={iconColor} className="block" />
    ) : (
      <DynamicIcon name={parsed.name as IconName} size={size} strokeWidth={2} color={iconColor} className="block" fallback={() => documentIcon} />
    );
  } else if (parsed?.kind === "emoji") {
    drawing = (
      <svg width={size} height={size} viewBox="0 0 24 24" className="block overflow-visible">
        <text x="12" y="12.5" fontSize="20" textAnchor="middle" dominantBaseline="central" fontFamily="Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, sans-serif">
          {parsed.char}
        </text>
      </svg>
    );
  } else if (parsed?.kind === "own") {
    drawing = <OwnIcon path={parsed.path} size={size} />;
  }

  return (
    <span
      aria-hidden="true"
      data-page-icon={parsed?.kind === "lucide" ? parsed.name : (parsed?.kind ?? "file-text")}
      className="inline-flex flex-none items-center justify-center"
      style={{ width: size, height: size }}
    >
      {drawing}
    </span>
  );
}

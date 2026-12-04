import { cn } from "@/lib/utils";

// Siatka 3×3 kwadratów 11×11 (rx=3) z NWSidebar; kolory pełne, bez krycia
const KWADRATY: { x: number; y: number; fill: string }[] = [
  { x: 4, y: 4, fill: "#18181b" },
  { x: 18, y: 4, fill: "#3f7350" },
  { x: 32, y: 4, fill: "#c9dccd" },
  { x: 4, y: 18, fill: "#3f7350" },
  { x: 18, y: 18, fill: "#c9dccd" },
  { x: 32, y: 18, fill: "#fde68a" },
  { x: 4, y: 32, fill: "#c9dccd" },
  { x: 18, y: 32, fill: "#18181b" },
  { x: 32, y: 32, fill: "#3f7350" },
];

export function RhytmLogo({
  size = 24,
  withWordmark = false,
  className,
}: {
  size?: number;
  withWordmark?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        role="img"
        aria-label="rhytm"
        className="flex-none"
      >
        {KWADRATY.map((k) => (
          <rect key={`${k.x}-${k.y}`} x={k.x} y={k.y} width={11} height={11} rx={3} fill={k.fill} />
        ))}
      </svg>
      {withWordmark && (
        <svg
          width={44.7}
          height={12.7}
          viewBox="0 36 494 140"
          fill="#18181b"
          aria-hidden="true"
          className="block flex-none overflow-visible"
        >
          <path d="M0 176V121A45 45 0 0 1 45 76H56V102H45A19 19 0 0 0 26 121V176Z" />
          <path transform="translate(66 0)" d="M0 36H26V80.2A45 45 0 0 1 45 76A45 45 0 0 1 90 121V176H64V121A19 19 0 0 0 26 121V176H0Z" />
          <path transform="translate(170 0)" d="M0 76H26V131A19 19 0 0 0 64 131V76H90V171A45 45 0 0 1 45 216H24V190H45A19 19 0 0 0 64 171.8A45 45 0 0 1 45 176A45 45 0 0 1 0 131Z" />
          <path transform="translate(272 0)" d="M0 48H26V76H54V102H26V131A19 19 0 0 0 45 150H56V176H45A45 45 0 0 1 0 131Z" />
          <path transform="translate(340 0)" d="M0 176V76H26V80.2A45 45 0 0 1 45 76A45 45 0 0 1 64 80.2V76H90V80.2A45 45 0 0 1 109 76A45 45 0 0 1 154 121V176H128V121A19 19 0 0 0 90 121V176H64V121A19 19 0 0 0 26 121V176Z" />
        </svg>
      )}
    </div>
  );
}

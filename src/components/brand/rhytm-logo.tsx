import { cn } from "@/lib/utils";

import { SMALL_SUN, SUN, WORDMARK } from "./logo-paths";

// `size` is the height. The sun behind the hill has its own drawing below 24 px, because 24 squares would blur there.
export function RhytmLogo({
  size = 24,
  withWordmark = false,
  className,
}: {
  size?: number;
  withWordmark?: boolean;
  className?: string;
}) {
  const small = !withWordmark && size < 24;
  const squares = small ? 16 : 24;
  return (
    <svg
      width={withWordmark ? (size * 3684) / 988 : size}
      height={size}
      viewBox={withWordmark ? "0 -4 3684 988" : `0 0 ${squares} ${squares}`}
      role="img"
      aria-label="rhytm"
      className={cn("block flex-none", className)}
    >
      <g transform={withWordmark ? "scale(40.8333)" : undefined} shapeRendering="crispEdges">
        {(small ? SMALL_SUN : SUN).map(([color, d]) => (
          <path key={color} d={d} fill={color} />
        ))}
      </g>
      {withWordmark && <path d={WORDMARK} transform="translate(1170 769)" fill="#101411" />}
    </svg>
  );
}

import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";

import { MARK, SMALL_MARK, WORDMARK } from "./logo-paths";

// `size` is the height
export function Logo({ size = 24, withWordmark = false, className }: { size?: number; withWordmark?: boolean; className?: string }) {
  const width = withWordmark ? 1108 : 256;
  return (
    <svg width={(size * width) / 256} height={size} viewBox={`0 0 ${width} 256`} role="img" aria-label={APP_NAME} className={cn("block flex-none", className)}>
      {(!withWordmark && size < 24 ? SMALL_MARK : MARK).map(([color, d]) => (
        <path key={color} d={d} fill={color} fillRule="evenodd" />
      ))}
      {withWordmark && <path d={WORDMARK} fill="#101411" />}
    </svg>
  );
}

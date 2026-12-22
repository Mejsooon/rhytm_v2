import { cn } from "@/lib/utils";

// The pixel landscape above calm moments of Today; the image (640 × 36) is scaled by whole pixels
export function LandscapeStrip({ time, className }: { time: "dawn" | "day" | "night"; className?: string }) {
  return (
    <div
      aria-hidden="true"
      data-landscape={time}
      className={cn("h-[108px] bg-[length:auto_108px] bg-right-bottom bg-no-repeat [image-rendering:pixelated]", className)}
      style={{ backgroundImage: `url(/landscape/${time}.png)` }}
    />
  );
}

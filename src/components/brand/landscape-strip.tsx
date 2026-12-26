import { cn } from "@/lib/utils";

// The landscape above calm moments of Today; the images (2560 × 108) come from scripts/brand/render.mjs
export function LandscapeStrip({ time, className }: { time: "dawn" | "day" | "night"; className?: string }) {
  return (
    <div
      aria-hidden="true"
      data-landscape={time}
      className={cn("h-[108px] bg-[length:auto_108px] bg-right-bottom bg-no-repeat", className)}
      style={{ backgroundImage: `url(/landscape/${time}.svg)` }}
    />
  );
}

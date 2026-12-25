// The sheet follows the finger one to one down, and resists more and more up
export function dragOffset(raw: number, height: number): number {
  "worklet";
  if (raw >= 0) return raw;
  const up = -raw;
  return -((up * height * 0.55) / (height + 0.55 * up)) * 0.25;
}

// Where the sheet would land after the throw decides, not where the finger left it. Velocity in points per second.
export function shouldDismiss(offset: number, velocity: number, height: number): boolean {
  "worklet";
  return offset + (velocity / 1000) * 200 > height * 0.4;
}

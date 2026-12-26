import { figure } from "./line-art";

const HEAD = figure(1.2, 1.2, 1, { body: false });

// The head of the assistant
export function MascotHead({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28.4 26.4" aria-hidden="true" className={className}>
      {HEAD.map(({ d, fill = "none", stroke, width }) => (
        <path key={d} d={d} fill={fill} stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </svg>
  );
}

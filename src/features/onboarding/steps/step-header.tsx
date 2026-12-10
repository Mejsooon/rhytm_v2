import type { ReactNode } from "react";

// Nagłówek kroku: 28/34 (NWOnboardingFlow .ob-f h1); opis muted 14 px
export function StepHeader({ title, subtitle }: { title: string; subtitle: ReactNode }) {
  return (
    <div>
      <h1 className="m-0 font-semibold text-[28px] leading-[34px] tracking-[-0.025em]">
        {title}
      </h1>
      <p className="m-0 text-sm text-muted-foreground mt-2.5 leading-normal">{subtitle}</p>
    </div>
  );
}

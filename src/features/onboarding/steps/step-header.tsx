import type { ReactNode } from "react";

// Nagłówek kroku: telefon 24/32, web 28/34 (NWOnboardingFlow .ob-f h1); opis muted 14 px
export function StepHeader({ title, subtitle }: { title: string; subtitle: ReactNode }) {
  return (
    <div>
      <h1 className="m-0 text-2xl leading-8 font-semibold tracking-[-0.02em] min-[800px]:text-[28px] min-[800px]:leading-[34px] min-[800px]:tracking-[-0.025em]">
        {title}
      </h1>
      <p className="m-0 mt-1.5 text-sm text-muted-foreground min-[800px]:mt-2.5 min-[800px]:leading-normal">{subtitle}</p>
    </div>
  );
}

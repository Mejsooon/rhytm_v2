"use client";

// Części formularzy konta wg CMLoginBoard (.af-h, .fld, .al, .btn.l, .lnk).
import { ArrowLeft, Check, TriangleAlert } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { passwordStrength } from "@/lib/auth/password-rules";
import { cn } from "@/lib/utils";

export const INPUT =
  "block h-9 w-full rounded-md border border-black/10 bg-white px-3 text-sm text-foreground shadow-xs outline-none transition-[box-shadow,border-color] placeholder:text-muted-foreground focus:border-[#a1a1aa] focus:shadow-[0_0_0_3px_rgba(24,24,27,.06)] aria-[invalid=true]:border-[#d92d20] aria-[invalid=true]:shadow-[0_0_0_3px_rgba(217,45,32,.12)]";
// .btn.l.wide
export const BTN_L = "h-10 w-full rounded-md";
export const BTN_WHITE = cn(BTN_L, "border-black/10 bg-white hover:bg-[#f6f6f6] hover:text-foreground");
// .lnk
export const LINK =
  "cursor-pointer border-0 bg-transparent p-0 text-[13px] font-medium text-[#2f5239] underline underline-offset-[3px] hover:text-[#1f3a28] disabled:cursor-default disabled:text-muted-foreground disabled:no-underline";

// Nagłówek ekranu: „:: LOGOWANIE · meta”, tytuł i zdanie
export function Head({ name, meta, title, children }: { name: string; meta?: string; title: string; children: React.ReactNode }) {
  return (
    <div className="mb-1 flex flex-col gap-2">
      <span className="kk">
        :: <b>{name}</b>
        {meta && ` · ${meta}`}
      </span>
      <h1 className="m-0 font-[family-name:var(--font-dm-sans)] text-[34px] leading-[38px] font-medium tracking-[-.035em]">{title}</h1>
      <p className="m-0 text-sm leading-5 text-[#52525b] [&_b]:font-medium [&_b]:text-foreground">{children}</p>
    </div>
  );
}

export function FieldError({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <span id={id} role="alert" className="flex items-start gap-1.5 text-[12.5px] leading-[17px] text-[#b42318]">
      <TriangleAlert aria-hidden="true" className="mt-px size-3.5 flex-none" />
      {children}
    </span>
  );
}

export function Field({ label, error, ...props }: { label: string; error?: string } & React.ComponentProps<"input">) {
  const id = React.useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="kk">
        {label}
      </label>
      <input id={id} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-blad` : undefined} className={INPUT} {...props} />
      {error && <FieldError id={`${id}-blad`}>{error}</FieldError>}
    </div>
  );
}

const TONY = {
  bad: "border-[#fecdca] bg-[#fef3f2] text-[#7a271a] [&_b]:text-[#7a271a]",
  warn: "border-[#fedf89] bg-[#fffaeb] text-[#7a2e0e] [&_b]:text-[#7a2e0e]",
  plain: "border-black/[.07] bg-[#fafaf9] text-[#3f3f46] [&_b]:text-foreground",
} as const;

// Komunikat .al; błąd i ostrzeżenie czytnik ekranu ogłasza od razu
export function Alert({ tone = "plain", icon, title, children }: { tone?: keyof typeof TONY; icon?: React.ReactNode; title?: string; children?: React.ReactNode }) {
  return (
    <div
      role={tone === "plain" ? "status" : "alert"}
      className={cn("flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-[13px] leading-[18px] [&_svg]:mt-px [&_svg]:size-4 [&_svg]:flex-none", TONY[tone])}
    >
      {icon ?? (tone !== "plain" && <TriangleAlert aria-hidden="true" />)}
      <div className="flex min-w-0 flex-col gap-0.5">
        {title && <b className="font-semibold">{title}</b>}
        {children && <span>{children}</span>}
      </div>
    </div>
  );
}

// Główny przycisk z klawiszem Enter
export function Submit({ children, hint = true, ...props }: { hint?: boolean } & React.ComponentProps<typeof Button>) {
  return (
    <Button type="submit" className={BTN_L} {...props}>
      {children}
      {hint && (
        <span aria-hidden="true" className="inline-grid h-5 min-w-5 place-items-center rounded-[4px] border border-white/25 px-1 font-mono text-[11px] text-white/75">
          ↵
        </span>
      )}
    </Button>
  );
}

export const BackLabel = ({ children }: { children: React.ReactNode }) => (
  <>
    <ArrowLeft aria-hidden="true" className="size-3.5" />
    {children}
  </>
);
export const BACK = "inline-flex cursor-pointer items-center gap-1.5 self-center border-0 bg-transparent p-0 text-[13px] font-medium text-[#52525b] no-underline hover:text-foreground";

// Kwadrat z ikoną nad tytułem (.af-ic)
export function HeadIcon({ tone, children }: { tone: "ok" | "warn"; children: React.ReactNode }) {
  return (
    <span className={cn("grid size-10 place-items-center rounded-md [&_svg]:size-[18px]", tone === "ok" ? "bg-[#e3ede5] text-[#2f5239]" : "bg-[#fef0c7] text-[#93370d]")}>
      {children}
    </span>
  );
}

// Siła hasła: cztery kwadratowe segmenty (.pws)
const SILA = ["", "bg-[#b42318]", "bg-[#d08a2a]", "bg-[#86b394]", "bg-[#3f7350]"];
export function StrengthBar({ password, email }: { password: string; email: string }) {
  const sila = passwordStrength(password, email);
  return (
    <div role="img" aria-label={`Siła hasła: ${sila} z 4`} className="-mt-1.5 grid grid-cols-4 gap-1">
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className={cn("h-1 rounded-[1px]", i < sila ? SILA[sila] : "bg-[#ececea]")} />
      ))}
    </div>
  );
}

// Wymagania hasła (.req)
export function Requirements({ items }: { items: [string, boolean][] }) {
  return (
    <ul className="m-0 -mt-1 flex list-none flex-col gap-1 p-0">
      {items.map(([tekst, ok]) => (
        <li key={tekst} className={cn("flex items-center gap-2 text-[12.5px] leading-[18px]", ok ? "text-[#2f5239]" : "text-muted-foreground")}>
          <span aria-hidden="true" className={cn("grid size-3.5 place-items-center rounded-[3px] border", ok ? "border-[#3f7350] bg-[#3f7350] text-white" : "border-black/10 text-transparent")}>
            <Check className="size-2.5" strokeWidth={3} />
          </span>
          {tekst}
          <span className="sr-only">{ok ? ": spełnione" : ": niespełnione"}</span>
        </li>
      ))}
    </ul>
  );
}

// Postęp resetu hasła (.stp4)
export function ResetProgress({ step }: { step: 1 | 2 | 3 }) {
  return (
    <ol aria-label="Postęp resetu" className="m-0 grid list-none grid-cols-3 gap-1 p-0">
      {["e-mail", "link", "nowe hasło"].map((t, i) => {
        const n = i + 1;
        return (
          <li key={t} aria-current={n === step ? "step" : undefined} className={cn("kk flex flex-col gap-1.5", n === step && "text-foreground", n < step && "text-[#2f5239]")}>
            <span className={cn("h-1 rounded-[1px]", n === step ? "bg-foreground" : n < step ? "bg-[#3f7350]" : "bg-[#ececea]")} />
            0{n} · {t}
          </li>
        );
      })}
    </ol>
  );
}

export const Separator = ({ children }: { children: React.ReactNode }) => (
  <div className="kk flex items-center gap-3 before:h-px before:flex-1 before:bg-black/[.07] after:h-px after:flex-1 after:bg-black/[.07]">{children}</div>
);

// Odliczanie w sekundach; liczy z zegara, więc uśpiona karta nie opóźnia końca
export function useCountdown(initial: number) {
  const [stan, setStan] = React.useState({ left: initial, run: 0 });
  const koniec = React.useRef({ run: -1, at: 0 });
  React.useEffect(() => {
    if (stan.left <= 0) return;
    if (koniec.current.run !== stan.run) koniec.current = { run: stan.run, at: Date.now() + stan.left * 1000 };
    const t = setTimeout(
      () => setStan((s) => ({ ...s, left: Math.max(0, Math.min(s.left - 1, Math.round((koniec.current.at - Date.now()) / 1000))) })),
      1000,
    );
    return () => clearTimeout(t);
  }, [stan]);
  const start = React.useCallback((s: number) => setStan((p) => ({ left: s, run: p.run + 1 })), []);
  return [stan.left, start] as const;
}

export const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

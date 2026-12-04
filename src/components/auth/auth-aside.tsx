import {
  Activity,
  Check,
  Clock,
  Laptop,
  Lock,
  Smartphone,
  Trash2,
} from "lucide-react";
import type { ReactNode } from "react";

import { RhytmLogo } from "@/components/brand/rhytm-logo";
import { StatusBadge } from "@/components/controls";
import { rowsForm } from "@/features/pages/rows-label";
import { cn } from "@/lib/utils";

// Panel podglądu obok formularza kont (NWLogin / NWRegister, `.lx-r`): tylko web, ukrywany poniżej 1100 px.
export function AuthAside({
  pill,
  title,
  text,
  label,
  variant = "brand",
  stage = false,
  children,
}: {
  pill: string;
  title: string;
  text: string;
  label: string;
  // neutral: szare tło i czerwona plakietka (usunięcie konta, NWAccountDeletion)
  variant?: "brand" | "neutral";
  // stage: ilustracja wyśrodkowana w pionie z prawym marginesem 48 px (reset hasła, `.fg-stage`)
  stage?: boolean;
  children?: ReactNode;
}) {
  return (
    <aside
      aria-label={label}
      className={cn(
        "relative m-3 flex flex-col overflow-hidden rounded-[20px] pt-12 pl-12 max-[1100px]:hidden",
        variant === "neutral" ? "bg-subtle" : "bg-brand-soft",
      )}
    >
      {/* Warstwa kropek, wygaszana ku dołowi */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 bg-[length:20px_20px] [mask-image:linear-gradient(180deg,#000,transparent_70%)]",
          variant === "neutral"
            ? "bg-[radial-gradient(rgba(0,0,0,.12)_1px,transparent_1px)]"
            : "bg-[radial-gradient(rgba(63,115,80,.18)_1px,transparent_1px)]",
        )}
      />
      <div className="relative max-w-[440px]">
        {/* .pill.lime z makiety */}
        <StatusBadge
          tone="gray"
          size="lg"
          className={cn(
            "before:size-1.5 before:flex-none before:rounded-full before:bg-current",
            variant === "neutral"
              ? "bg-[#fee2e2] text-[#991b1b]"
              : "bg-[#fde68a] text-[#713f12]",
          )}
        >
          {pill}
        </StatusBadge>
        <h2 className="mt-3.5 mb-0 text-[32px] leading-[38px] font-semibold tracking-[-0.03em] text-foreground">
          {title}
        </h2>
        <p className="mt-2.5 mb-0 text-[15px] leading-[1.55] text-[#52525b]">
          {text}
        </p>
      </div>
      <div
        aria-hidden="true"
        className={stage ? "relative my-auto mr-12 flex flex-col gap-3.5 pb-10" : undefined}
      >
        {children}
      </div>
    </aside>
  );
}

// Kolory kategorii z makiety: [tło, tekst, lewa krawędź]
const KOLORY = {
  rutyna: ["#fef3c7", "#713f12", "#eab308"],
  praca: ["#e3ede5", "#2f5239", "#3f7350"],
  nauka: ["#eff6ff", "#1d4ed8", "#3b82f6"],
  sport: ["#fff1e8", "#9a3412", "#ea580c"],
  inne: ["#f4f4f5", "#3f3f46", "#a1a1aa"],
} as const;
type Kat = keyof typeof KOLORY;

const DNI = ["pn 16", "wt 17", "śr 18", "cz 19", "pt 20", "sb 21", "nd 22"];

// Bloki dni z makiety: [góra px, wysokość px, kategoria, tytuł, godzina]
const BLOKI: [number, number, Kat, string, string?][][] = [
  [[1, 19, "rutyna", "Poranna rutyna"], [133, 107, "praca", "rhytm — kod", "10:00"], [265, 63, "nauka", "Wykład SO", "13:00"], [441, 41, "sport", "Siłownia", "17:00"]],
  [[1, 19, "rutyna", "Poranna rutyna"], [89, 63, "nauka", "Bazy danych", "09:00"], [221, 85, "praca", "rhytm — kod", "12:00"], [397, 41, "sport", "Bieg 10 km", "16:00"]],
  [[1, 19, "rutyna", "Poranna rutyna"], [45, 85, "nauka", "Matematyka", "08:00"], [177, 129, "inne", "Framer — klient", "11:00"], [485, 63, "nauka", "Nauka", "18:00"]],
  [[1, 19, "rutyna", "Poranna rutyna"], [133, 63, "nauka", "Wykład C#", "10:00"], [265, 85, "praca", "rhytm — kod", "13:00"], [441, 41, "sport", "Siłownia", "17:00"]],
  [[45, 63, "nauka", "Cyberbezp.", "08:00"], [177, 85, "inne", "Framer — klient", "11:00"], [397, 41, "sport", "Bieg 6 km", "16:00"]],
  [[89, 85, "sport", "Długi bieg", "09:00"], [265, 85, "praca", "rhytm — kod", "13:00"]],
  [[133, 63, "rutyna", "Plan tygodnia", "10:00"], [221, 41, "sport", "Rozciąganie", "12:00"]],
];

export type AuthChip = {
  t: string;
  s: string;
  left?: number;
  right?: number;
  top: number;
};

// Okno „Kalendarz · 16 – 22 lis 2026” z makiety (900 px, siatka 7 dni × 08:00–19:00) i chipy na wierzchu.
// Chip z lewej (bieg) ma ikonę aktywności, z prawej (nawyk) — ptaszek.
export function AuthWeekPreview({ chips = [] }: { chips?: AuthChip[] }) {
  return (
    <>
      <div className="relative mt-10 w-[900px] overflow-hidden rounded-tl-[14px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,.06),0_30px_60px_-24px_rgba(47,82,57,.35)]">
        <div className="flex items-center gap-2.5 border-b border-black/[.06] px-3.5 py-2.5 text-[13px]">
          <i className="inline-block size-[9px] rounded-full bg-[#e4e4e7]" />
          <i className="inline-block size-[9px] rounded-full bg-[#e4e4e7]" />
          <i className="inline-block size-[9px] rounded-full bg-[#e4e4e7]" />
          <b className="ml-2 font-semibold">Kalendarz</b>
          <span className="text-xs text-muted-foreground">16 – 22 lis 2026</span>
        </div>
        <div className="px-3">
          <div className="grid grid-cols-[44px_repeat(7,116px)] border-b border-black/[.07] py-2 text-xs text-muted-foreground">
            <span />
            {DNI.map((d) => (
              <span
                key={d}
                className={
                  d === "wt 17"
                    ? "font-semibold text-foreground after:ml-1.5 after:inline-block after:size-1.5 after:rounded-full after:bg-[#eab308] after:align-middle"
                    : undefined
                }
              >
                {d}
              </span>
            ))}
          </div>
          <div className="relative grid h-[572px] grid-cols-[44px_repeat(7,116px)] bg-[linear-gradient(rgba(0,0,0,.05)_1px,transparent_1px)] bg-[length:100%_44px]">
            <div className="relative">
              {Array.from({ length: 12 }, (_, i) => (
                <span
                  key={i}
                  className="absolute left-0 text-[11px] text-[#a1a1aa] tabular-nums"
                  style={{ top: 37 + 44 * i }}
                >
                  {String(8 + i).padStart(2, "0")}:00
                </span>
              ))}
            </div>
            {BLOKI.map((blokiDnia, d) => (
              <div key={d} className="relative border-l border-black/[.05]">
                {blokiDnia.map(([top, h, kat, tytul, godz]) => (
                  <div
                    key={top}
                    className="absolute right-[3px] left-[3px] box-border flex flex-col gap-px overflow-hidden rounded-md border-l-[3px] px-1.5 py-1 text-[11px] leading-[14px]"
                    style={{
                      top,
                      height: h,
                      background: KOLORY[kat][0],
                      color: KOLORY[kat][1],
                      borderLeftColor: KOLORY[kat][2],
                    }}
                  >
                    <b className="overflow-hidden font-semibold text-ellipsis whitespace-nowrap">
                      {tytul}
                    </b>
                    {godz && <span className="tabular-nums opacity-75">{godz}</span>}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      {chips.map((c) => (
        <div
          key={c.t}
          className="absolute z-[2] flex items-center gap-2.5 rounded-xl bg-white py-2.5 pr-3.5 pl-2.5 text-[13px] shadow-[0_0_0_1px_rgba(0,0,0,.06),0_16px_32px_-12px_rgba(0,0,0,.25)]"
          style={{ left: c.left, right: c.right, top: c.top }}
        >
          <span
            className={
              c.left !== undefined
                ? "grid size-7 flex-none place-items-center rounded-lg bg-[#fff1e8] text-[#c2410c]"
                : "grid size-7 flex-none place-items-center rounded-lg bg-[#e3ede5] text-[#2f5239]"
            }
          >
            {c.left !== undefined ? (
              <Activity className="size-4" strokeWidth={2.5} />
            ) : (
              <Check className="size-3" strokeWidth={3} />
            )}
          </span>
          <span>
            <b className="font-semibold">{c.t}</b>
            <small className="block text-xs text-[#6b6b73]">{c.s}</small>
          </span>
        </div>
      ))}
    </>
  );
}

const OKNO = "overflow-hidden rounded-[14px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,.06),0_30px_60px_-24px_rgba(47,82,57,.35)]";
const PASEK_OKNA = "flex items-center gap-2.5 border-b border-black/[.06] px-3.5 py-2.5 text-[13px]";

function Kropki() {
  return (
    <>
      <i className="inline-block size-[9px] rounded-full bg-[#e4e4e7]" />
      <i className="inline-block size-[9px] rounded-full bg-[#e4e4e7]" />
      <i className="inline-block size-[9px] rounded-full bg-[#e4e4e7]" />
    </>
  );
}

// Reset hasła, krok 1 (NWForgot `.fg-stage`): skrzynka odbiorcza z nową wiadomością od rhytm i chip ważności linku.
export function AuthInboxPreview() {
  return (
    <>
      <div className="absolute -top-[18px] -right-3 z-[2] flex items-center gap-2 rounded-[10px] bg-[#18181b] px-3 py-2 text-xs font-medium text-[#fef3c7] shadow-[0_12px_24px_-10px_rgba(0,0,0,.4)]">
        <Clock className="size-4" strokeWidth={2} />
        Link ważny 60 min
      </div>
      <div className={OKNO}>
        <div className={PASEK_OKNA}>
          <Kropki />
          <b className="ml-2 font-semibold">Skrzynka odbiorcza</b>
        </div>
        <div className="grid grid-cols-[28px_120px_minmax(0,1fr)_48px] items-center gap-3 bg-[#fefce8] px-4 py-3 text-[13px] text-foreground shadow-[inset_3px_0_0_#facc15]">
          <RhytmLogo size={28} />
          <b className="font-semibold">rhytm</b>
          <span>
            <b className="font-semibold">Ustaw nowe hasło</b> · link do resetu hasła…
          </span>
          <span className="text-xs">teraz</span>
        </div>
        {Array.from({ length: 5 }, (_, i) => (
          <div
            key={i}
            className="grid grid-cols-[28px_120px_minmax(0,1fr)_48px] items-center gap-3 border-t border-black/[.05] px-4 py-3"
          >
            <span className="block size-7 rounded-full bg-subtle" />
            <span className="block h-2 rounded bg-subtle" />
            <span className="block h-2 w-[70%] rounded bg-subtle" />
            <span className="block h-2 rounded bg-subtle" />
          </div>
        ))}
      </div>
    </>
  );
}

// Reset hasła, krok 2: podgląd maila z przyciskiem. Adres odbiorcy to znacznik, nie dane użytkownika —
// panel nie zdradza, czy konto istnieje.
export function AuthMailPreview() {
  return (
    <>
      <div className="absolute -top-[18px] -right-3 z-[2] flex items-center gap-2 rounded-[10px] bg-[#18181b] px-3 py-2 text-xs font-medium text-[#fef3c7] shadow-[0_12px_24px_-10px_rgba(0,0,0,.4)]">
        <Clock className="size-4" strokeWidth={2} />
        ważny 60 min
      </div>
      <div className={OKNO}>
        <div className={PASEK_OKNA}>
          <Kropki />
          <b className="ml-2 font-semibold">Ustaw nowe hasło</b>
        </div>
        <div className="flex flex-col gap-3.5 px-6 py-[22px] text-sm leading-[1.55] text-[#3f3f46]">
          <div className="flex items-center gap-2.5 text-[13px]">
            <RhytmLogo size={28} />
            <span>
              <b className="font-semibold text-[#18181b]">rhytm</b>
              <small className="block text-xs text-[#8a8a93]">do: ty@example.com</small>
            </span>
          </div>
          <h3 className="m-0 text-xl font-semibold tracking-[-0.02em] text-[#18181b]">
            Ustaw nowe hasło
          </h3>
          <span>
            Ktoś (pewnie Ty) poprosił o reset hasła do rhytm. Kliknij przycisk, żeby ustawić nowe.
          </span>
          <span className="inline-flex h-[38px] items-center self-start rounded-[9px] bg-[#18181b] px-4 text-sm font-medium text-white">
            Ustaw nowe hasło
          </span>
          <span className="border-t border-black/[.06] pt-3 text-xs text-[#8a8a93]">
            Jeśli to nie Ty, zignoruj tę wiadomość. Twoje hasło się nie zmieni.
          </span>
        </div>
      </div>
    </>
  );
}

// Reset hasła, krok 3: urządzenia, z których wylogujemy po zmianie hasła, i notka o sejfie.
export function AuthDevicesPreview() {
  const urzadzenia = [
    { Ikona: Laptop, nazwa: "MacBook · Chrome", opis: "Lublin · to urządzenie", zostaje: true },
    { Ikona: Smartphone, nazwa: "iPhone · Safari", opis: "Lublin · 2 h temu", zostaje: false },
    { Ikona: Laptop, nazwa: "Windows · Edge", opis: "Warszawa · 5 dni temu", zostaje: false },
  ];
  return (
    <>
      <div className={OKNO}>
        <div className={PASEK_OKNA}>
          <Kropki />
          <b className="ml-2 font-semibold">Zalogowane urządzenia</b>
        </div>
        {urzadzenia.map(({ Ikona, nazwa, opis, zostaje }) => (
          <div
            key={nazwa}
            className="flex items-center gap-3 border-t border-black/[.05] px-4 py-3 text-[13px] first:border-t-0"
          >
            <span className="grid size-8 flex-none place-items-center rounded-lg bg-subtle text-[#3f3f46]">
              <Ikona className="size-4" strokeWidth={2} />
            </span>
            <span>
              <b className="font-semibold">{nazwa}</b>
              <small className="block text-xs text-[#8a8a93]">{opis}</small>
            </span>
            <span className="ml-auto">
              <StatusBadge tone={zostaje ? "green" : "gray"}>
                {zostaje ? "zostaje" : "wyloguje się"}
              </StatusBadge>
            </span>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-3 rounded-xl bg-white px-4 py-3.5 text-[13px] text-[#3f3f46] shadow-[0_0_0_1px_rgba(0,0,0,.06)]">
        <span className="grid size-8 flex-none place-items-center rounded-lg bg-[#e3ede5] text-[#2f5239]">
          <Lock className="size-4" strokeWidth={2} />
        </span>
        <span>
          <b className="block font-semibold text-[#18181b]">Sejf z hasłami bez zmian</b>
          Otworzysz go jak dotąd, swoim hasłem głównym.
        </span>
      </div>
    </>
  );
}

// Konto do usunięcia (NWAccountDeletion): wyszarzony kalendarz, karta z osią (daty DD.MM, pierwsza z „· dziś”)
// i chip „Te dane znikną”. Oś bez „Przypomnienie na e-mail” (nie wysyłamy go).
export function AuthDeletionTimeline({
  requested,
  reminder,
  deletion,
  daysLeft,
}: {
  requested: string;
  reminder: string;
  deletion: string;
  // Pozostałe dni do usunięcia (0–30); licznik i pasek upłyniętej części 30 dni
  daysLeft: number;
}) {
  const dni = Math.min(30, Math.max(0, daysLeft));
  const forma = rowsForm(dni);
  const punkty = [
    { data: requested, opis: "Zgłoszono usunięcie", kropka: "border-[#18181b] bg-[#18181b]" },
    { data: reminder, opis: "Ostatni tydzień na zmianę decyzji", kropka: "border-[#d4d4d8] bg-white" },
    { data: deletion, opis: "Usunięcie na stałe: konto, strony, sejf", kropka: "border-[#ef4444] bg-white" },
  ];
  return (
    <>
      <div className="opacity-50 grayscale">
        <AuthWeekPreview />
      </div>
      <div className="absolute top-[250px] left-12 z-[3] box-border w-[360px] rounded-2xl bg-white px-[22px] py-5 shadow-[0_0_0_1px_rgba(0,0,0,.06),0_30px_60px_-20px_rgba(0,0,0,.3)]">
        <div className="flex items-baseline gap-2">
          <b className="text-[56px] leading-none font-semibold tracking-[-0.05em] text-[#b91c1c] tabular-nums">
            {dni}
          </b>
          <small className="text-[15px] text-[#52525b]">
            {forma === "one" ? "dzień" : "dni"} do usunięcia
          </small>
        </div>
        <div className="mt-3.5 mb-[18px] h-1.5 overflow-hidden rounded-full bg-[#fee2e2]">
          <i
            data-testid="deletion-bar"
            className="block h-full rounded-full bg-[#b91c1c]"
            style={{ width: `${((30 - dni) / 30) * 100}%` }}
          />
        </div>
        <ol className="m-0 flex list-none flex-col gap-3.5 p-0">
          {punkty.map((p) => (
            <li key={p.opis} className="grid grid-cols-[14px_1fr] items-start gap-3">
              <i className={cn("mt-[5px] box-border size-2.5 rounded-full border-2", p.kropka)} />
              <div>
                <b className="block text-sm font-semibold">{p.data}</b>
                <span className="text-[13px] text-[#6b6b73]">{p.opis}</span>
              </div>
            </li>
          ))}
        </ol>
      </div>
      <div className="absolute right-7 bottom-7 z-[3] flex items-center gap-2 rounded-[10px] bg-white px-3 py-2 text-[13px] text-[#b91c1c] shadow-[0_0_0_1px_rgba(0,0,0,.06),0_12px_24px_-12px_rgba(0,0,0,.3)]">
        <Trash2 className="size-3.5" strokeWidth={2} />
        Te dane znikną {deletion}
      </div>
    </>
  );
}

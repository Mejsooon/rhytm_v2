// Podgląd aplikacji na żywo (prawa kolumna web, NWOnboardingFlow .ob-r). Okno podglądu to ozdoba, więc aria-hidden;
// podpis kroku jest widoczny dla czytnika.
import { Bell, Eye } from "lucide-react";

import { rowsForm } from "@/features/pages/rows-label";
import { formatClockTime, timezoneOptions } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import {
  blockValid,
  categoriesForUses,
  CATEGORY_COLORS,
  MODULE_OPTIONS,
  toMinutes,
  type CategoryName,
  type OnboardingDraft,
  type Step,
} from "./model";

const PODPISY = [
  "Podgląd zmienia się, gdy wpisujesz",
  "Pasek boczny buduje się z Twoich wyborów",
  "Wydarzenia z kalendarza trafią do planu dnia",
  "Tak będzie wyglądał Twój dzisiejszy plan",
  "Przypomnienie przyjdzie przed pierwszym blokiem",
];

// Stałe pozycje paska z kolorem kwadracika
const STALE = [
  ["Dziś", "#fde68a"],
  ["Kalendarz", "#e4e4e7"],
  ["Sport", "#ea580c"],
  ["Nawyki i sen", "#3f7350"],
  ["Subskrypcje", "#ca8a04"],
] as const;

// Tła bloków z makiety; Praca ma u nas fiolet, więc jasny fiolet zamiast zieleni z makiety
const TLA: Record<CategoryName, string> = {
  Studia: "#eff6ff",
  Praca: "#f5f3ff",
  Projekty: "#ecfdf3",
  Dom: "#fef6e0",
  Sport: "#fff1e8",
};

// Żółte podświetlenie części, którą zmienia bieżący krok (.spot)
const SPOT = "bg-white shadow-[0_0_0_2px_#facc15,0_0_0_7px_rgba(250,204,21,.25)]";

const POZYCJE = { one: "pozycja", few: "pozycje", many: "pozycji" };

export function LivePreview({
  draft,
  step,
  avatarUrl,
  now,
}: {
  draft: OnboardingDraft;
  step: Step;
  avatarUrl: string | null;
  now: Date;
}) {
  const nazwa = draft.name.trim() || "Ty";
  const inicjaly = nazwa
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const miasto = timezoneOptions(now, draft.timezone).find((o) => o.value === draft.timezone)?.city ?? draft.timezone;
  const dzien = new Intl.DateTimeFormat("pl-PL", {
    timeZone: draft.timezone,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(now);
  const moduly = MODULE_OPTIONS.filter(([k]) => draft.uses.includes(k));
  const godzina = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, draft.clock);
  const bloki = draft.blocks
    .filter((b) => b.saved || blockValid(b))
    .map((b) => ({ ...b, od: toMinutes(b.start) ?? 0 }))
    .sort((a, b) => a.od - b.od);
  const pierwszy = bloki[0];
  const dymek = step === 5 && draft.notify.perm && draft.notify.before && pierwszy;

  return (
    <aside
      aria-label="Podgląd: tak będzie wyglądać Twoja aplikacja"
      className="relative m-3 overflow-hidden rounded-[20px] bg-brand-soft tabular-nums max-[1100px]:hidden"
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(rgba(63,115,80,.16)_1px,transparent_1px)] bg-[length:20px_20px]"
      />
      <p className="absolute top-[46px] left-14 m-0 flex items-center gap-2 text-[13px] text-brand-foreground">
        <Eye aria-hidden="true" className="size-3.5" strokeWidth={2.5} />
        {PODPISY[step - 1]}
      </p>

      <div
        aria-hidden="true"
        className="absolute top-24 left-14 grid h-[700px] w-[860px] grid-cols-[210px_minmax(0,1fr)] overflow-hidden rounded-l-[14px] bg-white text-xs shadow-[0_0_0_1px_rgba(0,0,0,.06),0_40px_80px_-30px_rgba(47,82,57,.4)]"
      >
        <div data-testid="pv-side" className="flex flex-col gap-0.5 border-r border-black/[.06] bg-[#fafafa] p-3">
          <div data-testid="pv-profile" className={cn("mb-1 flex items-center gap-2 rounded-[8px] p-1.5", step === 1 && SPOT)}>
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt="" className="size-[26px] flex-none rounded-[7px] object-cover" />
            ) : (
              <span className="grid size-[26px] flex-none place-items-center rounded-[7px] bg-[#e3ede5] text-[11px] font-bold text-brand-foreground">
                {inicjaly}
              </span>
            )}
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-[13px] font-semibold">{nazwa}</span>
              <span className="truncate text-[11px] text-muted-foreground">{miasto}</span>
            </span>
            <span
              className={cn(
                "ml-auto grid size-7 flex-none place-items-center rounded-[8px] border border-black/[.08] text-[#3f3f46]",
                step === 5 && SPOT,
              )}
            >
              <Bell className="size-3.5" strokeWidth={2} />
            </span>
          </div>
          {STALE.map(([t, kolor], i) => (
            <div
              key={t}
              className={cn(
                "flex h-[26px] items-center gap-2 rounded-[6px] px-1.5 text-[#3f3f46]",
                i === 0 && "bg-[#f1f1f2] font-medium text-foreground",
              )}
            >
              <i className="inline-block size-3.5 flex-none rounded-[4px]" style={{ background: kolor }} />
              {t}
            </div>
          ))}
          <div data-testid="pv-mods" className={cn("-mx-1 rounded-[10px] p-1", step === 2 && SPOT)}>
            <div className="mx-1.5 mt-2.5 mb-0.5 text-[10px] font-semibold tracking-[0.05em] text-[#a1a1aa] uppercase">
              Moduły
            </div>
            {moduly.map(([k, t, kolor]) => (
              <div key={k} className="flex h-[26px] items-center gap-2 rounded-[6px] px-1.5 text-[#3f3f46]">
                <i className="inline-block size-3.5 flex-none rounded-[4px]" style={{ background: kolor }} />
                {t}
              </div>
            ))}
            {moduly.length === 0 && (
              <div className="px-1.5 py-1 text-[11px] text-muted-foreground">Brak dodatkowych modułów</div>
            )}
          </div>
        </div>

        <div className="relative flex min-w-0 flex-col gap-4 px-[26px] py-[22px]">
          <div className={cn("-mx-2 -my-1.5 self-start rounded-[10px] px-2 py-1.5", step === 1 && SPOT)}>
            <div className="text-[22px] font-semibold tracking-[-0.02em]">{`Cześć, ${nazwa}`}</div>
            <div className="mt-1 text-muted-foreground">
              {dzien} · tydzień od {draft.weekStart === "mon" ? "pon." : "niedz."} · {draft.clock} h
            </div>
          </div>
          <div data-testid="pv-cats" className={cn("-m-1 flex flex-wrap gap-1.5 rounded-[10px] p-1", step === 2 && SPOT)}>
            {categoriesForUses(draft.uses).map((k) => (
              <span key={k.name} className="inline-flex h-6 items-center gap-1.5 rounded-full bg-subtle px-[9px]">
                <i className="inline-block size-[7px] flex-none rounded-full" style={{ background: k.color }} />
                {k.name}
              </span>
            ))}
          </div>
          <div
            className={cn(
              "flex flex-col gap-1.5 rounded-xl border border-black/[.07] px-3.5 py-3",
              (step === 3 || step === 4) && SPOT,
            )}
          >
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[13px] font-semibold">Plan dnia</span>
              <span className="text-muted-foreground">
                {bloki.length ? `${bloki.length} ${POZYCJE[rowsForm(bloki.length)]}` : "pusto"}
              </span>
            </div>
            {bloki.map((b, i) => (
              <div key={`${i}|${b.title}`} data-testid="pv-block" className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-2.5">
                <span className="text-muted-foreground">{godzina(b.od)}</span>
                <div
                  className="box-border flex h-[34px] items-center justify-between gap-2 rounded-[8px] border-l-[3px] px-2.5"
                  style={{ background: TLA[b.category], borderLeftColor: CATEGORY_COLORS[b.category] }}
                >
                  <span className="truncate font-medium">{b.title}</span>
                  <span className="text-[11px] text-muted-foreground">{b.category}</span>
                </div>
              </div>
            ))}
            {bloki.length === 0 && (
              <div className="rounded-[10px] border border-dashed border-black/[.12] px-2 py-[22px] text-center text-muted-foreground">
                Pusty dzień. W kroku 4 dodasz pierwsze bloki.
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {["w-[45%]", "w-[35%]"].map((w) => (
              <div key={w} className="flex h-[90px] flex-col gap-2 rounded-xl border border-black/[.06] p-3.5">
                <span className={cn("block h-2 rounded-[4px] bg-subtle", w)} />
                <span className="block h-2 w-3/4 rounded-[4px] bg-subtle" />
              </div>
            ))}
          </div>
          {dymek && (
            <div
              data-testid="pv-toast"
              className="absolute top-[300px] left-[150px] z-[3] flex w-[250px] gap-2.5 rounded-xl bg-[#18181b] px-3.5 py-3 text-[#fafafa] shadow-[0_16px_32px_-12px_rgba(0,0,0,.4)]"
            >
              <span className="grid size-7 flex-none place-items-center rounded-[8px] bg-[#fde68a] text-[#713f12]">
                <Bell className="size-3.5" strokeWidth={2.5} />
              </span>
              <span>
                {/* „5 min”, nie 10 jak w makiecie: przypomnienie przychodzi 5 min przed blokiem (decyzja C4) */}
                <span className="block font-semibold">{`Za 5 min · ${pierwszy.title}`}</span>
                <span className="mt-0.5 block text-[#a1a1aa]">{`Start o ${godzina(pierwszy.od)}`}</span>
              </span>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

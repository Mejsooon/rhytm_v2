"use client";

// Prawa kolumna ekranu Sport (CMSport .col): „Teraz” / „Następny trening” / „Dziś zrobione”, „Nadchodzące” i „Rekordy”.
// Czyste dane z propsów; zapisy robi ekran przez wywołania zwrotne.
import { useState } from "react";
import Link from "next/link";
import { Check, CircleX, Pencil, Trophy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { MONTHS } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import {
  formatDuration,
  formatKm,
  formatMinutes,
  formatPace,
  formatVolume,
  hhmm,
  plPlural,
  SPORT_STATUS_LABEL,
  sessionVolume,
  sportItemHref,
  sportStatus,
  type SportClock,
  type SportItem,
} from "./model";
import { sportRecords, type SportDetails } from "./overview-model";
import { SportIcon, sportColor } from "./sport-icon";
import { shortDay, DAYS, formatNumber } from "./week-model";

const KARTA =
  "rounded-[12px] border border-black/[.07] bg-white shadow-xs animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const NAGLOWEK = "flex items-center justify-between gap-3 px-6 pt-4 pb-3";
const TYTUL =
  "m-0 inline-flex items-center gap-2 font-mono text-[11px] leading-4 font-medium tracking-[.07em] text-[#18181b] uppercase";
// Plakietka stanu (.pill z makiety po nadpisaniu: 4 px, kwadratowa kropka)
const PLAKIETKA =
  "inline-flex h-6 items-center gap-1.5 rounded-[4px] px-[9px] text-xs font-medium whitespace-nowrap before:size-1.5 before:rounded-[2px] before:bg-current";
const ZIELONA = "bg-[#ecf5ee] text-[#2f5239]";

// Najpóźniejszy trening z listy (data, potem godzina)
const najpozniejszy = (lista: SportItem[]): SportItem | undefined =>
  [...lista].sort((a, b) =>
    a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.startMin - a.startMin,
  )[0];

// „Najdłuższy bieg” → „najdłuższy bieg”, ale „1RM” i „OHP” zostają
const maleLitery = (t: string) =>
  /^\p{Lu}{2}/u.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1);

export function SportSide({
  items,
  queue = items,
  dane,
  clock,
  busy,
  onResult,
  onMissed,
  onSkip,
  onReschedule,
}: {
  items: SportItem[];
  // Kolejka „Teraz / do potwierdzenia”: wszystkie treningi, także spoza śledzonych sportów (domyślnie `items`)
  queue?: SportItem[];
  dane: SportDetails;
  clock: SportClock;
  // Zapis w toku: przyciski zmian zablokowane
  busy: boolean;
  onResult: (item: SportItem, mode: "save" | "done") => void;
  onMissed: (item: SportItem) => void;
  onSkip: (item: SportItem) => void;
  onReschedule: (item: SportItem) => void;
}) {
  const { today } = clock;

  // Liczba serii treningu siłowego: z zapisanych serii, a plan z szablonu
  function serie(i: SportItem): number {
    return (
      dane.setsHistory.find((s) => s.sessionId === i.sessionId)?.sets.length ||
      (dane.templates
        .find((t) => t.id === i.templateId)
        ?.items.reduce((a, p) => a + p.sets_count, 0) ??
        0)
    );
  }

  // Plan treningu: „plan 10 km” (z tempem tylko przy prawdziwym czasie końca), „szablon Push · 13 serii”
  function plan(i: SportItem, zTempem: boolean): string {
    if (i.kind === "gym") {
      const szablon = dane.templates.find((t) => t.id === i.templateId);
      const n = serie(i);
      return [
        szablon && `szablon ${szablon.name}`,
        n > 0 && plPlural(n, "seria", "serie", "serii"),
      ]
        .filter(Boolean)
        .join(" · ");
    }
    if (!i.distanceKm) return "";
    const tempo =
      zTempem && i.endLocal !== null
        ? ` w tempie ${formatPace((i.durationMin * 60) / i.distanceKm)}`
        : "";
    return `plan ${formatNumber(i.distanceKm)} km${tempo}`;
  }

  const zakres = (i: SportItem) =>
    `${hhmm(i.startMin)}–${hhmm((i.startMin + i.durationMin) % 1440)}`;
  // Meta nadchodzącego: „Bieg · plan 14 km”, „Siłownia · szablon Push · 13 serii”, „Rower · 25 km” albo godziny
  function metaPlanu(i: SportItem): string {
    const nazwa =
      i.kind === "run" ? "Bieg" : i.kind === "gym" ? "Siłownia" : i.title;
    const reszta =
      i.kind === "other"
        ? i.distanceKm !== null
          ? `${formatNumber(i.distanceKm)} km`
          : zakres(i)
        : plan(i, false);
    return [nazwa, reszta].filter(Boolean).join(" · ");
  }

  // Wynik zrobionego treningu: „10,0 km · 5:30 /km · 55:00 · trudność 7/10”
  function wynik(i: SportItem): string {
    const sety =
      dane.setsHistory.find((s) => s.sessionId === i.sessionId)?.sets ?? [];
    const zMasaCiala = new Set(
      dane.exercises.filter((e) => e.bodyweight).map((e) => e.id),
    );
    return [
      i.distanceKm !== null && `${formatKm(i.distanceKm)} km`,
      i.distanceKm &&
        i.durationS &&
        `${formatPace(i.durationS / i.distanceKm)} /km`,
      i.kind === "gym" &&
        sety.length > 0 &&
        `${plPlural(sety.length, "seria", "serie", "serii")} · ${formatVolume(sessionVolume(sety, zMasaCiala, dane.profile.weightKg))} kg`,
      i.durationS !== null && formatDuration(i.durationS),
      i.difficulty !== null && `trudność ${i.difficulty}/10`,
    ]
      .filter(Boolean)
      .join(" · ");
  }

  // Trwające mają pierwszeństwo, potem do potwierdzenia; w obrębie grupy najpóźniejszy pierwszy
  const kolejka = queue
    .filter((i) => ["live", "toConfirm"].includes(sportStatus(i, clock)))
    .sort((a, b) => {
      const ga = sportStatus(a, clock) === "live" ? 0 : 1;
      const gb = sportStatus(b, clock) === "live" ? 0 : 1;
      if (ga !== gb) return ga - gb;
      return a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.startMin - a.startMin;
    });
  const [wybranyKlucz, setWybranyKlucz] = useState<string | null>(null);
  const teraz = kolejka.find((i) => i.key === wybranyKlucz) ?? kolejka[0];
  const zrobiony = teraz
    ? undefined
    : najpozniejszy(items.filter((i) => !i.planned && i.date === today));
  const koniec = addDays(today, 14);
  const wPlanie = items
    .filter((i) => sportStatus(i, clock) === "planned" && i.date <= koniec)
    .sort((a, b) =>
      a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin,
    );
  const nastepny = teraz || zrobiony ? undefined : wPlanie[0];
  const rekordy = sportRecords(items, dane)
    .filter((r) => r.date.slice(0, 7) === today.slice(0, 7))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, 4);

  const trwa = teraz ? sportStatus(teraz, clock) === "live" : false;
  // Minęło od startu; trening z wczoraj, który przechodzi przez północ, liczy od wczorajszej godziny
  const minelo = teraz
    ? Math.min(
        teraz.durationMin,
        Math.max(
          0,
          clock.nowMin + (teraz.date < today ? 1440 : 0) - teraz.startMin,
        ),
      )
    : 0;

  return (
    <aside
      aria-label="Teraz, nadchodzące i rekordy"
      className="flex min-w-0 flex-col gap-5"
    >
      {teraz && (
        <section
          aria-labelledby="sport-teraz"
          className={cn(
            KARTA,
            "bg-[linear-gradient(180deg,#f6faf7,#fff_60%)] [animation-delay:100ms]",
          )}
        >
          <div className={NAGLOWEK}>
            <h2 id="sport-teraz" className={TYTUL}>
              <span
                aria-hidden="true"
                className={cn(
                  "size-2 rounded-full",
                  trwa ? "animate-pulse bg-[#3f7350]" : "bg-[#b45309]",
                )}
              />
              Teraz
            </h2>
            <span
              className={cn(
                PLAKIETKA,
                trwa ? ZIELONA : "bg-[#fdf4d7] text-[#7a5a06]",
              )}
            >
              {trwa
                ? `trwa · do ${hhmm((teraz.startMin + teraz.durationMin) % 1440)}`
                : SPORT_STATUS_LABEL.toConfirm.toLowerCase()}
            </span>
          </div>
          <Trening
            item={teraz}
            meta={[zakres(teraz), plan(teraz, true)]
              .filter(Boolean)
              .join(" · ")}
          />
          {trwa && (
            <>
              <Progress
                value={minelo}
                max={teraz.durationMin}
                aria-label={`Minęło ${minelo} z ${teraz.durationMin} minut`}
                className="mx-6 h-2 w-auto bg-[#e7efe9] *:bg-[#3f7350]"
              />
              <div className="flex justify-between px-6 pt-1.5 font-mono text-xs leading-4 text-[#52525b] tabular-nums">
                <span>{formatMinutes(minelo)} za Tobą</span>
                <span>{formatMinutes(teraz.durationMin - minelo)} zostało</span>
              </div>
            </>
          )}
          <div className="flex flex-wrap gap-2 px-6 pt-3.5 pb-4">
            <Button
              size="sm"
              className="flex-1 text-[13.5px]"
              disabled={busy}
              onClick={() => onResult(teraz, "save")}
            >
              Zapisz wynik
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="flex-1 border-black/10 text-[13.5px]"
              disabled={busy}
              onClick={() => onResult(teraz, "done")}
            >
              Oznacz jako zrobiony
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="basis-full text-[13.5px] text-[#b42318] hover:text-[#b42318]"
              disabled={busy}
              onClick={() => onMissed(teraz)}
            >
              Oznacz jako niezrobiony
            </Button>
          </div>
          {kolejka.length > 1 && (
            <div className="px-6 pb-4">
              <Button
                size="sm"
                variant="link"
                className="h-auto p-0 text-[13px] font-normal text-[#52525b]"
                disabled={busy}
                onClick={() =>
                  setWybranyKlucz(kolejka[(kolejka.indexOf(teraz) + 1) % kolejka.length].key)
                }
              >
                {`Jeszcze ${kolejka.length - 1} do potwierdzenia`}
              </Button>
            </div>
          )}
        </section>
      )}

      {zrobiony && (
        <section
          aria-labelledby="sport-zrobione"
          className={cn(
            KARTA,
            "bg-[linear-gradient(180deg,#f6faf7,#fff_60%)] pb-3.5 [animation-delay:100ms]",
          )}
        >
          <div className={NAGLOWEK}>
            <h2 id="sport-zrobione" className={TYTUL}>
              Dziś zrobione
            </h2>
            <span className={cn(PLAKIETKA, ZIELONA)}>zapisano</span>
          </div>
          <Trening item={zrobiony} meta={wynik(zrobiony)} znak="check" />
        </section>
      )}

      {nastepny && (
        <section
          aria-labelledby="sport-nastepny"
          className={cn(
            KARTA,
            "bg-[linear-gradient(180deg,#f6faf7,#fff_60%)] [animation-delay:100ms]",
          )}
        >
          <div className={NAGLOWEK}>
            <h2 id="sport-nastepny" className={TYTUL}>
              Następny trening
            </h2>
            <span className={cn(PLAKIETKA, "bg-[#f4f4f5] text-[#52525b]")}>
              {shortDay(nastepny.date)}
            </span>
          </div>
          <Trening item={nastepny} meta={metaPlanu(nastepny)} />
          <div className="flex gap-2 px-6 pt-3.5 pb-4">
            <Button
              size="sm"
              variant="outline"
              className="flex-1 border-black/10 text-[13.5px]"
              disabled={busy}
              onClick={() => onReschedule(nastepny)}
            >
              Edytuj
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="flex-1 text-[13.5px]"
              disabled={busy}
              onClick={() => onSkip(nastepny)}
            >
              Pomiń
            </Button>
          </div>
        </section>
      )}

      <section
        aria-labelledby="sport-nadchodzace"
        className={cn(KARTA, "[animation-delay:140ms]")}
      >
        <div className={NAGLOWEK}>
          <h2 id="sport-nadchodzace" className={TYTUL}>
            Nadchodzące
            <span className="ml-1.5 inline-grid h-5 min-w-5 place-items-center rounded-[4px] bg-[#f4f4f5] px-1.5 text-xs font-medium text-[#52525b] tabular-nums">
              {wPlanie.length}
            </span>
          </h2>
          <Link
            href={`/kalendarz?widok=tydzien&data=${today}`}
            className="rounded-sm text-xs leading-4 text-[#52525b] underline underline-offset-2 outline-none focus-visible:shadow-focus"
          >
            Plan tygodnia
          </Link>
        </div>
        {wPlanie.length === 0 ? (
          <p className="m-0 px-6 pb-4 text-xs leading-4 text-[#52525b]">
            Nic w planie na najbliższe 14 dni. Zaplanuj trening z menu „Dodaj
            trening”.
          </p>
        ) : (
          <ol className="m-0 flex list-none flex-col px-4 pt-2.5 pb-3">
            {wPlanie.slice(0, 5).map((i, n) => (
              <li
                key={i.key}
                className={cn(
                  "group grid grid-cols-[40px_30px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-[10px] p-2 hover:bg-[#fafafa]",
                  n === 0 && "bg-[#fdf8e4] hover:bg-[#fdf8e4]",
                )}
              >
                <span className="flex flex-col items-center font-mono text-[11px] leading-[13px] text-muted-foreground">
                  <b className="text-[17px] leading-5 font-semibold text-[#18181b]">
                    {Number(i.date.slice(8))}
                  </b>
                  {DAYS[weekdayOf(i.date)]}
                </span>
                <SportIcon kind={i.kind} color={i.color} size={15} />
                <span className="flex min-w-0 flex-col">
                  <b className="truncate text-sm leading-5 font-medium">
                    {i.title}
                  </b>
                  <span className="truncate font-mono text-xs leading-4 text-[#52525b] tabular-nums">
                    {metaPlanu(i)}
                  </span>
                </span>
                <span className="flex gap-0.5 opacity-55 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Edytuj: ${i.title}, ${shortDay(i.date)}`}
                    title="Edytuj"
                    disabled={busy}
                    onClick={() => onReschedule(i)}
                  >
                    <Pencil aria-hidden="true" className="size-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Pomiń: ${i.title}, ${shortDay(i.date)}`}
                    title="Pomiń"
                    disabled={busy}
                    onClick={() => onSkip(i)}
                  >
                    <CircleX aria-hidden="true" className="size-3.5" />
                  </Button>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section
        aria-labelledby="sport-rekordy"
        className={cn(KARTA, "[animation-delay:180ms]")}
      >
        <div className={NAGLOWEK}>
          <h2 id="sport-rekordy" className={TYTUL}>
            Rekordy
          </h2>
          <span className="text-xs leading-4 text-[#52525b]">
            {MONTHS[Number(today.slice(5, 7)) - 1]}
          </span>
        </div>
        {rekordy.length === 0 ? (
          <p className="m-0 px-6 pb-4 text-xs leading-4 text-[#52525b]">
            W tym miesiącu jeszcze bez rekordów.
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-3 px-4 pt-2.5 pb-4">
            {rekordy.map((r) => {
              const wpis = items.find((i) => i.key === r.itemKey);
              const href =
                r.kind === "run"
                  ? "/sport/bieg"
                  : r.kind === "gym"
                    ? `/sport/cwiczenia/${r.key}`
                    : wpis
                      ? sportItemHref(wpis)
                      : "/sport";
              const tekst = `${r.value} · ${maleLitery(r.label)}`;
              const sport =
                r.kind === "run" ? "bieg" : r.kind === "gym" ? "siłownia" : "";
              return (
                <li
                  key={r.key}
                  className="grid grid-cols-[30px_minmax(0,1fr)_auto] items-center gap-2.5"
                >
                  <span
                    aria-hidden="true"
                    className="grid size-[30px] place-items-center rounded-md bg-[#fdf6dc] text-[#8a6408]"
                  >
                    <Trophy className="size-[15px]" />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <Link
                      href={href}
                      title={tekst}
                      className="block truncate rounded-sm text-sm leading-5 font-medium text-inherit no-underline outline-none hover:underline focus-visible:shadow-focus"
                    >
                      {tekst}
                    </Link>
                    {wpis && (
                      <span className="truncate text-xs leading-4 text-[#52525b]">
                        {[wpis.title, sport].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-xs leading-4 text-[#52525b] tabular-nums">{`${Number(r.date.slice(8))}.${r.date.slice(5, 7)}`}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </aside>
  );
}

// Ikona sportu (albo ptaszek), nazwa i linia meta wspólne dla trzech kart na górze
function Trening({
  item,
  meta,
  znak,
}: {
  item: SportItem;
  meta: string;
  znak?: "check";
}) {
  const { bg, ink } = sportColor(item.kind, item.color);
  return (
    <div className="flex items-center gap-3 px-6 pt-3.5 pb-3">
      {znak === "check" ? (
        <span
          aria-hidden="true"
          className="grid size-[42px] flex-none place-items-center rounded-md"
          style={{ background: bg, color: ink }}
        >
          <Check className="size-5" />
        </span>
      ) : (
        <SportIcon
          kind={item.kind}
          color={item.color}
          size={20}
          className="size-[42px]"
        />
      )}
      <div className="min-w-0">
        <b className="block text-base leading-[22px] font-semibold">
          {item.title}
        </b>
        <span className="block font-mono text-xs leading-4 text-[#52525b] tabular-nums">
          {meta}
        </span>
      </div>
    </div>
  );
}

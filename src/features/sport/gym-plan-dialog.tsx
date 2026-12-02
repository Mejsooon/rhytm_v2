"use client";

// Okno „Zaplanuj trening na siłowni” / „Zmień termin treningu” (S2GymPlan, S2GymPlanEdit).
import { useState } from "react";
import { toast } from "sonner";

import {
  Button,
  Chip,
  DatePicker,
  FormDialog,
  Segment,
  Switch,
  TimePicker,
  type IsoDate,
} from "@/components/controls";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { planGymSession, type GymSessionInput } from "./actions";
import type { TemplateWithItems } from "./load-sport";
import type { SportItem } from "./model";

const CZASY = [45, 60, 75, 90];
const DOMYSLNY_CZAS = 60;
const BLAD = "Nie udało się zapisać. Spróbuj ponownie.";
// Skróty dni z makiety (weekdayOf: 1 = poniedziałek … 7 = niedziela)
const DNI_KR = ["", "pn", "wt", "śr", "cz", "pt", "sb", "nd"];

const minuty = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
// Do 23:59 — trening nie przechodzi przez północ
const hhmm = (min: number) => {
  const m = Math.min(min, 1439);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

export function GymPlanDialog({
  templates,
  today,
  clock,
  weekStart,
  date,
  start,
  now = start,
  templateId = null,
  item = null,
  onClose,
  onStartNow,
  onDelete,
}: {
  templates: TemplateWithItems[];
  today: IsoDate;
  clock: "24" | "12";
  weekStart: "mon" | "sun";
  // Wartości startowe nowego planu
  date: IsoDate;
  start: string;
  // Bieżąca godzina „HH:MM” dla „Rozpocznij teraz”
  now?: string;
  templateId?: string | null;
  // Zaplanowany trening do przeniesienia (sesja albo wystąpienie szablonu); null = nowy
  item?: SportItem | null;
  onClose: () => void;
  onStartNow: (input: GymSessionInput) => void;
  onDelete: (item: SportItem) => void;
}) {
  const od0 = item ? hhmm(item.startMin) : start;
  const [szablon, setSzablon] = useState(item ? item.templateId : templateId);
  const [dzien, setDzien] = useState<IsoDate | null>(item?.date ?? date);
  const [od, setOd] = useState(od0);
  const [doG, setDo] = useState(hhmm(minuty(od0) + (item?.durationMin || DOMYSLNY_CZAS)));
  const [wKalendarzu, setWKalendarzu] = useState(item?.showInCalendar ?? true);
  const [zapis, setZapis] = useState(false);
  // Zamierzona długość: przycięcie do północy nie może jej zmniejszyć na stałe
  const [zamiar, setZamiar] = useState(item?.durationMin || DOMYSLNY_CZAS);
  // Wybrana długość nie zmieściła się przed północą (koniec stoi na 23:59)
  const [przyciete, setPrzyciete] = useState(minuty(od0) + (item?.durationMin || DOMYSLNY_CZAS) > 1439);
  // Telefon (MNGymPlan / MNGymPlanEdit): osobny układ, stały na czas otwarcia okna
  const [telefon] = useState(() => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 799px)").matches);

  const jutro = addDays(today, 1);
  const wybor = dzien === today ? "dzis" : dzien === jutro ? "jutro" : "inny";
  const dlugosc = minuty(doG) - minuty(od);
  const zle = dlugosc <= 0;
  const wybrany = templates.find((t) => t.id === szablon);

  // Zmiana początku zachowuje długość
  function zmienOd(v: string) {
    setDo(hhmm(minuty(v) + zamiar));
    setPrzyciete(minuty(v) + zamiar > 1439);
    setOd(v);
  }

  async function zapisz() {
    if (!dzien || zle || zapis) return;
    setZapis(true);
    const wynik = await planGymSession({
      sessionId: item?.sessionId ?? undefined,
      // Przy zmianie terminu: sesja powstaje (i zostaje) z dotychczasowego szablonu, a nowy idzie osobno
      templateId: (item ? item.templateId : szablon) ?? undefined,
      ...(item && szablon !== item.templateId ? { newTemplateId: szablon } : {}),
      // Wystąpienie szablonu bez sesji: zapamiętujemy jego dzień, żeby nie wróciło po przeniesieniu
      originalDate: item && !item.sessionId ? item.date : undefined,
      date: dzien,
      start: od,
      end: doG,
      showInCalendar: wKalendarzu,
    }).catch(() => null);
    setZapis(false);
    if (wynik?.ok) {
      toast.success(item ? "Zapisano nowy termin" : "Zaplanowano trening");
      onClose();
    } else {
      toast.error(wynik?.message ?? BLAD);
    }
  }

  if (telefon) {
    // Pasek 7 dni tygodnia z wybranym dniem (początek tygodnia z profilu); inny tydzień — kalendarzyk niżej
    const baza = dzien ?? date;
    const poczatek = addDays(baza, weekStart === "mon" ? 1 - weekdayOf(baza) : -(weekdayOf(baza) % 7));
    const tydzien = Array.from({ length: 7 }, (_, i) => addDays(poczatek, i));
    const krotko = (d: IsoDate) => `${DNI_KR[weekdayOf(d)]} ${d.slice(8, 10)}.${d.slice(5, 7)}`;
    const zegar = (t: string) => formatClockTime(Math.floor(minuty(t) / 60), minuty(t) % 60, clock);
    const byloOd = item ? hhmm(item.startMin) : "";
    const glowny = !dzien
      ? "Wybierz dzień"
      : item
        ? `Przenieś na ${krotko(dzien)}, ${zegar(od)}`
        : `Zaplanuj ${wybrany?.name ?? "trening"} · ${krotko(dzien)}`;
    return (
      <FormDialog open onOpenChange={(o) => !o && onClose()} title={item ? "Zmień termin" : "Zaplanuj trening"}>
        {item ? (
          <div className="flex items-center gap-3 rounded-2xl border border-border bg-white p-3">
            <span aria-hidden="true" className="grid size-10 flex-none place-items-center rounded-xl bg-[#f4f4f5] font-semibold text-[#3f3f46]">
              S
            </span>
            <span className="min-w-0 flex-1">
              <b className="block font-semibold">{item.title}</b>
              <span className="text-xs text-muted-foreground tabular-nums">
                {`było: ${krotko(item.date)} · ${zegar(byloOd)}–${zegar(hhmm(item.startMin + (item.durationMin || DOMYSLNY_CZAS)))}`}
              </span>
            </span>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <span className="text-[13px] text-muted-foreground">Szablon</span>
            <div role="radiogroup" aria-label="Szablon" className="flex flex-wrap gap-2">
              {[...templates, null].map((t) => {
                const on = (t?.id ?? null) === (wybrany?.id ?? null);
                return (
                  <button
                    key={t?.id ?? "pusty"}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      setSzablon(t?.id ?? null);
                      if (t) zmienOd(t.start_time.slice(0, 5));
                    }}
                    className={cn(
                      "h-11 max-w-full cursor-pointer truncate rounded-full border border-border bg-white px-4 text-[15px] font-medium text-foreground outline-none focus-visible:shadow-focus",
                      on && "border-[#18181b] bg-[#18181b] text-white",
                    )}
                  >
                    {t?.name ?? "Pusty"}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2">
          {!item && <span className="text-[13px] text-muted-foreground">Dzień</span>}
          <div role="group" aria-label={item ? "Nowy dzień" : "Dzień"} className="grid grid-cols-7 gap-1">
            {tydzien.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={d === dzien}
                aria-label={`${DNI_KR[weekdayOf(d)]} ${Number(d.slice(8, 10))}`}
                onClick={() => setDzien(d)}
                className={cn(
                  "flex h-14 min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border border-border bg-white p-0 text-foreground outline-none focus-visible:shadow-focus",
                  d === dzien && "border-[#18181b] bg-[#18181b] text-white",
                )}
              >
                <span className="text-xs opacity-70">{DNI_KR[weekdayOf(d)]}</span>
                <b className="text-base font-semibold tabular-nums">{Number(d.slice(8, 10))}</b>
              </button>
            ))}
          </div>
          <DatePicker ariaLabel="Data treningu" value={dzien} onChange={setDzien} today={today} weekStart={weekStart} />
        </div>

        <div className="flex flex-col gap-2">
          {!item && <span className="text-[13px] text-muted-foreground">Godziny</span>}
          <div className="flex flex-wrap items-center gap-2.5">
            <TimePicker ariaLabel="Od" value={od} onChange={zmienOd} clock={clock} />
            <span aria-hidden="true" className="text-[#a1a1aa]">
              –
            </span>
            <TimePicker
              ariaLabel="Do"
              value={doG}
              onChange={(v) => {
                setDo(v);
                setPrzyciete(false);
                if (minuty(v) > minuty(od)) setZamiar(minuty(v) - minuty(od));
              }}
              clock={clock}
            />
            {!zle && (
              <span className="text-xs text-muted-foreground">
                {dlugosc >= 60 ? `${Math.floor(dlugosc / 60)} h${dlugosc % 60 ? ` ${dlugosc % 60} min` : ""}` : `${dlugosc} min`}
              </span>
            )}
          </div>
          {przyciete && !zle && <p className="m-0 text-xs text-warning-foreground">Koniec przycięty do 23:59.</p>}
          {zle && (
            <p role="alert" className="m-0 text-xs text-destructive-foreground">
              Koniec musi być po początku.
            </p>
          )}
        </div>

        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-2.5 text-[15px]">
          Pokaż w kalendarzu głównym
          <Switch checked={wKalendarzu} onChange={setWKalendarzu} ariaLabel="Pokaż w kalendarzu głównym" />
        </label>

        <Button variant="primary" className="h-12 w-full flex-none justify-center text-[15px]" disabled={!dzien || zle || zapis} onClick={() => void zapisz()}>
          {glowny}
        </Button>
        {!item && dzien === today && (
          <Button
            className="h-11 w-full flex-none justify-center"
            onClick={() => {
              onClose();
              onStartNow({ date: today, start: now, templateId: szablon ?? undefined });
            }}
          >
            Rozpocznij teraz
          </Button>
        )}
        {item && (
          <Button
            variant="ghost"
            className="h-11 w-full flex-none justify-center text-destructive-foreground"
            onClick={() => {
              onClose();
              onDelete(item);
            }}
          >
            Usuń trening
          </Button>
        )}
      </FormDialog>
    );
  }

  return (
    <FormDialog
      open
      wide
      onOpenChange={(o) => !o && onClose()}
      title={item ? "Zmień termin treningu" : "Zaplanuj trening na siłowni"}
      description={
        item
          ? `${item.title} · zaplanowany na ${item.date.slice(8, 10)}.${item.date.slice(5, 7)} · ${hhmm(item.startMin)}–${hhmm(item.startMin + (item.durationMin || DOMYSLNY_CZAS))}`
          : "Trening pojawi się w kalendarzu sportu i — jeśli chcesz — w kalendarzu głównym."
      }
      phoneHeader="actions"
      phoneCancel={{ label: "Anuluj", onClick: onClose }}
      phoneSubmit={
        <Button variant="ghost" className="h-11 font-semibold" disabled={!dzien || zle || zapis} onClick={() => void zapisz()}>
          {item ? "Zapisz" : "Zaplanuj"}
        </Button>
      }
      footerClassName="justify-between"
      footer={
        <>
          <span>
            {item && (
              <Button
                variant="ghost"
                className="text-destructive-foreground"
                onClick={() => {
                  onClose();
                  onDelete(item);
                }}
              >
                Usuń trening
              </Button>
            )}
          </span>
          <span className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Anuluj
            </Button>
            {!item && dzien === today && (
              <Button
                onClick={() => {
                  onClose();
                  onStartNow({ date: today, start: now, templateId: szablon ?? undefined });
                }}
              >
                Rozpocznij teraz
              </Button>
            )}
            <Button variant="primary" disabled={!dzien || zle || zapis} onClick={() => void zapisz()}>
              {item ? "Zapisz zmiany" : "Zaplanuj"}
            </Button>
          </span>
        </>
      }
    >
      <div className="flex flex-col gap-1.5 text-[13px] font-medium">
        <span>Trening</span>
        <div role="radiogroup" aria-label="Trening" className="grid grid-cols-4 gap-2 max-[799px]:flex max-[799px]:flex-wrap">
          {[null, ...templates].map((t) => {
            const on = (t?.id ?? null) === (wybrany?.id ?? null);
            return (
              <button
                key={t?.id ?? "pusty"}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  setSzablon(t?.id ?? null);
                  if (t && !item) zmienOd(t.start_time.slice(0, 5));
                }}
                className={cn(
                  "flex cursor-pointer flex-col items-start gap-0.5 rounded-md border border-input bg-white px-3 py-2.5 text-left outline-none focus-visible:shadow-focus max-[799px]:h-11 max-[799px]:max-w-full max-[799px]:justify-center",
                  on && "border-primary shadow-[0_0_0_1px_var(--primary)] max-[799px]:bg-primary max-[799px]:text-white",
                )}
              >
                <b className="max-w-full truncate font-semibold">{t?.name ?? "Pusty"}</b>
                <span className="text-xs font-normal text-muted-foreground max-[799px]:hidden">
                  {t ? `${t.items.length} ćw.` : "bez ćwiczeń"}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-1.5 text-[13px] font-medium">
        <span>Dzień</span>
        <div className="flex flex-wrap items-center gap-2">
          <Segment
            ariaLabel="Dzień"
            value={wybor}
            onChange={(v) => setDzien(v === "dzis" ? today : v === "jutro" ? jutro : addDays(today, 2))}
            options={[
              { value: "dzis", label: "Dziś" },
              { value: "jutro", label: "Jutro" },
              { value: "inny", label: "Inny dzień" },
            ]}
          />
          <div className="min-w-[160px] flex-1">
            <DatePicker ariaLabel="Data treningu" value={dzien} onChange={setDzien} today={today} weekStart={weekStart} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5 text-[13px] font-medium">
          <span>Od</span>
          <TimePicker ariaLabel="Od" value={od} onChange={zmienOd} clock={clock} />
        </div>
        <div className="flex flex-col gap-1.5 text-[13px] font-medium">
          <span>Do</span>
          <TimePicker
            ariaLabel="Do"
            value={doG}
            onChange={(v) => {
              setDo(v);
              setPrzyciete(false);
              if (minuty(v) > minuty(od)) setZamiar(minuty(v) - minuty(od));
            }}
            clock={clock}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">Długość:</span>
        {CZASY.map((c) => (
          <Chip key={c} selected={dlugosc === c} onClick={() => {
              setDo(hhmm(minuty(od) + c));
              setPrzyciete(minuty(od) + c > 1439);
              setZamiar(c);
            }}>
            {c} min
          </Chip>
        ))}
      </div>
      {!zle && (
        <p className="m-0 -mt-1 text-right text-xs text-muted-foreground">
          {`Czas trwania: ${dlugosc >= 60 ? `${Math.floor(dlugosc / 60)} h${dlugosc % 60 ? ` ${dlugosc % 60} min` : ""}` : `${dlugosc} min`}`}
        </p>
      )}
      {przyciete && !zle && <p className="m-0 text-xs text-warning-foreground">Koniec przycięty do 23:59.</p>}
      {zle && (
        <p role="alert" className="m-0 text-xs text-destructive-foreground">
          Koniec musi być po początku.
        </p>
      )}
      <label className="flex cursor-pointer items-center gap-2.5">
        <Switch checked={wKalendarzu} onChange={setWKalendarzu} ariaLabel="Pokaż w kalendarzu głównym" />
        Pokaż w kalendarzu głównym jako blok
      </label>
      {!item && dzien === today && (
        <Button
          className="h-11 flex-none min-[800px]:hidden"
          onClick={() => {
            onClose();
            onStartNow({ date: today, start: now, templateId: szablon ?? undefined });
          }}
        >
          Rozpocznij teraz
        </Button>
      )}
      {item && (
        <Button
          variant="ghost"
          className="h-11 flex-none text-destructive-foreground min-[800px]:hidden"
          onClick={() => {
            onClose();
            onDelete(item);
          }}
        >
          Usuń trening
        </Button>
      )}
      <p className="m-0 text-xs leading-normal text-muted-foreground max-[799px]:hidden">
        Godzinę zmienisz później w szczegółach treningu („Zmień termin”). Zaplanowany trening rozpoczniesz w jego dniu —
        licznik czasu startuje dopiero wtedy.
      </p>
    </FormDialog>
  );
}

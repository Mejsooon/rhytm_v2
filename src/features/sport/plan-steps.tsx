"use client";

// Okno „Zaplanuj trening” w trzech krokach (CMSport PW): co → który → kiedy. Klik w kafelek prowadzi dalej, a termin
// podpowiada wolne miejsca w Kalendarzu. Zmiana zaplanowanego treningu zostaje w jednym oknie (PlanDialog).
import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { planGymSession, saveRun } from "./actions";
import { activityKinds, durationLabel } from "./activities";
import { saveActivity } from "./activity-actions";
import type { SportData } from "./load-sport";
import { DISTANCE_ERROR, estimateMinutes, formatPace, hhmm, isRunKm, parseDuration, parseHour, parseKm, sportStatus, type IsoDate, type RunKind, type SessionBefore, type SportItem } from "./model";
import { ClashNote, useDayBusy } from "./plan-busy";
import { findClash, freeTimes, minutesTo } from "./plan-times";
import { undoSession } from "./session-actions";
import { BTN, FERR, FLD, LBL, POLE, useSave, useUndoToast } from "./sport-dialog";
import { SportIcon } from "./sport-icon";
import type { PlanPrefill } from "./sport-week";
import { DayPicker, KAFELEK, KAFELEK_W, POLE_JEDNOSTKA, StepDialog, WYL } from "./steps";
import { shortDay, formatNumber } from "./week-model";

type Rodzaj = SportItem["kind"];
const RODZAJE: [Rodzaj, string, string][] = [
  ["gym", "Siłownia", "z szablonu albo bez"],
  ["run", "Bieg", "dystans i tempo"],
  ["other", "Inny sport", "tenis, rower, joga…"],
];
// Kafelek i nazwa planu
export const BIEGI: [RunKind, string, string][] = [
  ["easy", "Spokojny", "Bieg spokojny"],
  ["tempo", "Tempowy", "Bieg tempowy"],
  ["intervals", "Interwały", "Interwały"],
  ["long", "Długi", "Długi bieg"],
];

export function PlanSteps({
  prefill,
  data,
  ownSport,
  flush,
  onLogNow,
  onSaved,
  onClose,
}: {
  prefill: PlanPrefill;
  data: SportData;
  // „Twój sport” jest od razu zaznaczony
  ownSport?: string;
  // Odroczone usunięcia idą przed zapisem; false = nie udały się (komunikat już był)
  flush?: () => Promise<boolean>;
  // „Wpisz teraz”: wpis siłowni z wybranego szablonu
  onLogNow?: (templateId: string | null) => void;
  // Po udanym zapisie (przed onClose)
  onSaved?: () => void;
  onClose: () => void;
}) {
  const { today, nowMin, profile, templates } = data;
  const sporty = activityKinds(data.activityKinds);
  const [krok, setKrok] = useState(!prefill.kind ? 1 : prefill.templateId === undefined ? 2 : 3);
  const [rodzaj, setRodzaj] = useState<Rodzaj | null>(prefill.kind ?? null);
  // undefined = jeszcze nie wybrany, null = bez szablonu
  const [szablon, setSzablon] = useState<string | null | undefined>(prefill.templateId);
  const [sport, setSport] = useState(sporty.find((k) => k.name.toLowerCase() === ownSport?.toLowerCase())?.name ?? "");
  // Zawodów się nie planuje: z „Zapisz bieg” przechodzą jako spokojny bieg
  const [rodzajBiegu, setRodzajBiegu] = useState<RunKind>(BIEGI.find(([k]) => k === prefill.runKind)?.[0] ?? "easy");
  const [dystans, setDystans] = useState(prefill.distanceText ?? "8");
  const [tempo, setTempo] = useState("5:45");
  const [dzien, setDzien] = useState<IsoDate>(prefill.date && prefill.date >= today ? prefill.date : addDays(today, 1));
  // Wybrany wolny termin; null = najpóźniejszy z podpowiedzi
  const [wolny, setWolny] = useState<number | null>(null);
  // Godzina wpisana ręcznie zostaje po zmianie dnia i treningu. `min` = długość inna niż długość treningu:
  // liczba z pola „Do”, null = złe „Do”, undefined = długość treningu
  const [reczna, setReczna] = useState<{ od: string; do: string; min?: number | null } | null>(
    prefill.start ? { od: prefill.start, do: "" } : null,
  );
  const [blad, setBlad] = useState("");
  const { pending, save: wyslij } = useSave(flush);
  const undoToast = useUndoToast();

  const wybrany = templates.find((t) => t.id === szablon) ?? null;
  const km = parseKm(dystans);
  const tempoS = parseDuration(tempo);
  const minBiegu = isRunKm(km) && tempoS ? Math.max(1, Math.round((km * tempoS) / 60)) : null;
  const bladBiegu = !isRunKm(km) ? DISTANCE_ERROR : !tempoS ? "Tempo wpisz jako m:ss, np. 5:45." : "";
  const dlugoscTreningu = rodzaj === "gym" ? estimateMinutes(wybrany?.items ?? []) : rodzaj === "run" ? (minBiegu ?? 60) : 60;
  const bieg = BIEGI.find(([k]) => k === rodzajBiegu)!;
  const nazwa = rodzaj === "gym" ? (wybrany?.name ?? "Siłownia") : rodzaj === "run" ? bieg[2] : sport;

  const zajete = useDayBusy(dzien, null);
  const terminy = zajete ? freeTimes(zajete, dzien, dlugoscTreningu, { today, nowMin }) : [];
  const zPodpowiedzi = (terminy.find((t) => t.startMin === wolny) ?? terminy.at(-1))?.startMin ?? null;
  const start = reczna ? parseHour(reczna.od) : zPodpowiedzi;
  const dlugosc = reczna?.min === undefined ? dlugoscTreningu : reczna.min;
  const od = reczna ? reczna.od : start === null ? "" : hhmm(start);
  const doG = reczna?.min !== undefined ? reczna.do : start === null ? "" : hhmm((start + dlugoscTreningu) % 1440);
  const terminOk = start !== null && dlugosc !== null && dlugosc > 0;
  const kolizja = terminOk && zajete ? findClash(zajete, dzien, start, dlugosc) : undefined;

  const ostatnie = data.items
    .filter((i) => !i.planned && (i.kind === "run" ? isRunKm(i.distanceKm) : i.kind === "other" || templates.some((t) => t.id === i.templateId)))
    .reverse()
    .filter((i, n, lista) => lista.findIndex((x) => x.kind === i.kind && x.title === i.title) === n)
    .slice(0, 3);

  function idz(n: number) {
    setKrok(n);
    setBlad("");
  }
  // Wybrany trening: nowa długość i najpóźniejszy wolny termin, ale ręczna godzina zostaje
  function doTerminu() {
    setWolny(null);
    if (reczna) setReczna({ od: reczna.od, do: "" });
    idz(3);
  }
  function powtorz(i: SportItem) {
    setRodzaj(i.kind);
    if (i.kind === "gym") setSzablon(i.templateId);
    else if (i.kind === "other") setSport(i.title);
    else {
      setRodzajBiegu(BIEGI.find(([k]) => k === i.runKind)?.[0] ?? "easy");
      setDystans(String(i.distanceKm).replace(".", ","));
      if (i.durationS && i.distanceKm) setTempo(formatPace(i.durationS / i.distanceKm));
    }
    doTerminu();
  }

  function wyslijPlan(startMin: number, min: number): Promise<{ ok: true; id?: string; before?: SessionBefore } | { ok: false; message: string }> {
    const wspolne = { date: dzien, start: hhmm(startMin), difficulty: null, note: "", showInCalendar: true };
    if (rodzaj === "gym")
      return planGymSession({
        templateId: szablon ?? undefined,
        date: dzien,
        start: hhmm(startMin),
        end: hhmm((startMin + min) % 1440),
        endDate: addDays(dzien, Math.floor((startMin + min) / 1440)),
        showInCalendar: true,
      });
    if (rodzaj === "run") return saveRun({ ...wspolne, kind: rodzajBiegu, distanceKm: km, durationS: null, plannedMin: min, feeling: null });
    // Powtarzany sport mógł już zniknąć z listy
    const k = sporty.find((x) => x.name === sport) ?? { name: sport, color: data.items.find((i) => i.title === sport)?.color ?? sporty[0].color, hasDistance: false };
    return saveActivity({ ...wspolne, kind: k.name, color: k.color, hasDistance: k.hasDistance, done: false, distanceKm: null, durationS: min * 60 });
  }
  async function zapisz() {
    if (!terminOk) return;
    setBlad("");
    const w = await wyslij(() => wyslijPlan(start, dlugosc));
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    const { id, before = null } = w;
    const kiedy = `${shortDay(dzien)} · ${hhmm(start)}`;
    undoToast(
      rodzaj === "run" ? `Zaplanowano „${nazwa}” · ${formatNumber(km ?? 0)} km · ${kiedy}` : `Zaplanowano „${nazwa}” · ${kiedy}–${hhmm((start + dlugosc) % 1440)}`,
      // Plan mógł przejąć niedokończony wpis tego szablonu: `before` go przywraca zamiast usuwać
      id ? () => undoSession(id, before) : undefined,
    );
    onSaved?.();
    onClose();
  }

  // Stan okna w adresie: edytor szablonu oddaje go z powrotem razem z nowym szablonem
  const powrot = new URLSearchParams({
    miesiac: data.month,
    plan: dzien,
    ...((reczna || wolny !== null) && start !== null && { od: hhmm(start) }),
    szablon: szablon ?? "pusty",
  }).toString();

  const pokazBieg = rodzaj === "run" && krok === 2;
  return (
    <StepDialog
      kick="zaplanuj trening"
      step={krok}
      of={3}
      title={krok === 1 ? "Co planujesz?" : krok === 3 ? "Kiedy?" : rodzaj === "gym" ? "Który trening?" : rodzaj === "run" ? "Jaki bieg?" : "Jaki sport?"}
      crumbs={[
        RODZAJE.find(([k]) => k === rodzaj)?.[1] ?? "",
        rodzaj === "gym" ? (wybrany?.name ?? "Bez szablonu") : rodzaj === "run" ? `${rodzajBiegu === "long" ? bieg[2] : bieg[1]}, ${dystans.trim()} km` : sport,
      ].slice(0, krok - 1)}
      error={blad}
      pending={pending}
      onStep={idz}
      onClose={onClose}
      actions={
        <>
          {pokazBieg && (
            <Button className={cn("px-4", WYL)} aria-disabled={bladBiegu !== ""} onClick={() => bladBiegu === "" && doTerminu()}>
              Dalej
            </Button>
          )}
          {krok === 3 && rodzaj === "gym" && dzien === today && onLogNow && (
            <Button
              variant="outline"
              className={BTN}
              disabled={pending}
              onClick={() => {
                onClose();
                onLogNow(szablon ?? null);
              }}
            >
              Wpisz teraz
            </Button>
          )}
          {krok === 3 && (
            <Button className={cn("px-4", WYL)} aria-disabled={!terminOk} disabled={pending} onClick={() => void zapisz()}>
              {terminOk ? `Zaplanuj na ${shortDay(dzien)}, ${hhmm(start)}` : "Zaplanuj"}
            </Button>
          )}
        </>
      }
    >
      {krok === 1 && (
        <>
          <ToggleGroup type="single" aria-label="Rodzaj treningu" value={rodzaj ?? ""} spacing={2} className="grid w-full flex-none grid-cols-3">
            {RODZAJE.map(([k, tytul, opis]) => (
              <ToggleGroupItem
                key={k}
                value={k}
                className={cn(KAFELEK, "p-4 [&_b]:text-[15px]")}
                onClick={() => {
                  setRodzaj(k);
                  idz(2);
                }}
              >
                <SportIcon kind={k} color="#2f5fd0" size={18} className="mb-3.5 size-[38px] rounded-[8px]" />
                <b>{tytul}</b>
                <small>{opis}</small>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {ostatnie.length > 0 && (
            <>
              <span className={cn(LBL, "mt-2")}>Powtórz ostatni</span>
              <div className="flex flex-none flex-wrap gap-1.5">
                {ostatnie.map((i) => (
                  <Button key={i.key} variant="outline" className={CHIP} onClick={() => powtorz(i)}>
                    {`${i.title}${i.kind === "run" ? ` · ${formatNumber(i.distanceKm ?? 0)} km` : ""}`}
                  </Button>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {krok === 2 && rodzaj === "gym" && (
        <div className="grid flex-none grid-cols-2 gap-2">
          <ToggleGroup type="single" aria-label="Szablon treningu" value={szablon === undefined ? "" : (szablon ?? "pusty")} spacing={2} className="contents">
            {[null, ...templates].map((t) => (
              <ToggleGroupItem
                key={t?.id ?? "pusty"}
                value={t?.id ?? "pusty"}
                className={KAFELEK}
                onClick={() => {
                  setSzablon(t?.id ?? null);
                  doTerminu();
                }}
              >
                <b className="max-w-full truncate">{t?.name ?? "Bez szablonu"}</b>
                <small>{t ? `${t.items.length} ćw. · ~${estimateMinutes(t.items)} min` : "ćwiczenia wpiszesz na treningu"}</small>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {/* Sam w ostatnim wierszu zajmuje całą szerokość */}
          <Link
            href={`/sport/szablony/nowy?${new URLSearchParams({ plan: powrot })}`}
            onClick={onClose}
            className={cn(KAFELEK, "flex flex-row gap-2.5 border-dashed no-underline outline-none", templates.length % 2 === 1 && "col-span-2")}
          >
            <Plus aria-hidden="true" className="mt-0.5 size-4 flex-none text-[#52525b]" />
            <span className="flex flex-col">
              <b>Utwórz szablon</b> <small>po zapisaniu wrócisz tutaj</small>
            </span>
          </Link>
        </div>
      )}

      {krok === 2 && rodzaj === "other" && (
        <>
          <ToggleGroup type="single" aria-label="Sport" value={sport} spacing={2} className="grid w-full flex-none grid-cols-3">
            {sporty.map((k) => (
              <ToggleGroupItem
                key={k.name}
                value={k.name}
                className={KAFELEK_W}
                onClick={() => {
                  setSport(k.name);
                  doTerminu();
                }}
              >
                <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: k.color }} />
                <b>{k.name}</b>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <span className="text-xs text-muted-foreground">Brakuje sportu? Dodasz go w „Dodaj trening → Inny sport”.</span>
        </>
      )}

      {pokazBieg && (
        <>
          <ToggleGroup type="single" aria-label="Rodzaj biegu" value={rodzajBiegu} onValueChange={(v) => v && setRodzajBiegu(v as RunKind)} spacing={2} className="grid w-full flex-none grid-cols-4">
            {BIEGI.map(([k, etykieta]) => (
              <ToggleGroupItem key={k} value={k} className={KAFELEK_W}>
                <b>{etykieta}</b>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className="mt-2 grid flex-none grid-cols-3 gap-2.5">
            <label className={FLD}>
              <span className={LBL}>Dystans</span>
              <span className="relative block">
                <Input className={cn(POLE, "pr-9")} inputMode="decimal" autoComplete="off" value={dystans} aria-invalid={!isRunKm(km)} onChange={(e) => setDystans(e.target.value)} />
                <i aria-hidden="true" className={POLE_JEDNOSTKA}>
                  km
                </i>
              </span>
            </label>
            <label className={FLD}>
              <span className={LBL}>Tempo</span>
              <span className="relative block">
                <Input className={cn(POLE, "pr-11")} placeholder="m:ss" autoComplete="off" value={tempo} aria-invalid={!tempoS} onChange={(e) => setTempo(e.target.value)} />
                <i aria-hidden="true" className={POLE_JEDNOSTKA}>
                  /km
                </i>
              </span>
            </label>
            <div className={FLD}>
              <span className={LBL}>Wyjdzie</span>
              <b data-testid="wyjdzie" className="font-mono text-lg leading-9 font-semibold tabular-nums">
                {minBiegu !== null ? durationLabel(minBiegu) : "—"}
              </b>
            </div>
          </div>
          {bladBiegu && (
            <p role="alert" className={FERR}>
              {bladBiegu}
            </p>
          )}
        </>
      )}

      {krok === 3 && (
        <>
          <DayPicker
            value={dzien}
            onChange={(d) => {
              setDzien(d);
              setWolny(null);
            }}
            today={today}
            weekStart={profile.weekStart}
            past={false}
            items={data.items.filter((i) => i.planned && sportStatus(i, { today, nowMin }) !== "missed")}
          />
          <span className={LBL}>Wolne w Kalendarzu</span>
          {terminy.length > 0 ? (
            <ToggleGroup type="single" aria-label="Godzina" value={reczna ? "" : String(zPodpowiedzi)} spacing={2} className="grid w-full flex-none grid-cols-3">
              {terminy.map((t) => (
                <ToggleGroupItem
                  key={t.label}
                  value={String(t.startMin)}
                  className={cn(KAFELEK, "px-3 py-2.5 [&_b]:text-[15px]")}
                  onClick={() => {
                    setReczna(null);
                    setWolny(t.startMin);
                  }}
                >
                  <small>{t.label}</small>
                  <b className="font-mono tabular-nums">{`${hhmm(t.startMin)}–${hhmm(t.startMin + dlugoscTreningu)}`}</b>
                  <small>{t.until === null ? "potem wolne" : `wolne do ${hhmm(t.until)}`}</small>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          ) : (
            <span role="status" className={cn("text-[13px] text-muted-foreground", zajete === undefined && "min-h-[76px]")}>
              {zajete === undefined
                ? "Szukam wolnych godzin…"
                : zajete === null
                  ? "Nie udało się sprawdzić Kalendarza. Wpisz godzinę."
                  : "Tego dnia nie ma wolnego miejsca. Wybierz inny dzień albo wpisz godzinę."}
            </span>
          )}
          <div className="mt-0.5 flex flex-none items-center gap-2 text-[13px] text-muted-foreground">
            <span>albo wpisz</span>
            <Input
              aria-label="Od"
              className={cn(POLE, "w-[84px]")}
              placeholder="gg:mm"
              autoComplete="off"
              value={od}
              aria-invalid={reczna !== null && start === null}
              // Zmiana początku zachowuje długość
              onChange={(e) => {
                const nowe = parseHour(e.target.value);
                const min = reczna?.min;
                setReczna({ od: e.target.value, ...(min && min > 0 ? { min, do: nowe === null ? doG : hhmm((nowe + min) % 1440) } : { do: "" }) });
              }}
            />
            <span aria-hidden="true">–</span>
            <Input
              aria-label="Do"
              className={cn(POLE, "w-[84px]")}
              placeholder="gg:mm"
              autoComplete="off"
              value={doG}
              aria-invalid={reczna !== null && !terminOk}
              onChange={(e) => {
                const koniec = parseHour(e.target.value);
                setReczna({ od, do: e.target.value, min: koniec !== null && start !== null ? minutesTo(start, koniec) : null });
              }}
            />
            {terminOk && <span className="font-mono tabular-nums">{durationLabel(dlugosc)}</span>}
          </div>
          {reczna && !terminOk && (
            <p role="alert" className={FERR}>
              {start === null || dlugosc === null ? "Podaj godzinę w formacie GG:MM." : "Koniec musi być po początku."}
            </p>
          )}
          {kolizja && <ClashNote item={kolizja} />}
        </>
      )}
    </StepDialog>
  );
}

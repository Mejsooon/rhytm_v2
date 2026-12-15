"use client";

// Okno „Edytuj trening” (CMSport PD) zaplanowanej siłowni, biegu i innego sportu: wszystko w jednym oknie, bo zmienia
// się zwykle jedną rzecz. Nowy plan powstaje w krokach (PlanSteps).
// Długość biegu liczy się co do minuty z dystansu i tempa, a zmiana „Do” przelicza tempo.
import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { CHIP, RGI } from "@/features/today/move-dialog";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { planGymSession, saveRun } from "./actions";
import { activityKinds, durationLabel } from "./activities";
import { saveActivity } from "./activity-actions";
import type { SportData } from "./load-sport";
import {
  BLAD_DYSTANSU,
  estimateMinutes,
  formatPace,
  hhmm,
  isRunKm,
  parseDuration,
  parseHour,
  parseKm,
  RUN_KIND_LABEL,
  type IsoDate,
  type RunKind,
  type SessionBefore,
  type SportItem,
} from "./model";
import { ClashNote, useDayBusy } from "./plan-busy";
import { BIEGI } from "./plan-steps";
import { findClash, minutesTo } from "./plan-times";
import { undoRunResult } from "./run-result-dialog";
import { undoSession } from "./session-actions";
import { DateField, FERR, FLD, LBL, POLE, SEG, SportDialog, useSave, useUndoToast } from "./sport-dialog";
import type { PlanPrefill } from "./sport-week";
import { dataKrotko } from "./week-model";

// Minuty biegu z dystansu i tempa „5:45”; złe wartości -> null
function minutyBiegu(km: string, tempo: string): number | null {
  const k = parseKm(km);
  const t = parseDuration(tempo);
  return isRunKm(k) && t ? Math.max(1, Math.round((k * t) / 60)) : null;
}

export function PlanDialog({
  prefill,
  data,
  flush,
  onDelete,
  onClose,
}: {
  // Zmieniany trening i termin po powrocie z edytora szablonu
  prefill: PlanPrefill & { item: SportItem };
  data: SportData;
  // Odroczone usunięcia idą przed zapisem; false = nie udały się (komunikat już był)
  flush?: () => Promise<boolean>;
  onDelete?: (item: SportItem) => void;
  onClose: () => void;
}) {
  const { today, profile, templates } = data;
  const jutro = addDays(today, 1);
  const { item } = prefill;
  const rodzaj = item.kind;
  const sporty = activityKinds(data.activityKinds);
  const dlugoscSzablonu = (id: string | null) => estimateMinutes(templates.find((t) => t.id === id)?.items ?? []);

  const [szablon, setSzablon] = useState<string | null>(prefill.templateId !== undefined ? prefill.templateId : item.templateId);
  const [rodzajBiegu, setRodzajBiegu] = useState<RunKind>(item.runKind ?? "easy");
  const [dystans, setDystans] = useState(item.distanceKm === null ? "" : String(item.distanceKm).replace(".", ","));
  const [tempo, setTempo] = useState(item.distanceKm && item.endLocal !== null ? formatPace((item.durationMin * 60) / item.distanceKm) : "5:45");
  const [sport, setSport] = useState(item.title);
  const [dzien, setDzien] = useState<IsoDate>(prefill.date && prefill.date >= today ? prefill.date : item.date);

  const start0 = parseHour(prefill.start ?? "") ?? item.startMin;
  // Powrót z nowego szablonu: długość zostaje ta, którą miał plan
  const koniec0 = parseHour(prefill.end ?? "");
  // Długość jest źródłem „Do”: wyliczona może przejść przez północ, ręcznie wpisane „Do” też (minutesTo)
  const [dlugosc, setDlugosc] = useState<number | null>(
    koniec0 !== null ? (koniec0 - start0 + 1440) % 1440 : item.durationMin,
  );
  // Długość wybrana przez użytkownika; bez wyboru serwer zostawia dotychczasową
  const [nowaDlugosc, setNowaDlugosc] = useState(false);
  const [od, setOd] = useState(hhmm(start0));
  const [doG, setDo] = useState(hhmm((start0 + (dlugosc ?? 60)) % 1440));

  const start = parseHour(od);
  const terminOk = start !== null && dlugosc !== null && dlugosc > 0;
  const km = parseKm(dystans);
  const planujeBieg = rodzaj === "run";
  // Starszy plan bez dystansu zostaje bez niego, dopóki ktoś go nie wpisze
  const bezDystansu = item.distanceKm === null && dystans.trim() === "";
  const dobryKm = isRunKm(km) || (km !== null && km === item.distanceKm);
  const zleTempo = !parseDuration(tempo);
  const bladBiegu = !planujeBieg || bezDystansu ? "" : !dobryKm ? BLAD_DYSTANSU : zleTempo ? "Tempo wpisz jako m:ss, np. 5:45." : "";

  function ustawDlugosc(min: number | null) {
    if (min === null) return;
    setDlugosc(min);
    if (start !== null) setDo(hhmm((start + min) % 1440));
  }
  // Długość wybrana albo wpisana w „Do” zmienia tempo biegu
  function przeliczTempo(min: number) {
    if (planujeBieg && isRunKm(km)) setTempo(formatPace((min * 60) / km));
  }
  function zmienBieg(noweKm: string, noweTempo: string) {
    setDystans(noweKm);
    setTempo(noweTempo);
    setBlad(null);
    setNowaDlugosc(true);
    ustawDlugosc(minutyBiegu(noweKm, noweTempo));
  }

  // Błąd wczytania = brak ostrzeżenia
  const zajete = useDayBusy(dzien, item.key);
  const kolizja = terminOk && zajete ? findClash(zajete, dzien, start, dlugosc) : undefined;

  const [blad, setBlad] = useState<{ bieg: boolean; message: string } | null>(null);
  const { pending, zapisz: wyslij } = useSave(flush);
  const undoToast = useUndoToast();

  async function zapiszPlan(
    startMin: number,
    min: number,
  ): Promise<{ ok: true; id?: string; before: SessionBefore } | { ok: false; message: string; field?: string }> {
    const koniec = { end: hhmm((startMin + min) % 1440), endDate: addDays(dzien, Math.floor((startMin + min) / 1440)) };
    if (rodzaj === "gym")
      return planGymSession({
        sessionId: item.sessionId ?? undefined,
        // Przy zmianie terminu sesja zostaje przy dotychczasowym szablonie, a nowy idzie osobno
        templateId: item.templateId ?? undefined,
        ...(szablon !== item.templateId ? { newTemplateId: szablon } : {}),
        // Wystąpienie szablonu bez sesji: dzień planu z klucza t:{szablon}:{dzień}
        originalDate: !item.sessionId ? item.key.slice(-10) : undefined,
        date: dzien,
        start: hhmm(startMin),
        ...koniec,
        showInCalendar: item.showInCalendar,
      });
    // Bez wyboru długości starszy plan bez końca nie dostaje zmyślonego (null = serwer zostawia dotychczasową)
    const dlugoscPlanu = item.endLocal === null && !nowaDlugosc ? null : min;
    const wspolne = {
      ...(item.sessionId && { id: item.sessionId }),
      date: dzien,
      start: hhmm(startMin),
      difficulty: item.difficulty,
      note: item.note ?? "",
      showInCalendar: item.showInCalendar,
    };
    if (rodzaj === "run") {
      const w = await saveRun({ ...wspolne, kind: rodzajBiegu, distanceKm: km, durationS: null, plannedMin: dlugoscPlanu, feeling: item.feeling });
      return w.ok ? { ...w, before: null } : w;
    }
    const tenSam = item.title === sport;
    const k = sporty.find((x) => x.name === sport) ?? { name: sport, color: item.color ?? sporty[0].color, hasDistance: item.distanceKm !== null };
    const w = await saveActivity({
      ...wspolne,
      kind: k.name,
      color: k.color,
      hasDistance: k.hasDistance,
      done: false,
      distanceKm: tenSam ? item.distanceKm : null,
      durationS: dlugoscPlanu === null ? null : dlugoscPlanu * 60,
    });
    return w.ok ? { ...w, before: null } : w;
  }

  // „Cofnij” edycji: bieg i inny sport zapisują się jeszcze raz z danymi sprzed zmiany
  async function przywroc(i: SportItem): Promise<ActionResult> {
    if (i.kind === "run") return undoRunResult(i);
    const w = await saveActivity({
      id: i.sessionId ?? "",
      kind: i.title,
      color: i.color ?? sporty[0].color,
      hasDistance: i.distanceKm !== null || (sporty.find((k) => k.name === i.title)?.hasDistance ?? false),
      done: false,
      date: i.date,
      start: hhmm(i.startMin),
      durationS: i.endLocal !== null ? i.durationMin * 60 : null,
      distanceKm: i.distanceKm,
      difficulty: i.difficulty,
      note: i.note ?? "",
      showInCalendar: i.showInCalendar,
    });
    if (!w.ok || !i.sessionId) return w;
    return undoSession(i.sessionId, {
      startLocal: i.startLocal ?? `${i.date}T${hhmm(i.startMin)}:00`,
      endLocal: i.endLocal,
      showInCalendar: i.showInCalendar,
      skippedAt: i.skippedAt ?? null,
      skipReason: i.skipReason,
    });
  }

  async function zapisz() {
    if (!terminOk || bladBiegu) return;
    setBlad(null);
    const w = await wyslij(() => zapiszPlan(start, dlugosc));
    if (!w) return;
    if (!w.ok) return setBlad({ bieg: w.field === "distanceKm", message: w.message });
    const { id, before } = w;
    const kiedy = `${dataKrotko(dzien)} · ${hhmm(start)}`;
    const koniec = `–${hhmm((start + dlugosc) % 1440)}`;
    const bieg = BIEGI.find(([k]) => k === rodzajBiegu)?.[2] ?? RUN_KIND_LABEL[rodzajBiegu];
    // Trening bez szablonu ma własny tytuł, dopóki nie wybrano innego szablonu
    const bezZmian = rodzaj === "gym" ? szablon === item.templateId : rodzaj === "run" ? rodzajBiegu === item.runKind : sport === item.title;
    const nazwa = bezZmian ? item.title : rodzaj === "gym" ? (templates.find((t) => t.id === szablon)?.name ?? "Siłownia") : rodzaj === "run" ? bieg : sport;
    undoToast(
      `Zapisano „${nazwa}” · ${kiedy}${item.endLocal === null && item.sessionId && !nowaDlugosc ? "" : koniec}`,
      // Zmiany szablonu nie da się bezpiecznie cofnąć: podmieniła ćwiczenia i dzień planu
      !id || (rodzaj === "gym" && szablon !== item.templateId) ? undefined : rodzaj !== "gym" ? () => przywroc(item) : () => undoSession(id, before),
    );
    onClose();
  }

  // Stan okna w adresie: edytor szablonu oddaje go z powrotem razem z nowym szablonem
  const powrot = new URLSearchParams({
    miesiac: data.month,
    plan: dzien,
    ...(start !== null && { od: hhmm(start) }),
    ...(terminOk && { do: hhmm((start + dlugosc) % 1440) }),
    szablon: szablon ?? "pusty",
    trening: item.key,
  }).toString();

  return (
    <SportDialog
      title="Edytuj trening"
      description={`${item.title} · zaplanowany na ${dataKrotko(item.date)} · ${hhmm(item.startMin)}${item.sessionId && item.endLocal === null ? "" : `–${hhmm((item.startMin + item.durationMin) % 1440)}`}`}
      onClose={onClose}
      pending={pending}
      info={
        <>
          {onDelete && (
            <Button
              variant="ghost"
              className="mr-auto px-4 text-[#b42318] hover:text-[#b42318]"
              disabled={pending}
              onClick={() => {
                onClose();
                onDelete(item);
              }}
            >
              Usuń trening
            </Button>
          )}
          {blad && !blad.bieg && (
            <p role="alert" className={cn(FERR, "mr-auto max-w-[260px]")}>
              {blad.message}
            </p>
          )}
        </>
      }
      actions={
        <Button className="px-4" disabled={pending || !terminOk || bladBiegu !== ""} onClick={() => void zapisz()}>
          Zapisz zmiany
        </Button>
      }
    >
      {planujeBieg && (
        <>
          <span className={LBL}>Bieg</span>
          <ToggleGroup
            type="single"
            aria-label="Rodzaj biegu"
            value={rodzajBiegu}
            onValueChange={(v) => v && setRodzajBiegu(v as RunKind)}
            spacing={1.5}
            className="flex-wrap"
          >
            {[...BIEGI, ...(item.runKind === "race" ? ([["race", "Zawody"]] as const) : [])].map(([k, etykieta]) => (
              <ToggleGroupItem key={k} value={k} className={CHIP}>
                {etykieta}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className="mt-1.5 grid flex-none grid-cols-3 gap-2.5">
            <label className={FLD}>
              <span className={LBL}>Dystans</span>
              <span className="relative block">
                <Input
                  className={cn(POLE, "pr-9")}
                  inputMode="decimal"
                  autoComplete="off"
                  value={dystans}
                  aria-invalid={(!dobryKm && !bezDystansu) || Boolean(blad?.bieg)}
                  onChange={(e) => zmienBieg(e.target.value, tempo)}
                />
                <i aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground not-italic">
                  km
                </i>
              </span>
            </label>
            <label className={FLD}>
              <span className={LBL}>Tempo docelowe</span>
              <span className="relative block">
                <Input
                  className={cn(POLE, "pr-11")}
                  placeholder="m:ss"
                  autoComplete="off"
                  value={tempo}
                  aria-invalid={zleTempo}
                  onChange={(e) => zmienBieg(dystans, e.target.value)}
                />
                <i aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground not-italic">
                  /km
                </i>
              </span>
            </label>
            <div className={FLD}>
              <span className={LBL}>Szacowany czas</span>
              <b data-testid="szacowany-czas" className="font-mono text-lg leading-9 font-semibold tabular-nums">
                {!bladBiegu && terminOk ? durationLabel(dlugosc) : "—"}
              </b>
            </div>
          </div>
          {(bladBiegu || blad?.bieg) && (
            <p role="alert" className={FERR}>
              {bladBiegu || blad?.message}
            </p>
          )}
        </>
      )}

      {rodzaj === "other" && (
        <>
          <span className={LBL}>Sport</span>
          <ToggleGroup type="single" aria-label="Sport" value={sport} onValueChange={(v) => v && setSport(v)} spacing={1.5} className="flex-wrap">
            {[...new Set([...sporty.map((k) => k.name), sport])].map((n) => (
              <ToggleGroupItem key={n} value={n} className={CHIP}>
                {n}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <span className="text-xs text-muted-foreground">Brakuje sportu? Dodasz go w „Dodaj trening → Inny sport”.</span>
        </>
      )}

      {rodzaj === "gym" && (
        <>
          <span className={LBL}>Szablon</span>
          <RadioGroup
            aria-label="Szablon treningu"
            value={szablon ?? "pusty"}
            onValueChange={(v) => {
              const id = v === "pusty" ? null : v;
              setSzablon(id);
              setBlad(null);
              ustawDlugosc(dlugoscSzablonu(id));
            }}
            className="flex-none grid-cols-2 gap-2"
          >
            {[null, ...templates].map((t) => (
              <label key={t?.id ?? "pusty"} className={cn(RGI, "gap-3 has-data-[state=checked]:bg-[#fafafa]")}>
                {/* .rd: zielony pierścień zamiast kropki */}
                <RadioGroupItem
                  value={t?.id ?? "pusty"}
                  className="mt-0.5 border-[1.5px] shadow-none data-[state=checked]:border-[5px] data-[state=checked]:border-[#3f7350] [&_svg]:hidden"
                />
                <span className="min-w-0">
                  <b className="block truncate text-sm font-medium">{t?.name ?? "Pusty"}</b>{" "}
                  <small className="mt-px block text-xs leading-4 text-muted-foreground">
                    {t ? `${t.items.length} ćw. · ~${estimateMinutes(t.items)} min` : "bez ćwiczeń"}
                  </small>
                </span>
              </label>
            ))}
            {/* .opt.nt: sam w ostatnim wierszu zajmuje całą szerokość */}
            <Link
              href={`/sport/szablony/nowy?${new URLSearchParams({ plan: powrot })}`}
              onClick={onClose}
              className={cn(RGI, "gap-3 border-dashed text-[#18181b] no-underline outline-none focus-visible:shadow-focus", templates.length % 2 === 1 && "col-span-2")}
            >
              <Plus aria-hidden="true" className="mt-0.5 size-4 flex-none text-[#52525b]" />
              <span>
                <b className="block text-sm font-medium">Utwórz szablon</b>{" "}
                <small className="mt-px block text-xs leading-4 text-muted-foreground">po zapisaniu wrócisz do planu</small>
              </span>
            </Link>
          </RadioGroup>
        </>
      )}

      <span className={cn(LBL, "mt-1.5")}>Dzień</span>
      <div className="flex flex-none flex-wrap items-center gap-2.5">
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label="Dzień"
          value={dzien === today ? "dzis" : dzien === jutro ? "jutro" : "inny"}
          onValueChange={(v) => {
            if (!v) return;
            setDzien(v === "dzis" ? today : v === "jutro" ? jutro : item.date > jutro ? item.date : addDays(today, 2));
          }}
        >
          <ToggleGroupItem value="dzis" className={SEG}>
            Dziś
          </ToggleGroupItem>
          <ToggleGroupItem value="jutro" className={SEG}>
            Jutro
          </ToggleGroupItem>
          <ToggleGroupItem value="inny" className={SEG}>
            Inny dzień
          </ToggleGroupItem>
        </ToggleGroup>
        <DateField
          value={dzien}
          onChange={setDzien}
          today={today}
          weekStart={profile.weekStart}
          min={today}
          shortcuts={[
            { label: "Dziś", date: today },
            { label: "Jutro", date: jutro },
          ]}
        />
      </div>

      <div className="mt-1.5 grid flex-none grid-cols-[104px_104px_1fr] items-end gap-2.5">
        <label className={FLD}>
          <span className={LBL}>Od</span>
          <Input
            className={POLE}
            placeholder="gg:mm"
            autoComplete="off"
            value={od}
            aria-invalid={start === null}
            onChange={(e) => {
              setOd(e.target.value);
              const min = parseHour(e.target.value);
              if (min === null) return;
              // Zmiana początku zachowuje długość; gdy nie było poprawnej, liczy ją od wpisanego „Do”
              if (dlugosc !== null && dlugosc > 0) return setDo(hhmm((min + dlugosc) % 1440));
              const koniec = parseHour(doG);
              const nowa = koniec !== null ? minutesTo(min, koniec) : null;
              setDlugosc(nowa);
              if (nowa !== null && nowa > 0) przeliczTempo(nowa);
            }}
          />
        </label>
        <label className={FLD}>
          <span className={LBL}>Do</span>
          <Input
            className={POLE}
            placeholder="gg:mm"
            autoComplete="off"
            value={doG}
            aria-invalid={!terminOk}
            onChange={(e) => {
              setDo(e.target.value);
              setNowaDlugosc(true);
              const koniec = parseHour(e.target.value);
              const min = koniec !== null && start !== null ? minutesTo(start, koniec) : null;
              setDlugosc(min);
              if (min !== null && min > 0) przeliczTempo(min);
            }}
          />
        </label>
        {terminOk && <span className="font-mono text-[13px] leading-9 text-muted-foreground tabular-nums">{durationLabel(dlugosc)}</span>}
      </div>
      {!terminOk && (
        <p role="alert" className={FERR}>
          {start === null || dlugosc === null ? "Podaj godzinę w formacie GG:MM." : "Koniec musi być po początku."}
        </p>
      )}
      {kolizja && <ClashNote item={kolizja} />}
    </SportDialog>
  );
}

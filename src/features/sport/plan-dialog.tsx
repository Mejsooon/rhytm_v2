"use client";

// Okno „Zaplanuj trening” (CMGymPlan) i „Edytuj trening” (CMGymPlanEdit) dla siłowni, biegu i innego sportu.
// Długość biegu liczy się co do minuty z dystansu i tempa, a zmiana „Do” przelicza tempo.
import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { loadMoveBusy } from "@/features/calendar/actions";
import { addDays } from "@/features/calendar/view-range";
import { CHIP, RGI } from "@/features/today/move-dialog";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { planGymSession, saveRun } from "./actions";
import { activityKinds } from "./activities";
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
import { undoRunResult } from "./run-result-dialog";
import { undoSession } from "./session-actions";
import { BTN, DateField, FERR, FLD, LBL, POLE, SEG, SportDialog, SwitchRow, useSave, useUndoToast } from "./sport-dialog";
import type { PlanPrefill } from "./sport-week";
import { dataKrotko, liczba, ownSport } from "./week-model";

// Chipy biegu i nazwy w toaście
const BIEGI: [RunKind, string, string][] = [
  ["easy", "Spokojny", "Bieg spokojny"],
  ["tempo", "Tempowy", "Bieg tempowy"],
  ["intervals", "Interwały", "Interwały"],
  ["long", "Długi", "Długi bieg"],
];
const CZASY = [45, 60, 75, 90];

// 60 -> „1 h”, 65 -> „1 h 5 min”
const dlugoscTekst = (min: number) => [min >= 60 && `${Math.floor(min / 60)} h`, min % 60 > 0 && `${min % 60} min`].filter(Boolean).join(" ");
// Minuty biegu z dystansu i tempa „5:45”; złe wartości -> null
function minutyBiegu(km: string, tempo: string): number | null {
  const k = parseKm(km);
  const t = parseDuration(tempo);
  return isRunKm(k) && t ? Math.max(1, Math.round((k * t) / 60)) : null;
}

export function PlanDialog({
  mode,
  prefill,
  data,
  flush,
  onLogNow,
  onDelete,
  onClose,
}: {
  // "edit" = zmiana zaplanowanego `prefill.item`
  mode: "new" | "edit";
  prefill: PlanPrefill;
  data: SportData;
  // Odroczone usunięcia idą przed zapisem; false = nie udały się (komunikat już był)
  flush?: () => Promise<boolean>;
  // „Wpisz trening teraz”: wpis siłowni z wybranego szablonu
  onLogNow?: (templateId: string | null) => void;
  onDelete?: (item: SportItem) => void;
  onClose: () => void;
}) {
  const { today, profile, templates } = data;
  const jutro = addDays(today, 1);
  const item = mode === "edit" ? (prefill.item ?? null) : null;
  const sporty = activityKinds(data.activityKinds);
  const wlasny = ownSport(profile.tracked)?.name.toLowerCase();
  const dlugoscSzablonu = (id: string | null) => estimateMinutes(templates.find((t) => t.id === id)?.items ?? []);

  const [rodzaj, setRodzaj] = useState(item?.kind ?? prefill.kind);
  const [szablon, setSzablon] = useState<string | null>(prefill.templateId !== undefined ? prefill.templateId : item ? item.templateId : (templates[0]?.id ?? null));
  const [rodzajBiegu, setRodzajBiegu] = useState<RunKind>(item?.runKind ?? "easy");
  const [dystans, setDystans] = useState(item?.kind === "run" ? (item.distanceKm === null ? "" : String(item.distanceKm).replace(".", ",")) : "8");
  const [tempo, setTempo] = useState(item?.distanceKm && item.endLocal !== null ? formatPace((item.durationMin * 60) / item.distanceKm) : "5:45");
  const [sport, setSport] = useState(item?.kind === "other" ? item.title : (sporty.find((k) => k.name.toLowerCase() === wlasny) ?? sporty[0]).name);
  const [dzien, setDzien] = useState<IsoDate>((prefill.date && prefill.date >= today ? prefill.date : item?.date) ?? jutro);
  const [wKalendarzu, setWKalendarzu] = useState(prefill.showInCalendar ?? item?.showInCalendar ?? true);

  const start0 = parseHour(prefill.start ?? "") ?? item?.startMin ?? parseHour(templates.find((t) => t.id === prefill.templateId)?.start_time.slice(0, 5) ?? "") ?? 1050;
  // Powrót z nowego szablonu: długość zostaje ta, którą miał plan
  const koniec0 = parseHour(prefill.end ?? "");
  // Długość jest źródłem „Do”: wyliczona może przejść przez północ, a ręcznie wpisane „Do” liczy się tego samego dnia
  const [dlugosc, setDlugosc] = useState<number | null>(
    koniec0 !== null ? (koniec0 - start0 + 1440) % 1440 : item ? item.durationMin : rodzaj === "gym" ? dlugoscSzablonu(szablon) : rodzaj === "run" ? minutyBiegu(dystans, tempo) : 60,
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
  const bezDystansu = item?.kind === "run" && item.distanceKm === null && dystans.trim() === "";
  const dobryKm = isRunKm(km) || (km !== null && km === item?.distanceKm);
  const zleTempo = !parseDuration(tempo);
  const bladBiegu = !planujeBieg || bezDystansu ? "" : !dobryKm ? BLAD_DYSTANSU : zleTempo ? "Tempo wpisz jako m:ss, np. 5:45." : "";
  const wybrany = templates.find((t) => t.id === szablon) ?? null;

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

  // Zajęte terminy wybranego dnia; błąd wczytania = brak ostrzeżenia
  const kluczTreningu = item?.key ?? null;
  const [zajete, setZajete] = useState<{ day: IsoDate; startMin: number; endMin: number; title: string }[]>([]);
  useEffect(() => {
    let aktywne = true;
    loadMoveBusy(kluczTreningu, dzien)
      .then((w) => aktywne && setZajete(w.ok ? w.busy : []))
      .catch(() => aktywne && setZajete([]));
    return () => {
      aktywne = false;
    };
  }, [kluczTreningu, dzien]);
  const kolizja = terminOk
    ? zajete.find((b) => {
        // Blok z sąsiedniego dnia, liczony od północy dnia treningu
        const przesuniecie = (Date.parse(b.day) - Date.parse(dzien)) / 60000;
        return b.startMin + przesuniecie < start + dlugosc && b.endMin + przesuniecie > start;
      })
    : undefined;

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
        sessionId: item?.sessionId ?? undefined,
        // Przy zmianie terminu sesja zostaje przy dotychczasowym szablonie, a nowy idzie osobno
        templateId: (item ? item.templateId : szablon) ?? undefined,
        ...(item && szablon !== item.templateId ? { newTemplateId: szablon } : {}),
        // Wystąpienie szablonu bez sesji: dzień planu z klucza t:{szablon}:{dzień}
        originalDate: item && !item.sessionId ? item.key.slice(-10) : undefined,
        date: dzien,
        start: hhmm(startMin),
        ...koniec,
        showInCalendar: wKalendarzu,
      });
    // Bez wyboru długości starszy plan bez końca nie dostaje zmyślonego (null = serwer zostawia dotychczasową)
    const dlugoscPlanu = item && item.endLocal === null && !nowaDlugosc ? null : min;
    const wspolne = {
      ...(item?.sessionId && { id: item.sessionId }),
      date: dzien,
      start: hhmm(startMin),
      difficulty: item?.difficulty ?? null,
      note: item?.note ?? "",
      showInCalendar: wKalendarzu,
    };
    if (rodzaj === "run") {
      const w = await saveRun({ ...wspolne, kind: rodzajBiegu, distanceKm: km, durationS: null, plannedMin: dlugoscPlanu, feeling: item?.feeling ?? null });
      return w.ok ? { ...w, before: null } : w;
    }
    const tenSam = item?.title === sport;
    const k = sporty.find((x) => x.name === sport) ?? { name: sport, color: item?.color ?? sporty[0].color, hasDistance: item?.distanceKm != null };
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
    const bezZmian = item && (rodzaj === "gym" ? szablon === item.templateId : rodzaj === "run" ? rodzajBiegu === item.runKind : sport === item.title);
    const nazwa = bezZmian ? item.title : rodzaj === "gym" ? (wybrany?.name ?? "Siłownia") : rodzaj === "run" ? bieg : sport;
    undoToast(
      item
        ? `Zapisano „${nazwa}” · ${kiedy}${item.endLocal === null && item.sessionId && !nowaDlugosc ? "" : koniec}`
        : rodzaj === "run"
          ? `Zaplanowano „${nazwa}” · ${liczba(km ?? 0)} km · ${kiedy}`
          : `Zaplanowano „${nazwa}” · ${kiedy}${koniec}`,
      // Zmiany szablonu nie da się bezpiecznie cofnąć: podmieniła ćwiczenia i dzień planu
      !id || (rodzaj === "gym" && item && szablon !== item.templateId) ? undefined : item && rodzaj !== "gym" ? () => przywroc(item) : () => undoSession(id, before),
    );
    onClose();
  }

  // Stan okna w adresie: edytor szablonu oddaje go z powrotem razem z nowym szablonem
  const powrot = new URLSearchParams({
    miesiac: data.month,
    plan: dzien,
    ...(start !== null && { od: hhmm(start) }),
    ...(terminOk && { do: hhmm((start + dlugosc) % 1440) }),
    ...(!wKalendarzu && { blok: "0" }),
    szablon: szablon ?? "pusty",
    ...(item && { trening: item.key }),
  }).toString();

  return (
    <SportDialog
      title={item ? "Edytuj trening" : "Zaplanuj trening"}
      description={
        item
          ? `${item.title} · zaplanowany na ${dataKrotko(item.date)} · ${hhmm(item.startMin)}${item.sessionId && item.endLocal === null ? "" : `–${hhmm((item.startMin + item.durationMin) % 1440)}`}`
          : "Trening pojawi się w kalendarzu sportu i, jeśli chcesz, w kalendarzu głównym."
      }
      onClose={onClose}
      pending={pending}
      info={
        <>
          {item && onDelete && (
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
        <>
          {!item && onLogNow && rodzaj === "gym" && dzien === today && (
            <Button
              variant="outline"
              className={BTN}
              disabled={pending}
              onClick={() => {
                onClose();
                onLogNow(szablon);
              }}
            >
              Wpisz trening teraz
            </Button>
          )}
          <Button className="px-4" disabled={pending || !terminOk || bladBiegu !== ""} onClick={() => void zapisz()}>
            {item ? "Zapisz zmiany" : "Zaplanuj"}
          </Button>
        </>
      }
    >
      {!item && (
        <>
          <span className={LBL}>Rodzaj treningu</span>
          <ToggleGroup
            type="single"
            variant="outline"
            aria-label="Rodzaj treningu"
            value={rodzaj}
            onValueChange={(v) => {
              if (!v) return;
              setRodzaj(v as SportItem["kind"]);
              setBlad(null);
              ustawDlugosc(v === "gym" ? dlugoscSzablonu(szablon) : v === "run" ? minutyBiegu(dystans, tempo) : 60);
            }}
            className="mb-1.5 flex-none"
          >
            <ToggleGroupItem value="gym" className={SEG}>
              Siłownia
            </ToggleGroupItem>
            <ToggleGroupItem value="run" className={SEG}>
              Bieg
            </ToggleGroupItem>
            <ToggleGroupItem value="other" className={SEG}>
              Inny sport
            </ToggleGroupItem>
          </ToggleGroup>
        </>
      )}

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
            {[...BIEGI, ...(item?.runKind === "race" ? ([["race", "Zawody"]] as const) : [])].map(([k, etykieta]) => (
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
                {!bladBiegu && terminOk ? dlugoscTekst(dlugosc) : "—"}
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
            setDzien(v === "dzis" ? today : v === "jutro" ? jutro : item && item.date > jutro ? item.date : addDays(today, 2));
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
              const nowa = koniec !== null ? koniec - min : null;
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
              const min = koniec !== null && start !== null ? koniec - start : null;
              setDlugosc(min);
              if (min !== null && min > 0) przeliczTempo(min);
            }}
          />
        </label>
        <div className={FLD}>
          <span className={LBL}>Długość</span>
          <div className="flex flex-wrap gap-1.5">
            {CZASY.map((c) => (
              <Button
                key={c}
                variant="outline"
                aria-pressed={dlugosc === c}
                className={cn(
                  CHIP,
                  "aria-pressed:border-[#18181b] aria-pressed:bg-[#18181b] aria-pressed:text-white aria-pressed:hover:bg-[#27272a] aria-pressed:hover:text-white",
                )}
                onClick={() => {
                  ustawDlugosc(c);
                  setNowaDlugosc(true);
                  przeliczTempo(c);
                }}
              >
                {`${c} min`}
              </Button>
            ))}
          </div>
        </div>
      </div>
      {terminOk ? (
        <span className="font-mono text-xs leading-4 text-muted-foreground tabular-nums">{`Czas trwania: ${dlugoscTekst(dlugosc)}`}</span>
      ) : (
        <p role="alert" className={FERR}>
          {start === null || dlugosc === null ? "Podaj godzinę w formacie GG:MM." : "Koniec musi być po początku."}
        </p>
      )}
      {kolizja && (
        <div role="status" className="flex flex-none items-start gap-2 rounded-[10px] bg-[#fdf8e4] px-3 py-2.5 text-[13px] leading-[18px] text-[#5c4605]">
          <TriangleAlert aria-hidden="true" className="mt-px size-[15px] flex-none" />
          <span>{`W Kalendarzu o tej porze jest już „${kolizja.title}” (${hhmm(kolizja.startMin)}–${hhmm(kolizja.endMin % 1440)}). Możesz zapisać mimo to.`}</span>
        </div>
      )}

      <div className="mt-1 flex-none">
        <SwitchRow
          label="Pokaż w kalendarzu głównym jako blok"
          hint="kategoria Sport · przesuniesz go też z Kalendarza"
          checked={wKalendarzu}
          onChange={setWKalendarzu}
        />
      </div>
      <p className="m-0 mt-1 text-xs leading-4 text-muted-foreground">Zaplanowany trening rozpoczniesz w jego dniu.</p>
    </SportDialog>
  );
}

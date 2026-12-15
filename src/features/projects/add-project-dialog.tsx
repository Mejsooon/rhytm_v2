"use client";

// Okno „Dodaj projekt” (CMProjects .pf-dlg): dane, kamienie z samą datą końca, stały blok i podgląd na osi czasu
import { useState } from "react";
import { Plus, X } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { LINK } from "@/features/learn/courses-side";
import { ETYKIETA } from "@/features/learn/genres-dialog";
import { plPlural } from "@/features/sport/model";
import { DateField, FERR, FLD, POLE, SEG, SportDialog, SwitchRow, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { AreaField, focusUnsavedArea, ID_NOWY_OBSZAR } from "./area-field";
import { BEZ_MIEJSCA, seriesLabel } from "./blocks-model";
import { axisPct, dm, dniOd, timelineAxis, timelineMonths, type ProjectsData } from "./model";
import { addProject, undoProject } from "./project-actions";
import { milestoneStarts, type ProjectInput } from "./project-change";
import { repoOk, ZLE_REPO } from "./schemas";
import { HoursStepper, SeriesForm, useSeries } from "./series-form";

export const OPIS = "max-h-60 resize-y rounded-[6px] border-black/10 px-2.5 py-2 text-sm leading-5";
const kamieni = (n: number) => plPlural(n, "kamień", "kamienie", "kamieni");

// Start albo termin: data z „Wyczyść”, bo żadna nie jest wymagana
export function OptionalDate({
  name,
  label,
  hint,
  value,
  onChange,
  min,
  max,
  keep,
  error,
  data,
}: {
  // „Start”, „Termin”
  name: string;
  // Nazwa dla czytnika, np. „Start projektu”
  label: string;
  hint?: string;
  value: IsoDate | null;
  onChange: (d: IsoDate | null) => void;
  min?: IsoDate;
  max?: IsoDate;
  // Zapisana data sprzed `min`: po „Wyczyść” można ją wybrać z powrotem
  keep?: IsoDate | null;
  error?: string | false;
  data: ProjectsData;
}) {
  const id = `pj-${name.toLowerCase()}-blad`;
  return (
    <div className={FLD}>
      <span className="flex items-baseline justify-between gap-2">
        <span className={ETYKIETA}>
          {name}
          {hint && value === null && <span className="text-[#18181b]">{` ${hint}`}</span>}
        </span>
        {value !== null && (
          <button type="button" aria-label={`Wyczyść ${name.toLowerCase()}`} className={cn(LINK, "text-xs leading-4")} onClick={() => onChange(null)}>
            Wyczyść
          </button>
        )}
      </span>
      <DateField
        full
        label={label}
        value={value}
        onChange={onChange}
        today={data.today}
        weekStart={data.weekStart}
        min={min}
        max={max}
        keep={keep}
        shortcuts={[]}
        invalid={Boolean(error)}
        describedBy={error ? id : undefined}
        className="w-full"
      />
      {error && (
        <span id={id} role="alert" className={FERR}>
          {error}
        </span>
      )}
    </div>
  );
}

export function AddProjectDialog({
  data,
  areaId,
  onClose,
  onSaved,
}: {
  data: ProjectsData;
  // Obszar z filtra; null = „Wszystkie”
  areaId: string | null;
  onClose: () => void;
  onSaved: (p: ProjectInput) => void;
}) {
  const [nazwa, setNazwa] = useState("");
  const [obszar, setObszar] = useState(
    () => (data.areas.find((a) => a.id === (areaId ?? data.lastAreaId)) ?? data.areas.find((a) => a.name === "Własne") ?? data.areas[0])?.id ?? "",
  );
  const [nowyObszar, setNowyObszar] = useState(false);
  const [stan, setStan] = useState<"plan" | "wip">("plan");
  const [start, setStart] = useState<IsoDate | null>(data.today);
  const [termin, setTermin] = useState<IsoDate | null>(null);
  const [repo, setRepo] = useState("");
  const [opis, setOpis] = useState("");
  const [kamienie, setKamienie] = useState<{ key: number; name: string; to: IsoDate | null }[]>([{ key: 0, name: "", to: null }]);
  const seria = useSeries({ saved: null, enabled: false, planHours: 3, today: data.today });
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  const { pending, zapisz: wyslij } = useSave();
  const undoToast = useUndoToast();

  const tytul = nazwa.trim();
  // Puste wiersze nie liczą się i nie przeszkadzają
  const wiersze = kamienie.map((k) => ({
    ...k,
    name: k.name.trim(),
    zly:
      k.name.trim() === "" && k.to === null
        ? null
        : k.name.trim() === ""
          ? ("nazwa" as const)
          : k.to === null
            ? ("brak" as const)
            : (start !== null && k.to < start) || (termin !== null && k.to > termin)
              ? ("zakres" as const)
              : null,
  }));
  const dobre = wiersze.flatMap((k) => (k.name !== "" && k.to !== null && k.zly === null ? [{ key: k.key, name: k.name, to: k.to }] : []));
  const bledy = {
    nazwa: tytul === "",
    daty: start !== null && termin !== null && termin < start,
    repo: repo.trim() !== "" && !repoOk(repo.trim()),
    kamienie: wiersze.some((k) => k.zly),
    ...seria.errors,
  };
  const zle = (pole: keyof typeof bledy) => proba && bledy[pole];
  const bladKamieni = wiersze.some((k) => k.zly === "nazwa")
    ? "Każdy kamień z datą potrzebuje nazwy."
    : wiersze.some((k) => k.zly === "brak")
      ? "Wybierz datę każdego kamienia."
      : "Kamienie muszą mieścić się między startem a terminem.";

  function przelaczObszar(v: boolean) {
    setNowyObszar(v);
    if (!v) document.getElementById(ID_NOWY_OBSZAR)?.focus();
  }
  const zmienKamien = (key: number, z: { name?: string; to?: IsoDate }) => setKamienie((l) => l.map((k) => (k.key === key ? { ...k, ...z } : k)));

  async function zapisz() {
    setProba(true);
    if (focusUnsavedArea()) return;
    if (bledy.nazwa) return document.getElementById("pj-nazwa")?.focus();
    if (bledy.daty) return document.querySelector<HTMLElement>('[aria-label^="Termin projektu"]')?.focus();
    if (bledy.repo) return document.getElementById("pj-repo")?.focus();
    const nr = wiersze.findIndex((k) => k.zly);
    if (nr >= 0) return document.querySelector<HTMLElement>(`[aria-label^="Kamień ${nr + 1} — ${wiersze[nr].zly === "nazwa" ? "nazwa" : "data: "}"]`)?.focus();
    if (bledy.dni || bledy.godzina) return seria.focusError();
    setBlad("");
    const values: ProjectInput = {
      title: tytul,
      areaId: obszar,
      status: stan,
      start,
      due: termin,
      repo: repo.trim(),
      description: opis.trim(),
      planHours: seria.hours,
      series: seria.value,
      milestones: milestoneStarts(dobre, start).map((m) => ({ id: null, ...m })),
    };
    const w = await wyslij(() => addProject(values));
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    const { undo, notice } = "undo" in w ? w : {};
    const bloki = notice ? BEZ_MIEJSCA : values.series ? ` · bloki: ${seriesLabel(values.series)}${stan === "plan" ? ", od startu" : ""}` : "";
    undoToast(`Dodano „${tytul}”${dobre.length > 0 ? ` · ${kamieni(dobre.length)}` : ""}${bloki}`, undo === undefined ? undefined : () => undoProject(undo));
    onSaved(values);
    onClose();
  }

  const os = timelineAxis(data.today);
  const pasek = start !== null && termin !== null && termin >= start ? { start, termin, left: Math.min(99, axisPct(os, start)) } : null;

  return (
    <SportDialog
      wide
      title="Dodaj projekt"
      description="Kondycję policzymy z tempa zamykania zadań i dni do terminu, czas z bloków w Kalendarzu."
      pending={pending}
      onClose={onClose}
      onEscapeKeyDown={(e) => {
        if (!nowyObszar) return;
        e.preventDefault();
        przelaczObszar(false);
      }}
      info={
        blad && (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[340px]")}>
            {blad}
          </p>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void zapisz()}>
          Dodaj projekt
        </Button>
      }
    >
      {/* Enter w każdym polu jednoliniowym zapisuje */}
      <div
        role="presentation"
        className="flex flex-none flex-col gap-3.5"
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.target instanceof HTMLInputElement) void zapisz();
        }}
      >
        <div className={FLD}>
          <label htmlFor="pj-nazwa" className={ETYKIETA}>
            Nazwa
          </label>
          <Input
            id="pj-nazwa"
            aria-label="Nazwa projektu"
            autoComplete="off"
            maxLength={120}
            placeholder="np. Projekt z sieci komputerowych"
            value={nazwa}
            aria-invalid={zle("nazwa")}
            aria-describedby={zle("nazwa") ? "pj-nazwa-blad" : undefined}
            onChange={(e) => setNazwa(e.target.value)}
            className={cn(POLE, "font-sans")}
          />
          {zle("nazwa") && (
            <span id="pj-nazwa-blad" role="alert" className={FERR}>
              Podaj nazwę projektu.
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 items-start gap-4">
          <AreaField areas={data.areas} value={obszar} onChange={setObszar} adding={nowyObszar} onAdding={przelaczObszar} />
          <div className={FLD}>
            <span className={ETYKIETA}>Stan</span>
            <ToggleGroup type="single" variant="outline" aria-label="Stan projektu" value={stan} onValueChange={(v) => v && setStan(v as "plan" | "wip")}>
              <ToggleGroupItem value="plan" className={SEG}>
                Planowany
              </ToggleGroupItem>
              <ToggleGroupItem value="wip" className={SEG}>
                W toku
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>

        <div className="grid grid-cols-2 items-start gap-4">
          <OptionalDate name="Start" label="Start projektu" value={start} onChange={setStart} data={data} />
          <OptionalDate
            name="Termin"
            label="Termin projektu"
            hint="opcjonalnie"
            value={termin}
            onChange={setTermin}
            min={data.today}
            error={zle("daty") && "Termin nie może być przed startem."}
            data={data}
          />
        </div>

        <div className={FLD}>
          <label htmlFor="pj-repo" className={ETYKIETA}>
            Repozytorium<span className="text-[#18181b]"> opcjonalnie</span>
          </label>
          <Input
            id="pj-repo"
            aria-label="Repozytorium"
            autoComplete="off"
            maxLength={500}
            placeholder="nazwa, właściciel/nazwa albo adres"
            value={repo}
            aria-invalid={zle("repo")}
            aria-describedby={zle("repo") ? "pj-repo-blad" : undefined}
            onChange={(e) => setRepo(e.target.value)}
            className={POLE}
          />
          {zle("repo") && (
            <span id="pj-repo-blad" role="alert" className={FERR}>
              {ZLE_REPO}
            </span>
          )}
        </div>

        <div className={FLD}>
          <label htmlFor="pj-opis" className={ETYKIETA}>
            Opis
          </label>
          <Textarea
            id="pj-opis"
            aria-label="Opis projektu"
            rows={2}
            maxLength={2000}
            placeholder="Jednym zdaniem: co ma powstać?"
            value={opis}
            onChange={(e) => setOpis(e.target.value)}
            className={cn(OPIS, "min-h-[58px]")}
          />
        </div>

        <div className={FLD}>
          <span className={ETYKIETA}>{`Kamienie milowe · ${dobre.length}`}</span>
          {wiersze.length > 0 && (
            <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
              {kamienie.map((k, i) => {
                const { zly } = wiersze[i];
                return (
                  <li key={k.key} className="grid grid-cols-[24px_minmax(0,1fr)_132px_32px] items-center gap-2">
                    <span aria-hidden="true" className="grid size-6 place-items-center rounded border border-black/[.07] text-[11px] text-muted-foreground tabular-nums">
                      {i + 1}
                    </span>
                    <Input
                      aria-label={`Kamień ${i + 1} — nazwa`}
                      // Wiersz z „Dodaj kamień” czeka na nazwę; pierwszy jest od otwarcia okna
                      autoFocus={k.key > 0}
                      autoComplete="off"
                      maxLength={80}
                      placeholder="Nazwa kamienia"
                      value={k.name}
                      aria-invalid={proba && zly === "nazwa"}
                      aria-describedby={proba && zly ? "pj-kamienie-blad" : undefined}
                      onChange={(e) => zmienKamien(k.key, { name: e.target.value })}
                      className={cn(POLE, "font-sans")}
                    />
                    <DateField
                      full
                      label={`Kamień ${i + 1} — data`}
                      value={k.to}
                      onChange={(to) => zmienKamien(k.key, { to })}
                      today={data.today}
                      weekStart={data.weekStart}
                      shortcuts={[]}
                      invalid={proba && (zly === "brak" || zly === "zakres")}
                      describedBy={proba && zly ? "pj-kamienie-blad" : undefined}
                    />
                    <Button variant="ghost" size="icon-sm" aria-label={`Usuń kamień ${i + 1}`} className="size-8 rounded-md" onClick={() => setKamienie(kamienie.filter((x) => x.key !== k.key))}>
                      <X aria-hidden="true" className="size-3.5" />
                    </Button>
                  </li>
                );
              })}
            </ol>
          )}
          {zle("kamienie") && (
            <span id="pj-kamienie-blad" role="alert" className={FERR}>
              {bladKamieni}
            </span>
          )}
          <Button
            size="sm"
            variant="outline"
            className="self-start border-black/10 bg-white text-[13.5px] has-[>svg]:px-3"
            onClick={() => setKamienie([...kamienie, { key: Math.max(0, ...kamienie.map((k) => k.key)) + 1, name: "", to: null }])}
          >
            <Plus aria-hidden="true" className="size-3.5" />
            Dodaj kamień
          </Button>
        </div>

        <div className={FLD}>
          <span className={ETYKIETA}>Plan czasu</span>
          <div className="flex items-center gap-3 rounded-[8px] border border-black/[.07] pr-2 [&>label]:w-auto [&>label]:flex-1 [&>label]:border-0 [&>span]:self-center">
            <SwitchRow
              label="Zaplanuj bloki w Kalendarzu"
              hint={seria.on ? "Blok cykliczny przypięty do projektu" : `Bez stałych bloków. Plan ${seria.hours} h zostaje, bloki dodasz ręcznie.`}
              checked={seria.on}
              onChange={seria.toggle}
            />
            <HoursStepper series={seria} />
          </div>
          {seria.on && <SeriesForm series={seria} tried={proba} active={stan === "wip"} start={start} due={termin} data={data} />}
        </div>

        <div className={FLD}>
          <span className={ETYKIETA}>Podgląd na osi czasu</span>
          <div className="flex flex-col gap-1.5 rounded-[8px] border border-black/[.07] bg-[#fafaf8] px-3 py-2.5">
            <div aria-hidden="true" className="relative h-3.5">
              {timelineMonths(data.today).map((m) => (
                <span
                  key={m.label}
                  className="absolute top-0 border-l border-black/[.12] pl-1 font-mono text-[11px] leading-[14px] tracking-[.06em] whitespace-nowrap text-muted-foreground uppercase"
                  style={{ left: `${m.left}%` }}
                >
                  {m.label}
                </span>
              ))}
            </div>
            <div aria-hidden="true" className="relative h-[22px] overflow-hidden">
              <span className="absolute inset-y-0 z-3 w-0 border-l border-dashed border-[#18181b]" style={{ left: `${axisPct(os, data.today, data.nowMin / 1440)}%` }} />
              {pasek && (
                <>
                  <span
                    className={cn(
                      "absolute top-1/2 -mt-1.5 h-3 rounded-full",
                      stan === "plan" ? "bg-[repeating-linear-gradient(135deg,rgba(0,0,0,.09)_0_4px,rgba(0,0,0,.035)_4px_8px)]" : "bg-[#d5e4d9]",
                    )}
                    style={{ left: `${pasek.left}%`, width: `${Math.max(1, axisPct(os, pasek.termin, 1) - pasek.left)}%` }}
                  />
                  {dobre
                    .filter((k) => k.to >= os.from && k.to <= os.to)
                    .map((k) => (
                      <span
                        key={k.key}
                        className="absolute top-1/2 z-1 -mt-1 -ml-1 size-2 rounded-[2px] border-[1.5px] border-[#71717a] bg-white"
                        style={{ left: `${axisPct(os, k.to, 0.5)}%` }}
                      />
                    ))}
                </>
              )}
            </div>
            <span className="font-mono text-[11px] leading-5 break-words text-muted-foreground">
              {pasek
                ? `${tytul || "Nowy projekt"} · ${dm(pasek.start)} → ${dm(pasek.termin)} · ${plPlural(dniOd(pasek.start, pasek.termin) + 1, "dzień", "dni", "dni")}${dobre.length > 0 ? ` · ${kamieni(dobre.length)}` : ""}`
                : "Wpisz start i termin, żeby zobaczyć pasek na osi czasu."}
            </span>
          </div>
        </div>
      </div>
    </SportDialog>
  );
}

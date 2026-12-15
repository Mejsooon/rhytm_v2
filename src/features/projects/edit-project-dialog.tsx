"use client";

// Okno „Edytuj projekt” (CMProject .dlg.wide, E): dane, stan, stały blok i kamienie od–do. Wyjście z „W toku” i zakończenie
// pytają o zadania i bloki, a zmiana stałego bloku o własne zadania, które by przepadły; oba pytania stoją nad tym oknem.
import { useState } from "react";
import { Plus, X } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays, viewRange } from "@/features/calendar/view-range";
import { ETYKIETA } from "@/features/learn/genres-dialog";
import { plPlural } from "@/features/sport/model";
import { DateField, FERR, FLD, POLE, SEG, SportDialog, SwitchRow, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { OPIS, OptionalDate } from "./add-project-dialog";
import { AreaField, focusUnsavedArea, ID_NOWY_OBSZAR } from "./area-field";
import { BEZ_MIEJSCA, czas } from "./blocks-model";
import { LeaveDialog } from "./leave-dialog";
import { condition, dm, PROJECT_STATUS, type Project, type ProjectsData, type ProjectStatus } from "./model";
import { opisZmiany } from "./portfolio-view";
import { changeProject, undoProject } from "./project-actions";
import { leaveQuestion, type LeaveChoice, type ProjectInput } from "./project-change";
import { HoursStepper, SeriesForm, useSeries } from "./series-form";

const SIATKA = "grid grid-cols-[28px_minmax(0,1fr)_124px_124px_60px_32px] items-center gap-2 border-t border-black/[.07] pr-2 pl-3 first:border-t-0";

export function EditProjectDialog({ project, data, onClose, onSaved }: { project: Project; data: ProjectsData; onClose: () => void; onSaved: (p: ProjectInput) => void }) {
  // Wersja z chwili otwarcia: pola pochodzą z niej, więc nowsza zmiana z innego okna ma odrzucić zapis
  const [p] = useState(project);
  const [nazwa, setNazwa] = useState(p.title);
  const [obszar, setObszar] = useState(p.areaId);
  const [nowyObszar, setNowyObszar] = useState(false);
  const [stan, setStan] = useState<ProjectStatus>(p.status);
  const [start, setStart] = useState(p.start);
  const [termin, setTermin] = useState(p.due);
  const [repo, setRepo] = useState(p.repo);
  const [opis, setOpis] = useState(p.description);
  const [kamienie, setKamienie] = useState<{ key: string; id: string | null; name: string; from: IsoDate; to: IsoDate }[]>(() => p.milestones.map((m) => ({ ...m, key: m.id })));
  // Przy „W toku” przełącznik pokazuje to, co jest w Kalendarzu; inaczej zapamiętany plan
  const seria = useSeries({
    // Zakończona seria po przedłużeniu terminu powstaje od nowa, z długością z planu
    saved: p.series?.ended && termin !== p.due ? { ...p.series, durationMin: undefined } : (p.series ?? p.plan),
    enabled: (p.status === "wip" ? p.series : p.plan) !== null,
    planHours: p.planHours,
    today: data.today,
    projectId: p.id,
  });
  const [zKamieniem, setZKamieniem] = useState("");
  const [pytanie, setPytanie] = useState<"done" | "hold" | "plan" | null>(null);
  // Ile własnych zadań przepadnie z Kalendarza
  const [przepadnie, setPrzepadnie] = useState(0);
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  const { pending, zapisz: wyslij } = useSave();
  const undoToast = useUndoToast();

  const tytul = nazwa.trim();
  const zlyKamien = kamienie.flatMap((k, i) => {
    const powod = k.name.trim() === "" ? "wpisz nazwę." : k.to < k.from ? "„do” jest przed „od”." : start !== null && k.from < start ? "zaczyna się przed startem projektu." : "";
    return powod ? [{ nr: i + 1, key: k.key, pole: k.name.trim() === "" ? ("nazwa" as const) : k.to < k.from ? ("do" as const) : ("od" as const), tekst: `Kamień ${i + 1}: ${powod}` }] : [];
  })[0];
  const bledy = {
    nazwa: tytul === "",
    termin: start !== null && termin !== null && termin < start,
    // Przejęte repo może zostać, jakie było
    repo: repo.trim() !== p.repo && /\s/.test(repo.trim()),
    kamienie: zlyKamien !== undefined,
    ...(stan !== "done" && seria.errors),
  };
  const zle = (pole: keyof typeof bledy) => proba && bledy[pole];

  function przelaczObszar(v: boolean) {
    setNowyObszar(v);
    if (!v) document.getElementById(ID_NOWY_OBSZAR)?.focus();
  }
  const zmienKamien = (key: string, z: { name?: string; from?: IsoDate; to?: IsoDate }) => setKamienie((l) => l.map((k) => (k.key === key ? { ...k, ...z } : k)));
  const zadanKamienia = (id: string | null) => (id === null ? 0 : project.tasks.filter((t) => t.milestoneId === id).length);

  function dodajKamien() {
    const ostatni = kamienie.at(-1);
    const from = ostatni ? addDays(ostatni.to, 1) : (start ?? data.today);
    setKamienie([...kamienie, { key: crypto.randomUUID(), id: null, name: "", from, to: addDays(from, 6) }]);
    setZKamieniem("");
  }

  function usunKamien(k: (typeof kamienie)[number]) {
    const n = zadanKamienia(k.id);
    if (n > 0) return setZKamieniem(`Kamień „${k.name.trim() || "bez nazwy"}” ma ${plPlural(n, "zadanie", "zadania", "zadań")}. Przenieś je do innego kamienia, zanim go usuniesz.`);
    setKamienie(kamienie.filter((x) => x.key !== k.key));
    setZKamieniem("");
  }

  async function wyslijZmiane(leave?: LeaveChoice, acceptLost = 0) {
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
      series: stan === "done" ? null : seria.value,
      milestones: kamienie.map((k) => ({ id: k.id, name: k.name.trim(), from: k.from, to: k.to })),
    };
    const w = await wyslij(() => changeProject(p.id, { kind: "edit", values, ...(leave && { leave }) }, p.updatedAt, acceptLost));
    if (!w) return;
    if ("confirmLost" in w && w.confirmLost) return setPrzepadnie(w.confirmLost);
    if (!w.ok) return setBlad(w.message);

    const { undo, notice } = "undo" in w ? w : {};
    const c = condition({ ...project, status: stan, start, due: termin, resumedOn: stan === "wip" && p.status !== "wip" ? data.today : p.resumedOn }, data.today);
    const tekst =
      stan !== p.status && stan !== "wip"
        ? opisZmiany({ ...project, title: tytul }, { kind: "status", to: stan, leave }, data, w, false)
        : `Zapisano projekt · ${c.key === "none" ? PROJECT_STATUS[stan] : c.label}${c.forecast && termin ? ` · prognoza ${dm(c.forecast)} · termin ${dm(termin)}` : ""}${notice ? BEZ_MIEJSCA : ""}`;
    undoToast(tekst, undo === undefined ? undefined : () => undoProject(undo));
    onSaved(values);
    onClose();
  }

  function zapisz() {
    if (pending) return;
    setProba(true);
    if (focusUnsavedArea()) return;
    if (bledy.nazwa) return document.getElementById("pj-nazwa")?.focus();
    if (bledy.dni || bledy.godzina) return seria.focusError();
    if (bledy.termin) return document.querySelector<HTMLElement>('[aria-label^="Termin projektu"]')?.focus();
    if (bledy.repo) return document.getElementById("pj-repo")?.focus();
    if (zlyKamien) {
      const nazwaPola = { nazwa: "Nazwa kamienia", od: "Początek kamienia", do: "Koniec kamienia" }[zlyKamien.pole];
      return document.querySelector<HTMLElement>(`[aria-label="${nazwaPola} ${zlyKamien.nr}"], [aria-label^="${nazwaPola} ${zlyKamien.nr}: "]`)?.focus();
    }
    if (stan !== p.status && stan !== "wip" && leaveQuestion(project, stan)) return setPytanie(stan);
    void wyslijZmiane();
  }

  // Pojedyncze bloki do końca tygodnia, poza stałym
  const reczne = project.future.filter((b) => b.origin !== "series" && b.date <= viewRange("tydzien", data.today, data.weekStart).to);
  const ileRecznych = `${plPlural(reczne.length, "blok", "bloki", "bloków")}, ${czas(reczne.reduce((a, b) => a + b.endMin - b.startMin, 0))}`;

  return (
    <SportDialog
      wide
      title="Edytuj projekt"
      description="Termin, kamienie i plan czasu przeliczają kondycję i prognozę po zapisie."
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
        <Button className="px-4" disabled={pending} onClick={zapisz}>
          Zapisz projekt
        </Button>
      }
    >
      {/* Enter w każdym polu jednoliniowym zapisuje */}
      <div
        role="presentation"
        className="flex flex-none flex-col gap-2"
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.target instanceof HTMLInputElement) zapisz();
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
            placeholder="np. rhytm v3"
            value={nazwa}
            aria-invalid={zle("nazwa")}
            aria-describedby={zle("nazwa") ? "pj-nazwa-blad" : undefined}
            onChange={(e) => setNazwa(e.target.value)}
            className={cn(POLE, "font-sans")}
          />
          {zle("nazwa") && (
            <span id="pj-nazwa-blad" role="alert" className={FERR}>
              Wpisz nazwę projektu.
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 items-start gap-4">
          <AreaField areas={data.areas} value={obszar} onChange={setObszar} adding={nowyObszar} onAdding={przelaczObszar} />
          <div className={FLD}>
            <span className={ETYKIETA}>Plan czasu</span>
            <HoursStepper series={seria} />
          </div>
        </div>

        <div className={FLD}>
          <span className={ETYKIETA}>Stan</span>
          <ToggleGroup type="single" variant="outline" aria-label="Stan projektu" value={stan} onValueChange={(v) => v && setStan(v as ProjectStatus)}>
            {(["plan", "wip", "hold", "done"] as const).map((s) => (
              <ToggleGroupItem key={s} value={s} className={SEG}>
                {PROJECT_STATUS[s]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        {stan !== "done" && (
          <div className={FLD}>
            <span className={ETYKIETA}>Bloki w Kalendarzu</span>
            <SwitchRow
              label="Stałe bloki co tydzień"
              hint={
                reczne.length > 0
                  ? `${seria.on ? "Dodatkowo do pojedynczych bloków: jeszcze" : "Pojedyncze w tym tygodniu: jeszcze"} ${ileRecznych}`
                  : seria.on
                    ? "Blok cykliczny przypięty do projektu"
                    : "Bloki dodasz ręcznie w Kalendarzu"
              }
              checked={seria.on}
              onChange={seria.toggle}
            />
            {seria.on && <SeriesForm series={seria} tried={proba} active={stan === "wip"} start={start} due={termin} data={data} />}
          </div>
        )}

        <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] items-start gap-3">
          <OptionalDate name="Start" label="Start projektu" value={start} onChange={setStart} data={data} />
          {/* Miniony termin może zostać, nowego nie da się wybrać */}
          <OptionalDate
            name="Termin"
            label="Termin projektu"
            value={termin}
            onChange={setTermin}
            min={data.today}
            keep={p.due}
            error={zle("termin") && "Termin nie może być przed startem."}
            data={data}
          />
          <div className={FLD}>
            <label htmlFor="pj-repo" className={ETYKIETA}>
              Repozytorium
            </label>
            <Input
              id="pj-repo"
              autoComplete="off"
              maxLength={500}
              placeholder="np. rhytm-v3"
              value={repo}
              aria-invalid={zle("repo")}
              aria-describedby={zle("repo") ? "pj-repo-blad" : undefined}
              onChange={(e) => setRepo(e.target.value)}
              className={cn(POLE, "font-sans")}
            />
            {zle("repo") && (
              <span id="pj-repo-blad" role="alert" className={FERR}>
                Bez spacji, np. rhytm-v3.
              </span>
            )}
          </div>
        </div>

        <div className={FLD}>
          <label htmlFor="pj-opis" className={ETYKIETA}>
            Opis
          </label>
          <Textarea
            id="pj-opis"
            aria-label="Opis projektu"
            maxLength={2000}
            placeholder="Po co jest ten projekt"
            value={opis}
            onChange={(e) => setOpis(e.target.value)}
            className={cn(OPIS, "min-h-[72px]")}
          />
        </div>

        <div className={FLD}>
          <span className={ETYKIETA}>Kamienie milowe</span>
          {kamienie.length > 0 && (
            <div className="flex flex-col overflow-hidden rounded-[8px] border border-black/[.07]">
              <div aria-hidden="true" className={cn(SIATKA, "h-8 bg-[#fafafa] font-mono text-[11px] tracking-[.07em] text-muted-foreground uppercase")}>
                <span>Nr</span>
                <span>Nazwa</span>
                <span>Od</span>
                <span>Do</span>
                <span>Zadania</span>
                <span />
              </div>
              {kamienie.map((k, i) => {
                const n = zadanKamienia(k.id);
                const zlePole = proba && zlyKamien?.key === k.key ? zlyKamien.pole : "";
                return (
                  <div key={k.key} role="group" aria-label={`Kamień ${i + 1}`} className={cn(SIATKA, "py-1.5")}>
                    <span aria-hidden="true" className="font-mono text-xs text-muted-foreground">
                      {i + 1}
                    </span>
                    <Input
                      aria-label={`Nazwa kamienia ${i + 1}`}
                      autoFocus={k.id === null}
                      autoComplete="off"
                      maxLength={80}
                      placeholder="Nazwa kamienia"
                      value={k.name}
                      aria-invalid={zlePole === "nazwa"}
                      aria-describedby={zlePole ? "pj-kamienie-blad" : undefined}
                      onChange={(e) => zmienKamien(k.key, { name: e.target.value })}
                      className={cn(POLE, "h-8 font-sans text-[13px] md:text-[13px]")}
                    />
                    {(["from", "to"] as const).map((pole) => (
                      <DateField
                        key={pole}
                        full
                        label={`${pole === "from" ? "Początek" : "Koniec"} kamienia ${i + 1}`}
                        value={k[pole]}
                        onChange={(d) => zmienKamien(k.key, { [pole]: d })}
                        today={data.today}
                        weekStart={data.weekStart}
                        shortcuts={[]}
                        invalid={zlePole === (pole === "from" ? "od" : "do")}
                        describedBy={zlePole ? "pj-kamienie-blad" : undefined}
                        className="h-8"
                      />
                    ))}
                    <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">{n > 0 ? `${n} zad.` : "pusty"}</span>
                    <Button variant="ghost" size="icon-sm" aria-label={`Usuń kamień ${i + 1}`} className="size-8 rounded-md" onClick={() => usunKamien(k)}>
                      <X aria-hidden="true" className="size-3.5" />
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
          {zKamieniem && (
            <span role="alert" className={FERR}>
              {zKamieniem}
            </span>
          )}
          {zle("kamienie") && (
            <span id="pj-kamienie-blad" role="alert" className={FERR}>
              {zlyKamien?.tekst}
            </span>
          )}
          <Button variant="ghost" size="sm" className="self-start rounded-md px-2 text-[13px] font-normal text-[#52525b] has-[>svg]:px-2" onClick={dodajKamien}>
            <Plus aria-hidden="true" className="size-3.5" />
            Dodaj kamień
          </Button>
        </div>
      </div>

      {pytanie && (
        <LeaveDialog
          project={{ ...project, title: tytul }}
          mode={pytanie}
          onCancel={() => setPytanie(null)}
          onConfirm={(wybor) => {
            setPytanie(null);
            void wyslijZmiane(wybor);
          }}
        />
      )}
      {przepadnie > 0 && (
        <SportDialog
          alert
          title="Zmienić stały blok?"
          description={`${plPlural(przepadnie, "zadanie wpisane", "zadania wpisane", "zadań wpisanych")} do tych bloków ${plPlural(przepadnie, "zniknie", "znikną", "zniknie").split(" ")[1]} z Kalendarza. Nie należą do tego projektu, więc nigdzie indziej ich nie ma.`}
          cancelLabel="Wróć"
          pending={false}
          onClose={() => setPrzepadnie(0)}
          actions={
            <Button
              className="bg-[#b42318] px-4 text-white hover:bg-[#9b1c13]"
              onClick={() => {
                setPrzepadnie(0);
                void wyslijZmiane(undefined, przepadnie);
              }}
            >
              Zmień mimo to
            </Button>
          }
        />
      )}
    </SportDialog>
  );
}

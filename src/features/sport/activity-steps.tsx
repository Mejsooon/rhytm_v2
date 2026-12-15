"use client";

// Okno „Inny sport” w trzech krokach (CMSport LG): jaki sport → kiedy i jak długo → jak było. Zapisuje tylko to, co
// już było; plan powstaje w „Zaplanuj trening”, a edycja zostaje w jednym oknie (ActivityDialog).
import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { ACTIVITY_COLORS, activityKinds, durationLabel, parseActivityTime, type ActivityKind, type ActivityKindRow } from "./activities";
import { saveActivity, saveKindColor } from "./activity-actions";
import { metKcal } from "./kcal";
import type { SportProfile } from "./load-sport";
import { hhmm, parseHour, parseKm, type IsoDate, type SportItem } from "./model";
import { deleteItems } from "./session-actions";
import { BLAD_ZAPISU, FERR, FLD, LBL, POLE, useSave, useUndoToast } from "./sport-dialog";
import { DayPicker, HowFields, KAFELEK_W, POLE_JEDNOSTKA, StepDialog, WeekAfter, WYL } from "./steps";
import { dataKrotko } from "./week-model";

const CZASY = [45, 60, 75, 90, 120];

function Kolory({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <ToggleGroup type="single" aria-label="Kolor sportu" value={value} onValueChange={(v) => v && onChange(v)} spacing={2}>
      {ACTIVITY_COLORS.map((c, i) => (
        <ToggleGroupItem
          key={c}
          value={c}
          aria-label={`Kolor ${i + 1}`}
          className="size-6 min-w-6 rounded-[6px] bg-(--c) p-0 hover:bg-(--c) data-[state=on]:bg-(--c) data-[state=on]:shadow-[0_0_0_2px_#fff,0_0_0_4px_#18181b]"
          style={{ "--c": c } as React.CSSProperties}
        />
      ))}
    </ToggleGroup>
  );
}

export function ActivitySteps({
  date,
  start,
  today,
  profile,
  kinds,
  items,
  flush,
  onClose,
}: {
  date: IsoDate;
  start: string;
  today: IsoDate;
  profile: SportProfile;
  // Własne rodzaje i zmienione kolory z bazy
  kinds: ActivityKindRow[];
  // Kropki przy dniach, w których coś już zapisano
  items: SportItem[];
  // Odroczone usunięcia idą przed zapisem; false = nie udały się (komunikat już był)
  flush?: () => Promise<boolean>;
  onClose: () => void;
}) {
  const [krok, setKrok] = useState(1);
  const [widok, setWidok] = useState<"lista" | "wlasny" | "kolory">("lista");
  // Sport dodany w tym oknie, zanim przyjdą świeże dane z serwera
  const [dodany, setDodany] = useState<ActivityKind | null>(null);
  const [kolory, setKolory] = useState<Record<string, string>>({});
  const [sport, setSport] = useState<string | null>(null);
  const [wlasny, setWlasny] = useState({ name: "", color: ACTIVITY_COLORS[0], hasDistance: false });
  const [dzien, setDzien] = useState<IsoDate>(date);
  const [godzina, setGodzina] = useState(start);
  const [czas, setCzas] = useState("1:00");
  const [km, setKm] = useState("");
  const [trudnosc, setTrudnosc] = useState<number | null>(null);
  const [notatka, setNotatka] = useState("");
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  const { pending, zapisz: wyslij } = useSave(flush);
  const undoToast = useUndoToast();

  const zapisane = activityKinds(kinds);
  const nowy = dodany && !zapisane.some((k) => k.name.toLowerCase() === dodany.name.toLowerCase()) ? [dodany] : [];
  const rodzaje = [...zapisane, ...nowy].map((k) => ({ ...k, color: kolory[k.name] ?? k.color }));
  const wybrany = rodzaje.find((k) => k.name === sport) ?? null;
  // „Zmień kolory” zaczyna od wybranego sportu
  const malowany = wybrany ?? rodzaje[0];

  const startMin = parseHour(godzina);
  const sekundy = parseActivityTime(czas);
  const dystans = wybrany?.hasDistance ? parseKm(km) : null;
  const zlyDystans = Boolean(wybrany?.hasDistance) && km.trim() !== "" && !dystans;
  const bladTerminu =
    startMin === null
      ? "Godzina startu jako gg:mm, np. 07:30."
      : sekundy === null
        ? "Czas trwania jako g:mm, np. 1:15."
        : zlyDystans
          ? "Podaj dystans w kilometrach, np. 25,5."
          : "";
  const kcal = wybrany && metKcal(wybrany.met, sekundy, profile.weightKg);

  function dodajWlasny() {
    const name = wlasny.name.trim();
    if (name === "") return;
    // Nazwa z listy to ten sam sport: zostają jego kolor i dystans
    const znany = rodzaje.find((k) => k.name.toLowerCase() === name.toLowerCase());
    if (!znany) {
      setDodany({ ...wlasny, name, met: 5 });
      // Od razu na liście, żeby dało się go też zaplanować bez zapisywania treningu
      void saveKindColor(name, wlasny.color, wlasny.hasDistance)
        .catch(() => ({ ok: false as const, message: BLAD_ZAPISU }))
        .then((w) => !w.ok && toast.error(w.message));
    }
    setSport(znany?.name ?? name);
    setWidok("lista");
    setKrok(2);
  }

  async function zmienKolor(k: ActivityKind, color: string) {
    setKolory((s) => ({ ...s, [k.name]: color }));
    const w = await saveKindColor(k.name, color).catch(() => ({ ok: false as const, message: BLAD_ZAPISU }));
    if (w.ok) return;
    setKolory((s) => ({ ...s, [k.name]: k.color }));
    toast.error(w.message);
  }

  async function zapisz() {
    setProba(true);
    if (!wybrany || startMin === null || sekundy === null || trudnosc === null) return;
    setBlad("");
    const w = await wyslij(() =>
      saveActivity({
        kind: wybrany.name,
        color: wybrany.color,
        hasDistance: wybrany.hasDistance,
        done: true,
        date: dzien,
        start: hhmm(startMin),
        durationS: sekundy,
        distanceKm: dystans,
        difficulty: trudnosc,
        note: notatka,
        showInCalendar: true,
      }),
    );
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    const { id } = w;
    undoToast(`Zapisano „${wybrany.name}” · ${dataKrotko(dzien)}`, id ? () => deleteItems({ sessionIds: [id], occurrences: [] }) : undefined);
    onClose();
  }

  const lewy = (napis: string, akcja: () => void) => (
    <Button variant="ghost" className="mr-auto px-4" onClick={akcja}>
      {napis}
    </Button>
  );
  return (
    <StepDialog
      kick="zapisz inny sport"
      step={krok}
      of={3}
      view={krok === 1 ? widok : ""}
      title={krok === 2 ? "Kiedy i jak długo?" : krok === 3 ? "Jak było?" : widok === "wlasny" ? "Własny sport" : widok === "kolory" ? "Kolory sportów" : "Jaki sport?"}
      crumbs={[sport ?? "", `${dataKrotko(dzien)}, ${godzina}${sekundy !== null ? ` · ${durationLabel(sekundy / 60)}` : ""}`].slice(0, krok - 1)}
      left={
        krok > 1
          ? undefined
          : widok === "wlasny"
            ? lewy("← Wszystkie sporty", () => setWidok("lista"))
            : lewy(widok === "kolory" ? "Gotowe" : "Zmień kolory", () => setWidok(widok === "kolory" ? "lista" : "kolory"))
      }
      error={blad}
      pending={pending}
      onStep={(n) => {
        setKrok(n);
        setWidok("lista");
        setBlad("");
      }}
      onClose={onClose}
      actions={
        krok === 3 ? (
          <Button className={cn("px-4", WYL)} aria-disabled={trudnosc === null} disabled={pending} onClick={() => void zapisz()}>
            Zapisz trening
          </Button>
        ) : krok === 2 ? (
          <Button className={cn("px-4", WYL)} aria-disabled={bladTerminu !== ""} onClick={() => bladTerminu === "" && setKrok(3)}>
            Dalej
          </Button>
        ) : (
          widok === "wlasny" && (
            <Button className={cn("px-4", WYL)} aria-disabled={wlasny.name.trim() === ""} onClick={dodajWlasny}>
              Dodaj sport
            </Button>
          )
        )
      }
    >
      {krok === 1 && widok !== "wlasny" && (
        <>
          <ToggleGroup type="single" aria-label="Sport" value={widok === "kolory" ? malowany.name : (sport ?? "")} spacing={2} className="grid w-full flex-none grid-cols-3">
            {rodzaje.map((k) => (
              <ToggleGroupItem
                key={k.name}
                value={k.name}
                className={KAFELEK_W}
                onClick={() => {
                  setSport(k.name);
                  // Klik w sport prowadzi dalej, także w już wybrany
                  if (widok === "lista") setKrok(2);
                }}
              >
                <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: k.color }} />
                <b>{k.name}</b>
              </ToggleGroupItem>
            ))}
            {widok === "lista" && (
              <Button
                variant="outline"
                className={cn(KAFELEK_W, "border-dashed text-[#52525b] shadow-none has-[>svg]:px-3")}
                onClick={() => {
                  setWlasny({ ...wlasny, name: "" });
                  setWidok("wlasny");
                }}
              >
                <Plus aria-hidden="true" className="size-[15px] flex-none" />
                <b>Własny sport</b>
              </Button>
            )}
          </ToggleGroup>
          {widok === "kolory" && (
            <div className="flex flex-none flex-wrap items-center gap-x-3 gap-y-2.5 rounded-[12px] bg-[#fafafa] px-3 py-2.5">
              <span className={LBL}>{malowany.name}</span>
              <Kolory value={malowany.color} onChange={(c) => void zmienKolor(malowany, c)} />
              <span className="text-xs text-muted-foreground">w kalendarzu i na liście</span>
            </div>
          )}
        </>
      )}
      {krok === 1 && widok === "wlasny" && (
        <>
          <label className={FLD}>
            <span className={LBL}>Nazwa</span>
            <Input
              className="h-9 rounded-[6px] border-black/10 px-2.5"
              maxLength={40}
              placeholder="np. Kalistenika"
              autoComplete="off"
              value={wlasny.name}
              onChange={(e) => setWlasny({ ...wlasny, name: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && dodajWlasny()}
            />
          </label>
          <span className={cn(LBL, "mt-2")}>Kolor</span>
          <Kolory value={wlasny.color} onChange={(color) => setWlasny({ ...wlasny, color })} />
          <label className="mt-1 flex w-fit cursor-pointer items-center gap-2 text-[13px]">
            <Checkbox checked={wlasny.hasDistance} onCheckedChange={(v) => setWlasny({ ...wlasny, hasDistance: v === true })} />
            Z dystansem
          </label>
        </>
      )}
      {krok === 2 && (
        <>
          <DayPicker value={dzien} onChange={setDzien} today={today} weekStart={profile.weekStart} past items={items.filter((i) => !i.planned)} />
          <div className="flex flex-none flex-wrap items-end gap-2.5">
            <label className={cn(FLD, "w-[116px]")}>
              <span className={LBL}>Start</span>
              <Input className={POLE} placeholder="gg:mm" autoComplete="off" value={godzina} aria-invalid={startMin === null} onChange={(e) => setGodzina(e.target.value)} />
            </label>
            <label className={cn(FLD, "w-[116px]")}>
              <span className={LBL}>Czas trwania</span>
              <Input className={POLE} placeholder="g:mm" autoComplete="off" value={czas} aria-invalid={sekundy === null} onChange={(e) => setCzas(e.target.value)} />
            </label>
            {wybrany?.hasDistance && (
              <label className={cn(FLD, "w-[116px]")}>
                <span className={LBL}>Dystans</span>
                <span className="relative block">
                  <Input className={cn(POLE, "pr-9")} placeholder="0,0" inputMode="decimal" autoComplete="off" value={km} aria-invalid={zlyDystans} onChange={(e) => setKm(e.target.value)} />
                  <i aria-hidden="true" className={POLE_JEDNOSTKA}>
                    km
                  </i>
                </span>
              </label>
            )}
            {startMin !== null && sekundy !== null && (
              <span className="font-mono text-[13px] leading-9 text-muted-foreground tabular-nums">{`do ${hhmm((startMin + sekundy / 60) % 1440)}`}</span>
            )}
          </div>
          <ToggleGroup
            type="single"
            aria-label="Czas trwania"
            value={sekundy === null ? "" : String(sekundy / 60)}
            onValueChange={(v) => v && setCzas(`${Math.floor(Number(v) / 60)}:${String(Number(v) % 60).padStart(2, "0")}`)}
            spacing={1.5}
            className="flex-none flex-wrap"
          >
            {CZASY.map((c) => (
              <ToggleGroupItem key={c} value={String(c)} className={CHIP}>
                {durationLabel(c)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {bladTerminu && (
            <p role="alert" className={FERR}>
              {bladTerminu}
            </p>
          )}
        </>
      )}
      {krok === 3 && (
        <HowFields
          difficulty={trudnosc}
          onDifficulty={setTrudnosc}
          missing={proba}
          note={notatka}
          onNote={setNotatka}
          placeholder={sport === "Tenis" ? "z kim, wynik, co poprawić" : "jak poszło, co poprawić"}
          footer={<WeekAfter km={null} goal={null} kcal={kcal !== null ? `≈ ${kcal} kcal ponad spoczynek` : ""} />}
        />
      )}
    </StepDialog>
  );
}

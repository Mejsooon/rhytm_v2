"use client";

// Okno „Edytuj trening” innego sportu (CMSport ad): zapisany trening albo wynik planu w jednym oknie. Nowy trening
// zapisuje się w krokach (ActivitySteps), a termin planu zmienia PlanDialog.
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import { ACTIVITY_COLORS, activityKinds, parseActivityTime, type ActivityKindRow } from "./activities";
import { saveActivity, type ActivityInput } from "./activity-actions";
import type { SportProfile } from "./load-sport";
import { BLAD_PRZYSZLOSCI, hhmm, parseHour, parseKm, type IsoDate, type SportItem } from "./model";
import { undoSession } from "./session-actions";
import { DateField, FERR, FLD, LBL, POLE, RpeScale, SportDialog, useSave, useUndoToast } from "./sport-dialog";
import { dataKrotko, liczba } from "./week-model";

const SGB =
  "h-9 w-full justify-start gap-2 rounded-[10px] border border-[#e4e4e7] bg-white px-2.5 text-[13px] font-medium text-[#18181b] hover:border-[#c4c4cc] hover:bg-white hover:text-[#18181b] focus-visible:ring-0 focus-visible:shadow-focus data-[state=on]:border-[#18181b] data-[state=on]:bg-white data-[state=on]:shadow-[0_0_0_1px_#18181b]";

export function ActivityDialog({
  item,
  date,
  start,
  today,
  profile,
  kinds,
  flush,
  onClose,
  onDelete,
}: {
  // Zapisany trening albo plan, któremu właśnie wpisujemy wynik
  item: SportItem;
  date: IsoDate;
  start: string;
  today: IsoDate;
  profile: SportProfile;
  // Własne rodzaje i zmienione kolory z bazy
  kinds: ActivityKindRow[];
  // Odroczone usunięcia idą przed zapisem; false = nie udały się (komunikat już był)
  flush?: () => Promise<boolean>;
  onClose: () => void;
  onDelete?: (item: SportItem) => void;
}) {
  const rodzaje = activityKinds(kinds);
  const [rodzaj, setRodzaj] = useState(item.title);
  const [dzien, setDzien] = useState<IsoDate>(date);
  const [godzina, setGodzina] = useState(start);
  // Plan ma czas z długości bloku (blok mógł się zmienić w planie); nietknięte pole zachowuje sekundy
  const zBloku = item.endLocal !== null ? item.durationMin * 60 : null;
  const sekundy0 = item.planned ? (zBloku ?? item.durationS) : (item.durationS ?? zBloku);
  const minuty0 = Math.round((sekundy0 ?? 0) / 60);
  const czas0 = sekundy0 === null ? "" : `${Math.floor(minuty0 / 60)}:${String(minuty0 % 60).padStart(2, "0")}`;
  const [czas, setCzas] = useState(czas0);
  const [km, setKm] = useState(item.distanceKm !== null ? String(item.distanceKm).replace(".", ",") : "");
  const [trudnosc, setTrudnosc] = useState<number | null>(item.difficulty);
  const [notatka, setNotatka] = useState(item.note ?? "");
  const [blad, setBlad] = useState<{ pole: "data" | "termin" | "dystans" | "trudnosc" | null; tekst: string } | null>(null);
  const { pending, zapisz: wyslij } = useSave(flush);
  const undoToast = useUndoToast();

  const znany = rodzaje.find((k) => k.name.toLowerCase() === rodzaj.toLowerCase());
  const nazwa = znany?.name ?? rodzaj;
  const zDystansem = znany?.hasDistance ?? item.distanceKm !== null;
  const kolor = znany?.color ?? item.color ?? ACTIVITY_COLORS[0];
  const sekundy = czas === czas0 ? sekundy0 : parseActivityTime(czas);
  const dystans = zDystansem ? parseKm(km) : null;

  async function zapisz() {
    const startMin = parseHour(godzina);
    if (dzien > today) return setBlad({ pole: "data", tekst: BLAD_PRZYSZLOSCI });
    if (startMin === null) return setBlad({ pole: "termin", tekst: "Podaj godzinę w formacie GG:MM." });
    if (czas.trim() !== "" && sekundy === null) return setBlad({ pole: "termin", tekst: "Czas wpisz jako g:mm albo w minutach." });
    if (sekundy === null) return setBlad({ pole: "termin", tekst: "Podaj czas trwania." });
    if (zDystansem && km.trim() !== "" && !dystans) return setBlad({ pole: "dystans", tekst: "Podaj dystans w kilometrach, np. 25,5." });
    // Plan staje się właśnie zrobionym treningiem: bez oceny nie da się go zapisać
    if (item.planned && trudnosc === null) return setBlad({ pole: "trudnosc", tekst: "Wybierz trudność, żeby zapisać trening." });

    setBlad(null);
    const w = await wyslij(() =>
      saveActivity({
        id: item.sessionId ?? undefined,
        kind: nazwa,
        color: kolor,
        hasDistance: zDystansem,
        done: true,
        date: dzien,
        start: hhmm(startMin),
        durationS: sekundy,
        distanceKm: dystans,
        difficulty: trudnosc,
        note: notatka,
        showInCalendar: item.showInCalendar,
      }),
    );
    if (!w) return;
    if (!w.ok) return setBlad({ pole: w.field === "date" ? "data" : null, tekst: w.message });
    // Zmienionego treningu nie cofamy: poprzednie wartości nadpisał zapis
    let cofnij: Parameters<typeof undoToast>[1];
    // Wynik planu: powrót do planu, a potem dokładny termin i pominięcie sprzed wyniku
    if (item.planned && item.sessionId) {
      const sesja = item.sessionId;
      const plan: ActivityInput = {
        id: sesja,
        kind: item.title,
        color: item.color ?? kolor,
        hasDistance: rodzaje.find((k) => k.name === item.title)?.hasDistance ?? item.distanceKm !== null,
        done: false,
        date: item.date,
        start: hhmm(item.startMin),
        durationS: item.durationS,
        distanceKm: item.distanceKm,
        difficulty: item.difficulty,
        note: item.note ?? "",
        showInCalendar: item.showInCalendar,
      };
      cofnij = async () => {
        const cofniete = await saveActivity(plan);
        return cofniete.ok
          ? undoSession(sesja, {
              startLocal: item.startLocal ?? `${item.date}T${hhmm(item.startMin)}:00`,
              endLocal: item.endLocal,
              showInCalendar: item.showInCalendar,
              skippedAt: item.skippedAt ?? null,
              skipReason: item.skipReason,
            })
          : cofniete;
      };
    }
    undoToast(`Zapisano „${nazwa}” · ${dataKrotko(dzien)}`, cofnij);
    onClose();
  }

  const komunikat = (pole: NonNullable<typeof blad>["pole"]) =>
    blad?.pole === pole && (
      <p role="alert" className={cn(FERR, pole === null && "mr-auto")}>
        {blad.tekst}
      </p>
    );

  return (
    <SportDialog
      wide
      title={item.planned ? "Zapisz wynik" : "Edytuj trening"}
      onClose={onClose}
      pending={pending}
      info={
        <>
          {onDelete && (
            <Button variant="ghost" className="mr-auto px-4 text-[#b42318] hover:text-[#b42318]" disabled={pending} onClick={() => onDelete(item)}>
              Usuń trening
            </Button>
          )}
          {komunikat(null)}
        </>
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void zapisz()}>
          {item.planned ? "Zapisz trening" : "Zapisz zmiany"}
        </Button>
      }
    >
      <span className={LBL}>Sport</span>
      <ToggleGroup
        type="single"
        aria-label="Sport"
        value={nazwa}
        onValueChange={(v) => {
          if (!v) return;
          setRodzaj(v);
          setBlad(null);
        }}
        className="grid w-full flex-none grid-cols-4"
        spacing={1.5}
      >
        {/* Sport, którego nie ma już na liście, zostaje do wyboru */}
        {[...rodzaje, ...(znany ? [] : [{ name: nazwa, color: kolor }])].map((k) => (
          <ToggleGroupItem key={k.name} value={k.name} className={SGB}>
            <i aria-hidden="true" className="size-2 flex-none rounded-full" style={{ background: k.color }} />
            <span className="truncate">{k.name}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <div className="mt-1.5 grid flex-none grid-cols-3 gap-2.5">
        <div className={FLD}>
          <span className={LBL}>Data</span>
          <DateField
            value={dzien}
            onChange={(d) => {
              setDzien(d);
              setBlad(null);
            }}
            invalid={blad?.pole === "data"}
            today={today}
            weekStart={profile.weekStart}
            shortcuts={[
              { label: "Dziś", date: today },
              { label: "Wczoraj", date: addDays(today, -1) },
            ]}
          />
        </div>
        <label className={FLD}>
          <span className={LBL}>Start</span>
          <Input
            className={POLE}
            placeholder="gg:mm"
            autoComplete="off"
            value={godzina}
            aria-invalid={blad?.pole === "termin" && parseHour(godzina) === null}
            onChange={(e) => {
              setGodzina(e.target.value);
              setBlad(null);
            }}
          />
        </label>
        <label className={FLD}>
          <span className={LBL}>Czas trwania</span>
          <Input
            className={POLE}
            placeholder="g:mm"
            autoComplete="off"
            value={czas}
            aria-invalid={blad?.pole === "termin" && sekundy === null}
            onChange={(e) => {
              setCzas(e.target.value);
              setBlad(null);
            }}
          />
        </label>
      </div>
      {komunikat("data")}
      {komunikat("termin")}
      {zDystansem && (
        <div className="mt-1.5 grid flex-none grid-cols-[1fr_2fr] gap-2.5">
          <label className={FLD}>
            <span className={LBL}>Dystans</span>
            <span className="relative block">
              <Input
                className={cn(POLE, "pr-9")}
                placeholder="0,0"
                inputMode="decimal"
                autoComplete="off"
                value={km}
                aria-invalid={blad?.pole === "dystans"}
                onChange={(e) => {
                  setKm(e.target.value);
                  setBlad(null);
                }}
              />
              <i aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground not-italic">
                km
              </i>
            </span>
          </label>
          <div className={FLD}>
            <span className={LBL}>Śr. prędkość</span>
            <b className="font-mono text-sm leading-9 font-semibold tabular-nums">{dystans && sekundy ? `${liczba(dystans / (sekundy / 3600))} km/h` : "—"}</b>
          </div>
        </div>
      )}
      {komunikat("dystans")}

      <span className={cn(LBL, "mt-1")}>
        Trudność <span className="text-[#52525b]">· 1 = bardzo lekko, 10 = maks</span>
      </span>
      <RpeScale
        value={trudnosc}
        onChange={(n) => {
          setTrudnosc(n);
          setBlad(null);
        }}
        required={item.planned}
        invalid={blad?.pole === "trudnosc"}
      />
      {komunikat("trudnosc")}
      <label className={FLD}>
        <span className={LBL}>
          Notatka <span className="text-[#52525b]">opcjonalnie</span>
        </span>
        <Input
          className="h-9 rounded-[6px] border-black/10 px-2.5"
          placeholder={nazwa === "Tenis" ? "z kim, wynik, co poprawić" : "jak poszło, co poprawić"}
          autoComplete="off"
          maxLength={1000}
          value={notatka}
          onChange={(e) => setNotatka(e.target.value)}
        />
      </label>
    </SportDialog>
  );
}

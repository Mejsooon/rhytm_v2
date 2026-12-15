"use client";

// Okno „Inny sport” (CMActivityDialog): rodzaj z szukaniem i własnym, kolor, status, termin, czas, dystans (tylko
// rodzaje z dystansem), kcal na żywo, trudność i notatka.
import { useState } from "react";
import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { cn } from "@/lib/utils";
import { ACTIVITY_COLORS, activityKinds, type ActivityKindRow } from "./activities";
import { saveActivity, type ActivityInput } from "./activity-actions";
import { metKcal } from "./kcal";
import type { SportProfile } from "./load-sport";
import { BLAD_PRZYSZLOSCI, hhmm, parseHour, parseKm, plPlural, type IsoDate, type SportItem } from "./model";
import { deleteItems, undoSession } from "./session-actions";
import { DateField, FERR, FLD, LBL, POLE, RpeScale, SEG, SportDialog, SwitchRow, useSave, useUndoToast } from "./sport-dialog";
import { dataKrotko, liczba } from "./week-model";

// „1:15” -> 4500 s, „45” -> 45 min; zły zapis -> null
export function parseActivityTime(text: string): number | null {
  const m = text.trim().match(/^(?:(\d{1,2}):)?(\d{1,3})$/);
  if (!m || (m[1] !== undefined && Number(m[2]) > 59)) return null;
  const minuty = Number(m[1] ?? 0) * 60 + Number(m[2]);
  return minuty > 0 ? minuty * 60 : null;
}

const SGB =
  "h-9 w-full justify-start gap-2 rounded-[10px] border border-[#e4e4e7] bg-white px-2.5 text-[13px] font-medium text-[#18181b] hover:border-[#c4c4cc] hover:bg-white hover:text-[#18181b] focus-visible:ring-0 focus-visible:shadow-focus data-[state=on]:border-[#18181b] data-[state=on]:bg-white data-[state=on]:shadow-[0_0_0_1px_#18181b]";

export function ActivityDialog({
  item,
  result = false,
  date,
  start,
  today,
  profile,
  kinds,
  week = null,
  flush,
  onClose,
  onDelete,
}: {
  // Trening do edycji; null = nowy
  item: SportItem | null;
  // Wynik zaplanowanego treningu: okno otwiera się ze statusem „Zrobione”
  result?: boolean;
  date: IsoDate;
  start: string;
  today: IsoDate;
  profile: SportProfile;
  // Własne rodzaje i zmienione kolory z bazy
  kinds: ActivityKindRow[];
  // „W tym tygodniu”: początek tygodnia i zrobione inne sporty bez tego treningu
  week?: { from: IsoDate; done: number } | null;
  // Odroczone usunięcia idą przed zapisem; false = nie udały się (komunikat już był)
  flush?: () => Promise<boolean>;
  onClose: () => void;
  onDelete?: (item: SportItem) => void;
}) {
  const rodzaje = activityKinds(kinds);
  const [rodzaj, setRodzaj] = useState(item?.title ?? "Tenis");
  const [wlasny, setWlasny] = useState<{ name: string; hasDistance: boolean } | null>(null);
  const [szukaj, setSzukaj] = useState("");
  const [kolor, setKolor] = useState<string | null>(null);
  const [zrobione, setZrobione] = useState(item ? result || !item.planned : true);
  const [dzien, setDzien] = useState<IsoDate>(date);
  const [godzina, setGodzina] = useState(start);
  // Plan ma czas z długości bloku (blok mógł się zmienić w planie); nietknięte pole zachowuje sekundy
  const zBloku = item && item.endLocal !== null ? item.durationMin * 60 : null;
  const sekundy0 = item ? (item.planned ? (zBloku ?? item.durationS) : (item.durationS ?? zBloku)) : null;
  const minuty0 = Math.round((sekundy0 ?? 0) / 60);
  const czas0 = sekundy0 === null ? "" : `${Math.floor(minuty0 / 60)}:${String(minuty0 % 60).padStart(2, "0")}`;
  const [czas, setCzas] = useState(czas0);
  const [km, setKm] = useState(item?.distanceKm != null ? String(item.distanceKm).replace(".", ",") : "");
  const [trudnosc, setTrudnosc] = useState<number | null>(item && !item.planned ? item.difficulty : (item?.difficulty ?? 6));
  const [notatka, setNotatka] = useState(item?.note ?? "");
  const [wKalendarzu, setWKalendarzu] = useState(item?.showInCalendar ?? true);
  const [blad, setBlad] = useState<{ pole: "nazwa" | "data" | "termin" | "dystans" | null; tekst: string } | null>(null);
  const { pending, zapisz: wyslij } = useSave(flush);
  const undoToast = useUndoToast();

  // Własny sport o nazwie z listy to ten sam rodzaj: zostają jego kolor i dystans
  const wpisany = wlasny ? wlasny.name.trim() : rodzaj;
  const znany = rodzaje.find((k) => k.name.toLowerCase() === wpisany.toLowerCase());
  const nazwa = znany?.name ?? wpisany;
  const powtorzony = wlasny !== null && znany !== undefined;
  const zDystansem = znany?.hasDistance ?? (wlasny ? wlasny.hasDistance : item?.distanceKm != null);
  const wybranyKolor = (powtorzony ? null : kolor) ?? znany?.color ?? (wlasny ? undefined : item?.color) ?? ACTIVITY_COLORS[0];
  const sekundy = czas === czas0 ? sekundy0 : parseActivityTime(czas);
  const dystans = zDystansem ? parseKm(km) : null;
  // Zrobiony trening trzyma zapisane kcal, dopóki nie zmieni się sport albo czas
  const zapisaneKcal = item && !item.planned && nazwa === item.title && sekundy === item.durationS ? item.kcal : null;
  const kcal = zapisaneKcal ?? metKcal(znany?.met ?? 5, sekundy, profile.weightKg);
  const pasujace = rodzaje.filter((k) => k.name.toLowerCase().includes(szukaj.trim().toLowerCase()));
  const napisWlasnego = szukaj.trim() ? `Dodaj „${szukaj.trim()}”` : "Własny sport";
  const wTygodniu = week !== null && dzien >= week.from && dzien <= addDays(week.from, 6);

  async function zapisz() {
    const startMin = parseHour(godzina);
    if (nazwa === "") return setBlad({ pole: "nazwa", tekst: "Wpisz nazwę sportu." });
    if (zrobione && dzien > today) return setBlad({ pole: "data", tekst: BLAD_PRZYSZLOSCI });
    if (startMin === null) return setBlad({ pole: "termin", tekst: "Podaj godzinę w formacie GG:MM." });
    if (czas.trim() !== "" && sekundy === null) return setBlad({ pole: "termin", tekst: "Czas wpisz jako g:mm albo w minutach." });
    if (zrobione && sekundy === null) return setBlad({ pole: "termin", tekst: "Podaj czas trwania." });
    if (zDystansem && km.trim() !== "" && !dystans) return setBlad({ pole: "dystans", tekst: "Podaj dystans w kilometrach, np. 25,5." });

    setBlad(null);
    const w = await wyslij(() =>
      saveActivity({
        id: item?.sessionId ?? undefined,
        kind: nazwa,
        color: wybranyKolor,
        hasDistance: zDystansem,
        done: zrobione,
        date: dzien,
        start: hhmm(startMin),
        durationS: sekundy,
        distanceKm: dystans,
        difficulty: zrobione ? trudnosc : (item?.difficulty ?? null),
        note: notatka,
        showInCalendar: wKalendarzu,
      }),
    );
    if (!w) return;
    if (!w.ok) return setBlad({ pole: w.field === "date" ? "data" : null, tekst: w.message });
    const { id } = w;
    // Zmienionego treningu nie cofamy: poprzednie wartości nadpisał zapis
    let cofnij: Parameters<typeof undoToast>[1];
    if (!item && id) cofnij = () => (zrobione ? deleteItems({ sessionIds: [id], occurrences: [] }) : undoSession(id, null));
    // Wynik planu: powrót do planu, a potem dokładny termin i pominięcie sprzed wyniku
    if (item?.planned && item.sessionId && zrobione) {
      const sesja = item.sessionId;
      const plan: ActivityInput = {
        id: sesja,
        kind: item.title,
        color: item.color ?? wybranyKolor,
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
    undoToast(`${zrobione ? "Zapisano" : "Zaplanowano"} „${nazwa}” · ${dataKrotko(dzien)}`, cofnij);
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
      title={item ? "Edytuj trening" : "Inny sport"}
      description="Wszystko poza biegiem i siłownią: tenis, rower, joga, pole dance…"
      onClose={onClose}
      pending={pending}
      info={
        <>
          {item && onDelete && (
            <Button variant="ghost" className="mr-auto px-4 text-[#b42318] hover:text-[#b42318]" disabled={pending} onClick={() => onDelete(item)}>
              Usuń trening
            </Button>
          )}
          {komunikat(null)}
        </>
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void zapisz()}>
          {zrobione ? "Zapisz trening" : item ? "Zapisz zmiany" : "Zaplanuj"}
        </Button>
      }
    >
      <span className={LBL}>Sport</span>
      <label className="relative block flex-none">
        <Search aria-hidden="true" className="absolute top-1/2 left-2.5 size-[15px] -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label="Szukaj sportu"
          placeholder="Szukaj: tenis, rower, pole dance…"
          autoComplete="off"
          className="h-9 rounded-[8px] border-[#e4e4e7] pl-8 text-[13px]"
          value={szukaj}
          onChange={(e) => setSzukaj(e.target.value)}
        />
      </label>
      <div className="grid flex-none grid-cols-4 gap-1.5">
        <ToggleGroup
          type="single"
          aria-label="Sport"
          value={wlasny ? "" : (znany?.name ?? rodzaj)}
          onValueChange={(v) => {
            if (!v) return;
            setWlasny(null);
            setRodzaj(v);
            setKolor(null);
            setBlad(null);
          }}
          className="contents"
          spacing={1.5}
        >
          {pasujace.map((k) => (
            <ToggleGroupItem key={k.name} value={k.name} className={SGB}>
              <i aria-hidden="true" className="size-2 flex-none rounded-full" style={{ background: !wlasny && k.name === znany?.name ? wybranyKolor : k.color }} />
              <span className="truncate">{k.name}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Button
          variant="outline"
          aria-pressed={wlasny !== null}
          className={cn(SGB, "justify-center border-dashed text-[#52525b] shadow-none aria-pressed:border-[#18181b]")}
          onClick={() => {
            setWlasny({ name: szukaj.trim().slice(0, 40), hasDistance: false });
            setKolor(null);
            setBlad(null);
          }}
        >
          <span className="truncate">{`+ ${napisWlasnego}`}</span>
        </Button>
      </div>
      {pasujace.length === 0 && (
        <span className="text-xs text-muted-foreground">{`Nie ma takiego sportu. Dodaj go przyciskiem „+ ${napisWlasnego}”.`}</span>
      )}
      {wlasny && (
        <div className="flex flex-none items-end gap-4">
          <label className={cn(FLD, "w-60")}>
            <span className={LBL}>Nazwa sportu</span>
            <Input
              autoFocus
              className="h-9 rounded-[6px] border-black/10 px-2.5"
              maxLength={40}
              placeholder="np. Kalistenika"
              autoComplete="off"
              value={wlasny.name}
              aria-invalid={blad?.pole === "nazwa"}
              onChange={(e) => {
                setWlasny({ ...wlasny, name: e.target.value });
                setBlad(null);
              }}
            />
          </label>
          {powtorzony ? (
            <span className="flex h-9 items-center text-xs text-muted-foreground">{`„${nazwa}” jest już na liście, zostają jego ustawienia.`}</span>
          ) : (
            <label className="flex h-9 cursor-pointer items-center gap-2 text-[13px]">
              <Checkbox checked={wlasny.hasDistance} onCheckedChange={(v) => setWlasny({ ...wlasny, hasDistance: v === true })} />
              Z dystansem
            </label>
          )}
        </div>
      )}
      {komunikat("nazwa")}
      {nazwa !== "" && !powtorzony && (
        <div className="flex flex-none flex-wrap items-center gap-x-3 gap-y-2.5 rounded-[12px] bg-[#fafafa] px-3 py-2.5">
          <span className={LBL}>{`Kolor „${nazwa}”`}</span>
          <ToggleGroup type="single" aria-label="Kolor sportu" value={wybranyKolor} onValueChange={(v) => v && setKolor(v)} spacing={2}>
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
          <span className="text-xs text-muted-foreground">w kalendarzu i na liście</span>
        </div>
      )}

      <div className="mt-1.5 grid flex-none grid-cols-[auto_1fr_1fr_1fr] gap-2.5">
        <div className={FLD}>
          <span className={LBL}>Status</span>
          <ToggleGroup
            type="single"
            variant="outline"
            aria-label="Status"
            value={zrobione ? "done" : "plan"}
            onValueChange={(v) => {
              if (!v) return;
              setZrobione(v === "done");
              setBlad(null);
            }}
          >
            <ToggleGroupItem value="done" className={cn(SEG, "h-9")}>
              Zrobione
            </ToggleGroupItem>
            <ToggleGroupItem value="plan" className={cn(SEG, "h-9")}>
              Zaplanowane
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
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
          <span className={LBL}>{zrobione ? "Czas trwania" : "Planowany czas"}</span>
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

      <div className="mt-1.5 grid flex-none grid-cols-[1fr_2fr] divide-x divide-[#f0f0f2] rounded-[12px] border border-[#f0f0f2] bg-[#fafafa] [&>div]:flex [&>div]:flex-col [&>div]:gap-0.5 [&>div]:px-3 [&>div]:py-2.5">
        <div>
          <span className="text-xs text-muted-foreground">Kcal</span>
          <b data-testid="kcal" className="font-mono text-lg leading-6 font-semibold tabular-nums">
            {kcal !== null ? `≈ ${kcal}` : "—"}
          </b>
          <span className="text-xs text-muted-foreground">{profile.weightKg !== null ? `ponad spoczynek, waga ${liczba(profile.weightKg)} kg` : "brak wagi w profilu"}</span>
        </div>
        <div>
          <span className="text-xs text-muted-foreground">W tym tygodniu</span>
          <b data-testid="tydzien" className="font-mono text-lg leading-6 font-semibold tabular-nums">
            {week === null ? "—" : plPlural(week.done + (zrobione && wTygodniu ? 1 : 0), "inny sport", "inne sporty", "innych sportów")}
          </b>
          <span className="text-xs text-muted-foreground">po zapisie, w tym tygodniu</span>
        </div>
      </div>

      {zrobione && (
        <>
          <span className={cn(LBL, "mt-1")}>
            Trudność <span className="text-[#52525b]">· 1 = bardzo lekko, 10 = maks</span>
          </span>
          <RpeScale value={trudnosc} onChange={setTrudnosc} />
        </>
      )}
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
      <SwitchRow
        label="Pokaż w kalendarzu głównym jako blok"
        hint={`kategoria Sport · ${godzina}${sekundy !== null ? `, ${Math.round(sekundy / 60)} min` : ""}`}
        checked={wKalendarzu}
        onChange={setWKalendarzu}
      />
    </SportDialog>
  );
}

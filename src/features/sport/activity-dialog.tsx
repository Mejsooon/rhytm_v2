"use client";

// Okno „Inny sport” (NWActivityDialog): rodzaj z szukaniem i własnym, kolor rodzaju, status,
// termin, czas, dystans (tylko rodzaje z dystansem), kcal na żywo, trudność i notatka.
import { useState } from "react";
import { Dialog } from "radix-ui";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Plus, Zap } from "lucide-react";

import {
  Button,
  Checkbox,
  DatePicker,
  FIELD,
  FormDialog,
  Segment,
  Switch,
  TextField,
  TimePicker,
  type IsoDate,
} from "@/components/controls";
import { todayIso } from "@/components/controls/calendar-math";
import { minutesNow } from "@/features/calendar/load-calendar";
import { cn } from "@/lib/utils";
import { ACTIVITY_COLORS, activityKcal, activityKinds, type ActivityKindRow } from "./activities";
import { saveActivity } from "./activity-actions";
import type { SportProfile } from "./load-sport";
import { parseKm, type SportItem } from "./model";

// Telefon (MNActivityForm): kafle rodzajów w kolejności makiety, gdy brak ostatnich
const KAFLE_START = ["Tenis", "Rower", "Pole dance", "Joga", "Pływanie", "Wspinaczka"];
const KAFEL = "flex min-w-0 flex-col gap-1 rounded-2xl border border-border bg-white px-4 py-3.5";
const POLE_KAFLA =
  "box-border w-full min-w-0 border-0 bg-transparent p-0 text-[32px] leading-none font-bold tracking-[-0.02em] tabular-nums outline-none placeholder:text-faint-foreground";

// „1:15” -> 4500 s, „45” -> 45 min; zły zapis -> null
export function parseActivityTime(text: string): number | null {
  const m = text.trim().match(/^(?:(\d{1,2}):)?(\d{1,3})$/);
  if (!m || (m[1] !== undefined && Number(m[2]) > 59)) return null;
  const minuty = Number(m[1] ?? 0) * 60 + Number(m[2]);
  return minuty > 0 ? minuty * 60 : null;
}

export function ActivityDialog({
  item,
  date,
  start,
  profile,
  kinds,
  onClose,
  onDelete,
  recent = [],
}: {
  // Aktywność do edycji; null = nowa
  item: SportItem | null;
  date: IsoDate;
  start: string;
  profile: SportProfile;
  // Własne rodzaje i zmienione kolory z bazy
  kinds: ActivityKindRow[];
  onClose: () => void;
  onDelete?: (item: SportItem) => void;
  // Ostatnio używane rodzaje (lista wyboru na telefonie)
  recent?: string[];
}) {
  const rodzaje = activityKinds(kinds);
  const [rodzaj, setRodzaj] = useState(item?.title ?? "Tenis");
  const [wlasny, setWlasny] = useState<{ name: string; hasDistance: boolean } | null>(null);
  const [szukaj, setSzukaj] = useState("");
  const [kolor, setKolor] = useState<string | null>(null);
  const [wykonana, setWykonana] = useState(item ? !item.planned : true);
  const [dzien, setDzien] = useState<IsoDate | null>(date);
  const [godzina, setGodzina] = useState(start);
  const [czas, setCzas] = useState(
    item?.durationS != null
      ? `${Math.floor(item.durationS / 3600)}:${String(Math.round((item.durationS % 3600) / 60)).padStart(2, "0")}`
      : "",
  );
  const [km, setKm] = useState(item?.distanceKm != null ? String(item.distanceKm).replace(".", ",") : "");
  const [trudnosc, setTrudnosc] = useState<number | null>(item?.difficulty ?? null);
  const [notatka, setNotatka] = useState(item?.note ?? "");
  const [wKalendarzu, setWKalendarzu] = useState(item?.showInCalendar ?? true);
  const [blad, setBlad] = useState("");
  const [pending, setPending] = useState(false);
  // Telefon (CMActivityNew): nowa aktywność zaczyna od pełnoekranowej listy rodzajów
  const [telefon] = useState(() => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 799px)").matches);
  // Telefon (MNActivityForm): pełna lista rodzajów otwiera się kaflem „Inny”
  const [wybieranie, setWybieranie] = useState(false);
  const [swoja, setSwoja] = useState({ name: "", hasDistance: false });
  const [rpeOtwarte, setRpeOtwarte] = useState(false);

  const znany = rodzaje.find((k) => k.name === rodzaj);
  const nazwa = wlasny ? wlasny.name : rodzaj;
  const zDystansem = wlasny ? wlasny.hasDistance : (znany?.hasDistance ?? false);
  const wybranyKolor = kolor ?? (wlasny ? ACTIVITY_COLORS[0] : (znany?.color ?? ACTIVITY_COLORS[0]));
  const sekundy = parseActivityTime(czas);
  const kcal = activityKcal(wlasny ? 5 : (znany?.met ?? 5), sekundy, profile.weightKg);
  const pasujace = rodzaje.filter((k) => k.name.toLowerCase().includes(szukaj.trim().toLowerCase()));

  // Telefon nie ma przełącznika statusu: termin później niż teraz (w strefie profilu) to plan.
  // Wyjątek: miniony plan zostaje planem, dopóki nie włączysz „Zrobione” (inaczej poprawka notatki oznaczyłaby go)
  const pozniej =
    dzien !== null &&
    (dzien > todayIso(profile.timezone) ||
      (dzien === todayIso(profile.timezone) && Number(godzina.slice(0, 2)) * 60 + Number(godzina.slice(3, 5)) > minutesNow(profile.timezone)));
  const minionyPlan = item !== null && item.planned && !pozniej;
  const zrobiona = telefon ? (minionyPlan ? wykonana : !pozniej) : wykonana;

  async function zapisz() {
    if (pending) return;
    if (!dzien) return setBlad("Wybierz datę.");
    if (czas.trim() !== "" && sekundy === null) return setBlad("Czas wpisz jako g:mm albo w minutach.");
    const dystans = zDystansem && km.trim() !== "" ? parseKm(km) : null;
    if (zDystansem && km.trim() !== "" && dystans === null) return setBlad("Podaj dystans liczbą.");
    setPending(true);
    setBlad("");
    try {
      const wynik = await saveActivity({
        id: item?.sessionId ?? undefined,
        kind: nazwa,
        color: wybranyKolor,
        hasDistance: zDystansem,
        done: zrobiona,
        date: dzien,
        start: godzina,
        durationS: sekundy,
        distanceKm: dystans,
        difficulty: trudnosc,
        note: notatka,
        showInCalendar: wKalendarzu,
      });
      if (wynik.ok) return onClose();
      setBlad(wynik.message);
    } catch {
      setBlad("Nie udało się zapisać. Spróbuj ponownie.");
    }
    setPending(false);
  }

  const chip = "inline-flex h-[30px] cursor-pointer items-center gap-1.5 rounded-full border bg-white px-3 text-[13px] font-medium outline-none focus-visible:shadow-focus max-[799px]:h-10";

  function wybierz(name: string) {
    setWlasny(null);
    setRodzaj(name);
    setKolor(null);
    setWybieranie(false);
  }

  if (wybieranie) {
    const wiersz = (k: (typeof rodzaje)[number]) => (
      <button
        key={k.name}
        type="button"
        aria-pressed={!wlasny && k.name === rodzaj}
        onClick={() => wybierz(k.name)}
        className="flex min-h-[52px] w-full flex-none cursor-pointer items-center gap-3 border-0 border-b border-solid border-border bg-transparent px-1 text-left text-[15px] text-foreground outline-none focus-visible:shadow-focus-inset aria-pressed:bg-black/[.03]"
      >
        <span aria-hidden="true" className="size-3 flex-none rounded-full" style={{ background: k.color }} />
        <span className="flex-1">{k.name}</span>
        {k.hasDistance && <span className="text-xs text-muted-foreground">z dystansem</span>}
      </button>
    );
    const ostatnie = szukaj.trim() ? [] : recent.flatMap((n) => rodzaje.filter((k) => k.name === n));
    const reszta = pasujace.filter((k) => !ostatnie.includes(k));
    const grupa = "pt-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase";
    return (
      <FormDialog open onOpenChange={(o) => !o && setWybieranie(false)} title="Wybierz rodzaj" contentClassName="max-[799px]:h-full max-[799px]:max-h-full">
        <input
          type="search"
          aria-label="Szukaj rodzaju aktywności"
          placeholder="Szukaj: tenis, rower, pole dance…"
          className={cn(FIELD, "h-11 flex-none text-base")}
          value={szukaj}
          onChange={(e) => setSzukaj(e.target.value)}
        />
        <div className="flex flex-col">
          {ostatnie.length > 0 && (
            <>
              <div className={grupa}>Ostatnio</div>
              {ostatnie.map(wiersz)}
            </>
          )}
          <div className={grupa}>{szukaj.trim() ? "Wyniki" : "Wszystkie"}</div>
          {reszta.map(wiersz)}
          {reszta.length === 0 && <p className="m-0 py-3 text-muted-foreground">Nie ma takiego rodzaju.</p>}
        </div>
        <TextField label="Własny rodzaj" placeholder="np. Kalistenika" maxLength={40} autoComplete="off" value={swoja.name} onChange={(e) => setSwoja({ ...swoja, name: e.target.value })} />
        <Checkbox checked={swoja.hasDistance} onChange={(hasDistance) => setSwoja({ ...swoja, hasDistance })} label="Mierz dystans (km)" />
        <Button
          className="h-11 w-full flex-none"
          disabled={!swoja.name.trim()}
          onClick={() => {
            setWlasny({ name: swoja.name.trim(), hasDistance: swoja.hasDistance });
            setKolor(null);
            setWybieranie(false);
          }}
        >
          Dodaj własny rodzaj
        </Button>
      </FormDialog>
    );
  }

  if (telefon) {
    // Kafle: wybrany rodzaj, ostatnio używane, potem rodzaje z makiety — razem 6, plus „Inny”
    const kafle = [nazwa, ...recent, ...KAFLE_START].filter((n, i, all) => all.indexOf(n) === i).slice(0, 6);
    const wiersz = "flex min-h-14 items-center gap-3 px-3.5 py-2.5";
    const ikona = "grid size-9 flex-none place-items-center rounded-lg bg-subtle text-soft-foreground";
    return (
      // W trakcie zapisu arkusz się nie zamyka (Esc)
      <Dialog.Root open onOpenChange={(otwarte) => !otwarte && !pending && onClose()}>
        <Dialog.Portal>
          <Dialog.Content aria-describedby={undefined} className="fixed inset-0 z-50 flex flex-col bg-white text-sm text-foreground outline-none">
            <div className="grid flex-none grid-cols-[88px_1fr_88px] items-center px-2 py-1">
              <button
                type="button"
                aria-label="Anuluj"
                disabled={pending}
                onClick={onClose}
                className="grid size-11 cursor-pointer place-items-center rounded-lg border-0 bg-transparent p-0 text-foreground outline-none focus-visible:shadow-focus disabled:opacity-50"
              >
                <ChevronLeft size={22} aria-hidden="true" />
              </button>
              <Dialog.Title className="m-0 text-center text-[17px] font-semibold">{item ? "Edytuj aktywność" : "Nowa aktywność"}</Dialog.Title>
              <button
                type="button"
                disabled={pending}
                onClick={() => void zapisz()}
                className="min-h-11 cursor-pointer justify-self-end border-0 bg-transparent px-2 text-[17px] font-semibold text-[#3f7350] outline-none focus-visible:shadow-focus disabled:opacity-50"
              >
                Zapisz
              </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-2 pb-6">
              {blad && (
                <p role="alert" className="m-0 text-xs text-destructive-foreground">
                  {blad}
                </p>
              )}

              <div className="flex flex-col gap-2">
                <span className="text-[13px] text-muted-foreground">Sport</span>
                <div role="group" aria-label="Sport" className="grid grid-cols-3 gap-2">
                  {kafle.map((n) => {
                    const kolorKafla = n === nazwa ? wybranyKolor : (rodzaje.find((k) => k.name === n)?.color ?? ACTIVITY_COLORS[0]);
                    return (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={n === nazwa}
                        onClick={() => {
                          if (n !== nazwa) wybierz(n);
                        }}
                        className="flex min-h-[76px] min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-white px-1 py-2 text-[13px] font-medium text-foreground outline-none focus-visible:shadow-focus aria-pressed:border-2 aria-pressed:border-[#18181b]"
                      >
                        <span aria-hidden="true" className="grid size-8 place-items-center rounded-lg text-sm font-semibold" style={{ background: `${kolorKafla}1f`, color: kolorKafla }}>
                          {n.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="max-w-full truncate">{n}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setWybieranie(true)}
                    className="flex min-h-[76px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-white px-1 py-2 text-[13px] font-medium text-foreground outline-none focus-visible:shadow-focus"
                  >
                    <span aria-hidden="true" className="grid size-8 place-items-center rounded-lg bg-subtle text-soft-foreground">
                      <Plus size={15} />
                    </span>
                    Inny
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className={KAFEL}>
                  <span className="text-[13px] text-muted-foreground">Czas</span>
                  <input type="text" autoComplete="off" aria-label="Czas" placeholder="g:mm" value={czas} onChange={(e) => setCzas(e.target.value)} className={POLE_KAFLA} />
                </label>
                <div className={KAFEL}>
                  <span className="text-[13px] text-muted-foreground">Kalorie (liczone)</span>
                  <b data-testid="kcal" className="text-[32px] leading-none font-bold tracking-[-0.02em] tabular-nums">
                    {kcal !== null ? `≈ ${kcal}` : "—"}
                  </b>
                </div>
                {zDystansem && (
                  <label className={cn(KAFEL, "col-span-2")}>
                    <span className="text-[13px] text-muted-foreground">Dystans</span>
                    <span className="flex items-baseline gap-1">
                      <input type="text" inputMode="decimal" autoComplete="off" aria-label="Dystans (km)" placeholder="—" value={km} onChange={(e) => setKm(e.target.value)} className={POLE_KAFLA} />
                      <span className="text-base text-soft-foreground">km</span>
                    </span>
                  </label>
                )}
              </div>

              <div className="overflow-hidden rounded-2xl border border-border bg-white">
                <div className={cn(wiersz, "flex-wrap border-b border-black/[.06]")}>
                  <span aria-hidden="true" className={ikona}>
                    <CalendarDays size={18} />
                  </span>
                  <span className="flex-1 text-[15px] font-medium">Data i godzina</span>
                  <DatePicker value={dzien} onChange={setDzien} weekStart={profile.weekStart} ariaLabel="Data" />
                  <TimePicker value={godzina} onChange={setGodzina} ariaLabel="Start" clock={profile.clock} />
                </div>
                <button
                  type="button"
                  aria-expanded={rpeOtwarte}
                  onClick={() => setRpeOtwarte(!rpeOtwarte)}
                  className={cn(wiersz, "w-full cursor-pointer border-0 border-b border-solid border-black/[.06] bg-transparent text-left text-foreground outline-none focus-visible:shadow-focus-inset")}
                >
                  <span aria-hidden="true" className={ikona}>
                    <Zap size={16} />
                  </span>
                  <span className="flex-1 text-[15px] font-medium">Wysiłek</span>
                  <span className="text-[15px] text-muted-foreground tabular-nums">{trudnosc !== null ? `${trudnosc} / 10` : "—"}</span>
                  <ChevronRight size={18} aria-hidden="true" className={cn("text-[#a1a1aa]", rpeOtwarte && "rotate-90")} />
                </button>
                {rpeOtwarte && (
                  <div className="grid grid-cols-5 gap-1.5 border-b border-black/[.06] px-3.5 py-3">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={trudnosc === n}
                        aria-label={`Wysiłek ${n} z 10`}
                        // Ponowne stuknięcie czyści (wysiłek jest opcjonalny)
                        onClick={() => setTrudnosc(trudnosc === n ? null : n)}
                        className={cn(
                          "h-11 min-w-0 cursor-pointer rounded-xl border p-0 text-[15px] font-semibold tabular-nums outline-none focus-visible:shadow-focus",
                          trudnosc === n ? "border-[#18181b] bg-[#18181b] text-white" : "border-border bg-white text-foreground",
                        )}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                )}
                {minionyPlan && (
                  <div className={wiersz}>
                    <span className="flex-1 text-[15px]">Zrobione</span>
                    <Switch checked={wykonana} onChange={setWykonana} ariaLabel="Zrobione" />
                  </div>
                )}
                <div className={wiersz}>
                  <span className="flex-1 text-[15px]">Pokaż w kalendarzu głównym</span>
                  <Switch checked={wKalendarzu} onChange={setWKalendarzu} ariaLabel="Pokaż w kalendarzu głównym" />
                </div>
              </div>

              <label className="flex flex-col gap-1.5 text-[15px] font-medium">
                Notatka
                <textarea
                  rows={3}
                  placeholder="z kim, wynik, jak szło"
                  value={notatka}
                  onChange={(e) => setNotatka(e.target.value)}
                  className="box-border w-full resize-none rounded-2xl border border-field-border bg-white px-4 py-3 text-base leading-normal font-normal text-foreground outline-none placeholder:text-faint-foreground focus:border-ring focus:shadow-halo"
                />
              </label>

              {item && onDelete && (
                <Button variant="ghost" className="h-11 w-full text-destructive-foreground" disabled={pending} onClick={() => onDelete(item)}>
                  Usuń aktywność
                </Button>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }

  return (
    <FormDialog
      open
      onOpenChange={(otwarte) => {
        if (!otwarte) onClose();
      }}
      title={item ? "Edytuj aktywność" : "Inny sport"}
      description="Wszystko poza biegiem i siłownią: tenis, rower, joga, pole dance…"
      wide
      footer={
        <>
          {blad && (
            <p role="alert" className="m-0 mr-auto text-xs text-destructive-foreground">
              {blad}
            </p>
          )}
          {item && onDelete && (
            <Button variant="ghost" onClick={() => onDelete(item)}>
              Usuń
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Anuluj
          </Button>
          <Button variant="primary" disabled={pending} onClick={() => void zapisz()}>
            {`${wykonana ? "Zapisz" : "Zaplanuj"}: ${nazwa}`}
          </Button>
        </>
      }
    >
      <TextField
        label="Sport"
        placeholder="Szukaj: tenis, rower, pole dance…"
        autoComplete="off"
        value={szukaj}
        onChange={(e) => setSzukaj(e.target.value)}
      />
      <div role="group" aria-label="Rodzaje" className="flex flex-wrap gap-1.5">
        {pasujace.map((k) => {
          const wybrany = !wlasny && k.name === rodzaj;
          return (
            <button
              key={k.name}
              type="button"
              aria-pressed={wybrany}
              onClick={() => {
                setWlasny(null);
                setRodzaj(k.name);
                setKolor(null);
              }}
              className={cn(chip, wybrany ? "border-2" : "border-input")}
              style={wybrany ? { borderColor: wybranyKolor, background: `${wybranyKolor}14` } : undefined}
            >
              <span aria-hidden="true" className="size-2 rounded-full" style={{ background: wybrany ? wybranyKolor : k.color }} />
              {k.name}
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={wlasny !== null}
          onClick={() => {
            setWlasny({ name: szukaj.trim() || "Własny", hasDistance: false });
            setKolor(null);
          }}
          className={cn(chip, "border-dashed border-input text-muted-foreground")}
        >
          <Plus size={14} aria-hidden="true" />
          {szukaj.trim() && pasujace.length === 0 ? `Dodaj „${szukaj.trim()}”` : "Własny rodzaj"}
        </button>
      </div>
      {wlasny && (
        <div className="flex flex-wrap items-end gap-3">
          <TextField
            label="Nazwa rodzaju"
            maxLength={40}
            autoComplete="off"
            value={wlasny.name}
            onChange={(e) => setWlasny({ ...wlasny, name: e.target.value })}
          />
          <Checkbox
            checked={wlasny.hasDistance}
            onChange={(hasDistance) => setWlasny({ ...wlasny, hasDistance })}
            label="Z dystansem"
          />
        </div>
      )}
      <div role="group" aria-label={`Kolor „${nazwa}”`} className="flex flex-wrap items-center gap-2 text-[13px]">
        <span className="mr-1 font-medium">{`Kolor „${nazwa}”`}</span>
        {ACTIVITY_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Kolor ${c}`}
            aria-pressed={c === wybranyKolor}
            onClick={() => setKolor(c)}
            className="grid size-[26px] cursor-pointer place-items-center rounded-full border-0 text-white outline-none focus-visible:shadow-focus aria-pressed:shadow-[0_0_0_2px_#fff,0_0_0_4px_#18181b]"
            style={{ background: c }}
          >
            {c === wybranyKolor && <Check size={14} strokeWidth={3} aria-hidden="true" />}
          </button>
        ))}
        <span className="text-xs text-muted-foreground">w kalendarzu i na liście</span>
      </div>

      <div className="flex flex-col items-start gap-1.5 text-[13px] font-medium">
        Status
        <Segment
          ariaLabel="Status"
          value={wykonana ? "done" : "plan"}
          onChange={(v) => setWykonana(v === "done")}
          options={[
            { value: "done", label: "Wykonana" },
            { value: "plan", label: "Zaplanowana" },
          ]}
        />
      </div>

      <div className="grid grid-cols-3 gap-3 max-[799px]:grid-cols-1">
        <div className="flex flex-col gap-1.5 text-[13px] font-medium">
          Data
          <DatePicker value={dzien} onChange={setDzien} weekStart={profile.weekStart} ariaLabel="Data" />
        </div>
        <div className="flex flex-col gap-1.5 text-[13px] font-medium">
          Start
          <TimePicker value={godzina} onChange={setGodzina} ariaLabel="Start" clock={profile.clock} />
        </div>
        <TextField
          label="Czas trwania"
          placeholder="g:mm"
          autoComplete="off"
          className="tabular-nums"
          value={czas}
          onChange={(e) => setCzas(e.target.value)}
        />
      </div>
      <div className="grid grid-cols-3 gap-3 max-[799px]:grid-cols-1">
        {zDystansem && (
          <TextField
            label="Dystans (km)"
            placeholder="0,0"
            inputMode="decimal"
            autoComplete="off"
            className="tabular-nums"
            value={km}
            onChange={(e) => setKm(e.target.value)}
          />
        )}
        <div className="flex flex-col gap-1.5 text-[13px] font-medium">
          Kcal
          <div data-testid="kcal" className={cn(FIELD, "flex items-center bg-black/[.025] tabular-nums shadow-none")}>
            {kcal !== null ? `≈ ${kcal}` : "—"}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-1.5 text-[13px] font-medium">
        <span>
          Trudność <span className="text-xs font-normal text-muted-foreground">1 = bardzo lekko, 10 = maks</span>
        </span>
        <div className="flex flex-wrap gap-1">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={trudnosc === n}
              onClick={() => setTrudnosc(trudnosc === n ? null : n)}
              className="size-8 cursor-pointer rounded-md border border-input bg-white text-[13px] font-medium tabular-nums outline-none focus-visible:shadow-focus aria-pressed:border-warning aria-pressed:bg-warning aria-pressed:text-white"
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      <TextField
        label={
          <>
            Notatka <span className="text-xs font-normal text-muted-foreground">opcjonalnie</span>
          </>
        }
        placeholder="z kim, wynik, jak szło"
        autoComplete="off"
        value={notatka}
        onChange={(e) => setNotatka(e.target.value)}
      />
      <Checkbox checked={wKalendarzu} onChange={setWKalendarzu} label="Pokaż w kalendarzu głównym jako blok" />
    </FormDialog>
  );
}

// Główny ekran Sportu: odczyty miesiąca i czas wg sportu (miesiąc + 8 tygodni) — czyste funkcje.
import { MIESIACE } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { ACTIVITY_COLORS } from "./activities";
import { formatKm, formatVolume, plPlural, sessionVolume, sportStatus, type SportClock, type SportItem } from "./model";
import { periodRange, shiftPeriod, sportRecords, weekStartOf, wZakresie, type Dane } from "./overview-model";

export type Readout = { k: string; v: string; u: string; sub: string; bar?: { done: number; planned: number }; tri?: { dir: "up" | "eq"; h: string; d: string } };
export type TimeSegment = { name: string; color: string; minutes: number };

// Stonowane odcienie kolorów sportów dla wykresów (pełne kolory zostają na ikonach); kolor spoza mapy bez zmian
export const MUTED: Record<string, string> = {
  "#475569": "#a3adbb", "#c2410c": "#e3a687", "#2f5fd0": "#9fb2e6", "#be185d": "#dfa0bd", "#0e7490": "#93c2cf", "#0369a1": "#93bcd8",
  "#7c3aed": "#bba6ec", "#b45309": "#ddb58c", "#4d7c0f": "#adc48f", "#a16207": "#d6bd8a", "#db2777": "#eaa5c4",
};

const MIEJSCOWNIK = ["styczniu", "lutym", "marcu", "kwietniu", "maju", "czerwcu", "lipcu", "sierpniu", "wrześniu", "październiku", "listopadzie", "grudniu"];
const nazwaMiesiaca = (iso: string) => MIESIACE[Number(iso.slice(5, 7)) - 1];
const miejscownik = (iso: string) => MIEJSCOWNIK[Number(iso.slice(5, 7)) - 1];

// Czas treningu: zapisany czas, a bez niego długość wpisu
const minuty = (i: SportItem) => (i.durationS !== null ? Math.round(i.durationS / 60) : i.durationMin);

// Sport wpisu: nazwa i kolor (bieg, siłownia albo inna aktywność po tytule)
function sportOf(i: SportItem): { name: string; color: string } {
  if (i.kind === "run") return { name: "Bieg", color: "#c2410c" };
  if (i.kind === "gym") return { name: "Siłownia", color: "#475569" };
  return { name: i.title, color: i.color ?? ACTIVITY_COLORS[0] };
}

// Cztery liczby miesiąca; znaczek tylko gdy jest więcej niż w poprzednim miesiącu (z poprzednim > 0)
export function monthReadouts(items: SportItem[], dane: Dane, c: SportClock): Readout[] {
  const zakres = periodRange("miesiac", c.today, dane.profile.weekStart);
  const poprzedni = periodRange("miesiac", shiftPeriod("miesiac", c.today, -1), dane.profile.weekStart);
  const zMasaCiala = new Set(dane.exercises.filter((e) => e.bodyweight).map((e) => e.id));

  const policz = (z: { from: string; to: string }) => {
    const wpisy = wZakresie(items, z.from, z.to);
    const zrobione = wpisy.filter((i) => sportStatus(i, c) === "done");
    let kg = 0;
    let serie = 0;
    const silownia = zrobione.filter((i) => i.kind === "gym");
    for (const i of silownia) {
      const sets = dane.setsHistory.find((s) => s.sessionId === i.sessionId)?.sets ?? [];
      kg += sessionVolume(sets, zMasaCiala, dane.profile.weightKg);
      serie += sets.filter((s) => s.done).length;
    }
    return {
      km: zrobione.filter((i) => i.kind === "run").reduce((a, i) => a + (i.distanceKm ?? 0), 0),
      kg, serie, silownia: silownia.length, zrobione: zrobione.length,
      niezrobione: wpisy.filter((i) => sportStatus(i, c) === "missed").length,
    };
  };
  const teraz = policz(zakres);
  const przed = policz(poprzedni);

  // Rekordy: ile z obecnych rekordów padło w miesiącu; poprzednio wg stanu na koniec poprzedniego miesiąca
  const rekordy = sportRecords(items, dane);
  const rekordyPrzed = sportRecords(
    items.filter((i) => i.date <= poprzedni.to),
    { ...dane, setsHistory: dane.setsHistory.filter((s) => s.startLocal.slice(0, 10) <= poprzedni.to) },
  );
  const wMiesiacu = rekordy.filter((r) => r.date >= zakres.from && r.date <= zakres.to).length;
  const wPoprzednim = rekordyPrzed.filter((r) => r.date >= poprzedni.from && r.date <= poprzedni.to).length;

  const gdzie = miejscownik(c.today);
  const gdziePrzed = miejscownik(poprzedni.from);
  const nazwaPrzed = nazwaMiesiaca(poprzedni.from);
  const procent = (a: number, b: number) => Math.max(1, Math.round(((a - b) / b) * 100));

  return [
    {
      k: `Bieg w ${gdzie}`, v: formatKm(teraz.km), u: "km", sub: `${nazwaPrzed}: ${formatKm(przed.km)} km`,
      ...(przed.km > 0 && teraz.km > przed.km && {
        tri: { dir: "up" as const, h: `+${formatKm(teraz.km - przed.km)} km więcej niż w ${gdziePrzed}`, d: `${nazwaPrzed.charAt(0).toUpperCase()}${nazwaPrzed.slice(1)}: ${formatKm(przed.km)} km, ${nazwaMiesiaca(c.today)}: ${formatKm(teraz.km)} km.` },
      }),
    },
    {
      k: "Objętość siłowni", v: formatVolume(teraz.kg), u: "kg",
      sub: `${plPlural(teraz.silownia, "trening", "treningi", "treningów")} · ${plPlural(teraz.serie, "seria", "serie", "serii")}`,
      ...(przed.kg > 0 && teraz.kg > przed.kg && {
        tri: { dir: "up" as const, h: `+${procent(teraz.kg, przed.kg)}% więcej niż w ${gdziePrzed}`, d: "Suma ciężaru × powtórzeń ze wszystkich serii w miesiącu." },
      }),
    },
    {
      k: "Treningi zrobione", v: String(teraz.zrobione), u: "", sub: `niezrobione: ${teraz.niezrobione}`,
      ...(przed.zrobione > 0 && teraz.zrobione > przed.zrobione && {
        tri: { dir: "up" as const, h: `+${plPlural(teraz.zrobione - przed.zrobione, "trening", "treningi", "treningów")} więcej niż w ${gdziePrzed}`, d: "Liczą się treningi oznaczone jako zrobione." },
      }),
    },
    {
      k: "Rekordy", v: String(wMiesiacu), u: "", sub: `wszystkich: ${rekordy.length}`,
      ...(wPoprzednim > 0 && wMiesiacu > wPoprzednim && {
        tri: { dir: "up" as const, h: `Więcej rekordów niż w ${gdziePrzed}`, d: `Nowe rekordy w miesiącu: ${wMiesiacu}, miesiąc wcześniej: ${wPoprzednim}.` },
      }),
    },
  ];
}

// Czas wg sportu: udział w bieżącym miesiącu (procenty sumują się do 100) i 8 ostatnich tygodni (ostatni = bieżący)
export function timeBySport(items: SportItem[], weekStart: "mon" | "sun", c: SportClock) {
  const zrobione = items.filter((i) => sportStatus(i, c) === "done");
  const grupuj = (lista: SportItem[]): TimeSegment[] => {
    const mapa = new Map<string, TimeSegment>();
    for (const i of lista) {
      const s = sportOf(i);
      const jest = mapa.get(s.name);
      if (jest) jest.minutes += minuty(i);
      else mapa.set(s.name, { ...s, minutes: minuty(i) });
    }
    return [...mapa.values()].filter((s) => s.minutes > 0);
  };

  // Procenty metodą największej reszty, żeby suma wyszła równo 100
  const miesiac = grupuj(wZakresie(zrobione, `${c.today.slice(0, 7)}-01`, `${c.today.slice(0, 7)}-31`)).sort((a, b) => b.minutes - a.minutes);
  const razem = miesiac.reduce((a, s) => a + s.minutes, 0);
  const udzialy = miesiac.map((s) => (s.minutes / razem) * 100);
  const pct = udzialy.map(Math.floor);
  const reszta = 100 - pct.reduce((a, b) => a + b, 0);
  udzialy
    .map((u, i) => ({ i, r: u - Math.floor(u) }))
    .sort((a, b) => b.r - a.r)
    .slice(0, razem > 0 ? reszta : 0)
    .forEach(({ i }) => (pct[i] += 1));

  // Kolejność odcinków jak w sumie z 8 tygodni (największy sport pierwszy)
  const od = addDays(weekStartOf(c.today, weekStart), -49);
  const wOsmiu = grupuj(wZakresie(zrobione, od, addDays(od, 55)));
  const kolejnosc = wOsmiu.sort((a, b) => b.minutes - a.minutes).map((s) => s.name);
  const weeks = Array.from({ length: 8 }, (_, w) => {
    const start = addDays(od, 7 * w);
    const segments = grupuj(wZakresie(zrobione, start, addDays(start, 6))).sort((a, b) => kolejnosc.indexOf(a.name) - kolejnosc.indexOf(b.name));
    const biezacy = w === 7;
    return {
      label: biezacy ? "ten tydz." : `${Number(start.slice(8, 10))}.${start.slice(5, 7)}`,
      segments,
      minutes: segments.reduce((a, s) => a + s.minutes, 0),
      current: biezacy,
    };
  });

  // Średnia i maksimum z 7 minionych tygodni (z zerami); bez żadnego czasu null
  const minione = weeks.slice(0, 7);
  const suma = minione.reduce((a, w) => a + w.minutes, 0);
  const naj = minione.reduce((a, w) => (w.minutes > a.minutes ? w : a), minione[0]);
  return {
    month: miesiac.map((s, i) => ({ ...s, pct: pct[i] })),
    weeks,
    avgMin: suma > 0 ? Math.round(suma / minione.length) : null,
    max: suma > 0 ? { minutes: naj.minutes, label: naj.label } : null,
  };
}

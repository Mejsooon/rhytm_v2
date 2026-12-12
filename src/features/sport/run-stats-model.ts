// Statystyki biegu (CMRunStats): odczyty miesiąca, 8 tygodni, tempo, tabela miesiąca, rekordy z całej historii
// i rodzaje biegów — czyste funkcje. Miesiąc i 8 tygodni liczą od dziś, rekordy z całej historii.
import { addDays } from "@/features/calendar/view-range";
import type { SportProfile } from "./load-sport";
import { formatDuration, formatKm, formatPace, plPlural, sportStatus, type RunKind, type SportClock, type SportItem, type SportStatus } from "./model";
import { shiftPeriod, weekStartOf } from "./overview-model";
import { miejscownik, nazwaMiesiaca, type Readout } from "./stats-model";
import { liczba, weekModel, type WeekGap } from "./week-model";

const KIND_LABEL: Record<RunKind | "other", string> = {
  easy: "Spokojne",
  long: "Długie",
  intervals: "Interwały",
  tempo: "Tempo",
  race: "Zawody",
  other: "Inne",
};
// „Spokojne”: bez interwałów, tempa i zawodów
const MOCNE: (RunKind | null)[] = ["intervals", "tempo", "race"];

const r1 = (n: number) => Math.round(n * 10) / 10;
const wPlanie = (s: SportStatus) => s === "planned" || s === "live" || s === "toConfirm";
const maPace = (i: SportItem) => !!i.distanceKm && !!i.durationS;
const pace = (i: SportItem) => i.durationS! / i.distanceKm!;
// Do „najszybszego tempa” (odczyt, rekord, plakietka, wyróżniony punkt) liczą się biegi od 1 km: ułamek kilometra dałby bezsensowne tempo
const maRekord = (i: SportItem) => maPace(i) && i.distanceKm! >= 1;
const krotko = (d: string, rok: string) => `${Number(d.slice(8, 10))}.${d.slice(5, 7)}${d.slice(0, 4) === rok ? "" : `.${d.slice(0, 4)}`}`;
const wielka = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

export function runStats(items: SportItem[], p: SportProfile, c: SportClock, easyOnly: boolean) {
  const biegi = items.filter((i) => i.kind === "run");
  const status = new Map(biegi.map((i) => [i.key, sportStatus(i, c)]));
  const zrobione = biegi.filter((i) => status.get(i.key) === "done");
  const rok = c.today.slice(0, 4);
  const miesiac = c.today.slice(0, 7);
  const poprzedni = shiftPeriod("miesiac", c.today, -1).slice(0, 7);
  const kmZ = (lista: SportItem[]) => r1(lista.reduce((a, i) => a + (i.distanceKm ?? 0), 0));

  // Tydzień bieżący i 8 tygodni (ostatni = bieżący): zrobione i w planie osobno
  const odTygodnia = weekStartOf(c.today, p.weekStart);
  const weeks = Array.from({ length: 8 }, (_, w) => {
    const start = addDays(odTygodnia, 7 * (w - 7));
    const wTygodniu = biegi.filter((i) => i.date >= start && i.date <= addDays(start, 6));
    return {
      label: w === 7 ? "ten tydz." : `${Number(start.slice(8, 10))}.${start.slice(5, 7)}`,
      km: kmZ(wTygodniu.filter((i) => status.get(i.key) === "done")),
      plannedKm: kmZ(wTygodniu.filter((i) => wPlanie(status.get(i.key)!))),
      current: w === 7,
    };
  });
  const tydzien = weeks[7];

  // Bieżący miesiąc: zrobione, z czasem i dystansem (tempo)
  const wMiesiacu = biegi.filter((i) => i.date.slice(0, 7) === miesiac);
  const zrobioneMiesiaca = wMiesiacu.filter((i) => status.get(i.key) === "done");
  const zTempem = zrobioneMiesiaca.filter(maPace);
  const kmMiesiaca = kmZ(zrobioneMiesiaca);
  const kmPoprzedniego = kmZ(zrobione.filter((i) => i.date.slice(0, 7) === poprzedni));

  // Wykres tempa: punkty rosnąco po dacie, „Spokojne” zawęża punkty i średnią; średnia ważona dystansem
  const punkty = zTempem
    .filter((i) => !easyOnly || !MOCNE.includes(i.runKind))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.startMin - b.startMin))
    .map((item) => ({ item, paceS: pace(item), best: false }));
  const najszybszy = punkty.reduce<number>((naj, x, k) => (maRekord(x.item) && (naj < 0 || x.paceS < punkty[naj].paceS) ? k : naj), -1);
  if (najszybszy >= 0) punkty[najszybszy].best = true;
  const sumaKm = punkty.reduce((a, x) => a + x.item.distanceKm!, 0);
  const avgS = punkty.length > 0 ? punkty.reduce((a, x) => a + x.item.durationS!, 0) / sumaKm : null;

  // Odczyty
  const najdluzszyM = [...zrobioneMiesiaca].filter((i) => i.distanceKm).sort((a, b) => b.distanceKm! - a.distanceKm!)[0];
  const najszybszyM = [...zTempem.filter(maRekord)].sort((a, b) => pace(a) - pace(b))[0];
  const liczy = (s: SportStatus) => wMiesiacu.filter((i) => status.get(i.key) === s).length;
  const [nZrobionych, nTrwa, nDoPotw, nNiezrobionych] = [liczy("done"), liczy("live"), liczy("toConfirm"), liczy("missed")];
  const goalKm = p.kmGoalOn && p.weeklyKmGoal > 0 ? p.weeklyKmGoal : null;
  const readouts: Readout[] = [
    {
      k: "Km · tydz.", v: liczba(tydzien.km), u: goalKm ? `/ ${liczba(goalKm)} km` : "km", sub: `w planie ${liczba(tydzien.km + tydzien.plannedKm)} km`,
      ...(goalKm && {
        bar: { done: Math.min(100, (tydzien.km / goalKm) * 100), planned: Math.min(100 - Math.min(100, (tydzien.km / goalKm) * 100), (tydzien.plannedKm / goalKm) * 100) },
      }),
    },
    {
      k: `Km · ${nazwaMiesiaca(c.today)}`, v: formatKm(kmMiesiaca), u: "km", sub: "",
      ...(kmPoprzedniego > 0 && kmMiesiaca > kmPoprzedniego && {
        tri: {
          dir: "up" as const,
          h: `+${formatKm(r1(kmMiesiaca - kmPoprzedniego))} km więcej niż w ${miejscownik(`${poprzedni}-01`)}`,
          d: `${wielka(nazwaMiesiaca(`${poprzedni}-01`))}: ${formatKm(kmPoprzedniego)} km, ${nazwaMiesiaca(c.today)}: ${formatKm(kmMiesiaca)} km.`,
        },
      }),
    },
    {
      k: "Śr. tempo", v: avgS === null ? "—" : formatPace(avgS), u: avgS === null ? "" : "/km",
      sub: avgS === null ? "brak biegów z czasem" : easyOnly ? `z ${punkty.length === 1 ? "1 spokojnego" : `${punkty.length} spokojnych`}` : `z ${punkty.length === 1 ? "1 biegu" : `${punkty.length} biegów`}`,
    },
    {
      k: "Najdłuższy", v: najdluzszyM ? formatKm(najdluzszyM.distanceKm!) : "—", u: najdluzszyM ? "km" : "",
      sub: najdluzszyM ? `${najdluzszyM.title} · ${krotko(najdluzszyM.date, rok)}` : "brak biegów",
    },
    {
      k: "Biegi", v: String(nZrobionych + nTrwa + nDoPotw), u: "",
      sub: [
        `${plPlural(nZrobionych, "zrobiony", "zrobione", "zrobionych")}`,
        nTrwa > 0 && `${nTrwa} trwa`,
        nDoPotw > 0 && `${nDoPotw} do potwierdzenia`,
        nNiezrobionych > 0 && plPlural(nNiezrobionych, "niezrobiony", "niezrobione", "niezrobionych"),
      ].filter(Boolean).join(" · "),
    },
    {
      k: "Najszybsze tempo", v: najszybszyM ? formatPace(pace(najszybszyM)) : "—", u: najszybszyM ? "/km" : "",
      sub: najszybszyM ? `${najszybszyM.title} · ${krotko(najszybszyM.date, rok)}` : "brak biegów z czasem",
    },
  ];

  // Rekordy z całej historii
  const zDystansem = zrobione.filter((i) => i.distanceKm);
  const records: { label: string; value: string; when: string }[] = [];
  const naj = [...zDystansem].sort((a, b) => b.distanceKm! - a.distanceKm!)[0];
  if (naj) records.push({ label: "Najdłuższy bieg", value: `${formatKm(naj.distanceKm!)} km`, when: krotko(naj.date, rok) });
  const szybki = [...zrobione.filter(maRekord)].sort((a, b) => pace(a) - pace(b))[0];
  if (szybki) records.push({ label: "Najszybsze tempo", value: `${formatPace(pace(szybki))} /km`, when: krotko(szybki.date, rok) });
  const tygodnie = new Map<string, number>();
  for (const i of zDystansem) {
    const od = weekStartOf(i.date, p.weekStart);
    tygodnie.set(od, (tygodnie.get(od) ?? 0) + i.distanceKm!);
  }
  const [odNaj, kmNaj] = [...tygodnie].sort((a, b) => b[1] - a[1])[0] ?? [];
  if (odNaj !== undefined) {
    const doNaj = addDays(odNaj, 6);
    const [a, z] = [krotko(odNaj, rok), krotko(doNaj, rok)];
    // Ten sam miesiąc i rok: „9–15.11”
    const razem = odNaj.slice(0, 7) === doNaj.slice(0, 7) ? `${Number(odNaj.slice(8, 10))}–${z}` : `${a}–${z}`;
    records.push({ label: "Najwięcej w tygodniu", value: `${formatKm(r1(kmNaj))} km`, when: razem });
  }
  const dziesiec = [...zrobione.filter((i) => i.distanceKm && i.durationS && i.distanceKm >= 9.8 && i.distanceKm <= 10.4)].sort((a, b) => a.durationS! - b.durationS!)[0];
  if (dziesiec) records.push({ label: "Najszybsze 10 km", value: formatDuration(dziesiec.durationS!), when: krotko(dziesiec.date, rok) });

  // Wiersze „rekord” w tabeli: bieg z najdłuższym dystansem i bieg z najszybszym tempem (jedyny bieg nic nie pobił)
  const recordKeys = zrobione.length > 1 ? [naj?.key, szybki?.key].filter((k): k is string => !!k) : [];

  // Rodzaje biegów w miesiącu (km), malejąco
  const rodzaje = new Map<string, number>();
  for (const i of zrobioneMiesiaca.filter((x) => x.distanceKm)) {
    const label = KIND_LABEL[i.runKind ?? "other"];
    rodzaje.set(label, (rodzaje.get(label) ?? 0) + i.distanceKm!);
  }
  const kinds = [...rodzaje].map(([label, km]) => ({ label, km: r1(km) })).sort((a, b) => b.km - a.km);

  // Tabela miesiąca: zrobione, trwające, do potwierdzenia i niezrobione; przyszły plan nie wchodzi
  const rows = wMiesiacu
    .filter((i) => status.get(i.key) !== "planned")
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.startMin - a.startMin));

  // Następny bieg: najbliższy zaplanowany; luka tylko gdy dotyczy biegu
  const next = biegi.filter((i) => status.get(i.key) === "planned").sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.startMin - b.startMin))[0] ?? null;
  const luka = weekModel(items, p, c).gap;
  const gap: WeekGap | null = luka && (luka.action.kind === "extend" || luka.action.what === "run") ? luka : null;

  return { readouts, weeks, pace: { points: punkty, avgS }, rows, records, kinds, next, gap, recordKeys };
}

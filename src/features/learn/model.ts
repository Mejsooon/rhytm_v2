// Nauka: książki, kursy i wspólny tydzień nauki — typy i liczby obu ekranów, czyste funkcje.
import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import { DNI_PELNE, DNI_SKROT } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { formatDuration } from "@/features/habits/text";
import { formatMinutes, plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";

export const PLATFORMS = ["Udemy", "TryHackMe", "Coursera", "Cisco NetAcad", "YouTube", "Inna"] as const;
export type Platform = (typeof PLATFORMS)[number];
// PL z makiety CMLearnCourses: skrót i kolor kafelka kursu
export const PLATFORM_ICON: Record<Platform, { short: string; color: string }> = {
  Udemy: { short: "UD", color: "#a435f0" },
  TryHackMe: { short: "TH", color: "#b91c1c" },
  Coursera: { short: "CO", color: "#1d4ed8" },
  "Cisco NetAcad": { short: "CC", color: "#0e7490" },
  YouTube: { short: "YT", color: "#dc2626" },
  Inna: { short: "KU", color: "#52525b" },
};
// Skrót na kafelku kursu: z platformy, a przy „Inna” dwie pierwsze litery nazwy (`ini` z makiety)
export const courseInitials = (c: Pick<Course, "platform" | "title">): string =>
  (c.platform === "Inna" && c.title.replace(/[^\p{L}]/gu, "").slice(0, 2).toUpperCase()) || PLATFORM_ICON[c.platform].short;

export type BookStatus = "now" | "want" | "read" | "drop";
// Przejęta książka może nie mieć autora; wtedy to sam podpis na ekranie, a nowa dostaje go w danych
export const BEZ_AUTORA = "Autor nieznany";
// ST z makiety CMLearnBooks: nazwa, kropka w menu „Przenieś do” i kolory etykiety
export const BOOK_STATUS: Record<BookStatus, { label: string; dot: string; bg: string; fg: string }> = {
  now: { label: "Czytam", dot: "#2643a8", bg: "#eef2fd", fg: "#2643a8" },
  want: { label: "Do przeczytania", dot: "#a1a1aa", bg: "#f4f4f5", fg: "#52525b" },
  read: { label: "Przeczytane", dot: "#3f7350", bg: "#ecf5ee", fg: "#2f5239" },
  drop: { label: "Porzucone", dot: "#b45309", bg: "#fdf4d7", fg: "#7a5a06" },
};
export type Book = {
  id: string;
  title: string;
  author: string;
  status: BookStatus;
  pages: number | null;
  page: number;
  // tylko książki przejęte ze starej tabeli, dopóki nie mają liczby stron
  pct: number | null;
  rating: number;
  finishedOn: IsoDate | null;
  genreId: string | null;
  note: string;
  createdAt: string;
};
export type Genre = { id: string; name: string; color: string };
export type Term = { id: string; courseId: string; name: string; date: IsoDate; startMin: number | null; done: boolean };
// days: 1 = pn … 7 = nd
export type BlockPlan = { days: number[]; startMin: number; durationMin: number };
export type Course = {
  id: string;
  title: string;
  platform: Platform;
  // pusta nazwa = „Lekcja N”
  lessons: string[];
  done: number;
  lessonMin: number;
  due: IsoDate | null;
  status: "plan" | "active" | "fin";
  finishedOn: IsoDate | null;
  // w trakcie: z bloków w Kalendarzu, inaczej termin czekający na start
  plan: BlockPlan | null;
  nextBlock: { date: IsoDate; startMin: number } | null;
  terms: Term[];
  updatedAt: string;
};
export const COURSE_STATUS: Record<Course["status"], string> = { active: "W trakcie", plan: "Planowane", fin: "Ukończone" };
export type StudyDay = { date: IsoDate; courses: number; reading: number };
export type LearnData = {
  today: IsoDate;
  nowMin: number;
  timezone: string;
  clock: "24" | "12";
  weekStart: "mon" | "sun";
  goalHours: number;
  bookGoal: number;
  books: Book[];
  genres: Genre[];
  courses: Course[];
  week: StudyDay[];
  weekLessons: { date: IsoDate; n: number }[];
  // nazwy aktywnych nawyków „Licz jako czytanie”
  readingHabits: string[];
};
// d to linijka pod wynikiem, sub drobny podpis pod nią; bar w procentach; rows i note do dymka
export type Readout = {
  k: string;
  v: string;
  u: string;
  // v to nazwa, nie liczba
  nazwa?: true;
  bar: number | null;
  d: string;
  // końcówka „d”, która zostaje widoczna, gdy długa nazwa się nie mieści
  dEnd?: string;
  tone: "up" | "dn" | null;
  sub: string;
  rows: { k: string; v: string }[];
  note: string;
};

// 200 → „3:20” i „3 h 20 min”
export const hm = formatDuration;
export const hmLong = formatMinutes;

const suma = (n: number[]) => n.reduce((a, b) => a + b, 0);
const dniDo = (date: IsoDate, today: IsoDate) => Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
// Sama odmieniona nazwa, bo liczba stoi w karcie osobno
const slowo = (n: number, one: string, few: string, many: string) => plPlural(n, one, few, many).slice(String(n).length + 1);
export const tysiace = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const dzienMies = (date: IsoDate) => formatDatePl(date).slice(0, 5);
const przecinek = (n: number) => n.toFixed(1).replace(".", ",");

// COV z makiety
const OKLADKI = ["#2f5239", "#1d3b8f", "#9a3412", "#5b3b8c", "#7a5a06", "#0e7490", "#be185d", "#3f3f46", "#4d7c0f", "#b45309", "#1e40af"];
export function coverColor(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return OKLADKI[h % OKLADKI.length];
}

// 7 dni do dziś, rosnąco. Kurs i dzień: większa z dwóch liczb (bloki albo lekcje); bez kursu wszystko się dodaje.
export function studyWeek(i: {
  today: IsoDate;
  log: { courseId: string | null; date: IsoDate; minutes: number }[];
  blocks: { courseId: string | null; date: IsoDate; minutes: number }[];
  reading: { date: IsoDate; minutes: number }[];
}): StudyDay[] {
  return Array.from({ length: 7 }, (_, n) => {
    const date = addDays(i.today, n - 6);
    const log = i.log.filter((x) => x.date === date);
    const blocks = i.blocks.filter((x) => x.date === date);
    const minuty = (wpisy: typeof log, id: string | null) => suma(wpisy.filter((x) => x.courseId === id).map((x) => x.minutes));
    const kursy = [...new Set([...log, ...blocks].map((x) => x.courseId))];
    return {
      date,
      courses: suma(kursy.map((id) => (id === null ? minuty(log, id) + minuty(blocks, id) : Math.max(minuty(log, id), minuty(blocks, id))))),
      // minuty nawyków mogą mieć ułamek
      reading: Math.round(suma(i.reading.filter((x) => x.date === date).map((x) => x.minutes))),
    };
  });
}

export function bookPct(b: Book): number | null {
  return b.pages ? Math.round((b.page / b.pages) * 100) : b.pct;
}

// read od najdawniej skończonej; months: styczeń … grudzień
export function challenge(d: LearnData): { read: Book[]; goal: number; expected: number; missing: number; perMonth: number | null; months: Book[][] } {
  const [rok, mies, dzien] = d.today.split("-").map(Number);
  const read = d.books
    .filter((b) => b.status === "read" && b.finishedOn?.slice(0, 4) === d.today.slice(0, 4))
    .sort((a, b) => a.finishedOn!.localeCompare(b.finishedOn!));
  const goal = d.bookGoal;
  const dniRoku = dniDo(`${rok + 1}-01-01`, `${rok}-01-01`);
  const expected = (goal * (dniDo(d.today, `${rok}-01-01`) + 1)) / dniRoku;
  const brak = expected - read.length;
  // Miesiące do końca roku razem z dzisiejszym dniem, z dokładnością do pół miesiąca (jak w makiecie), najmniej jeden
  const dniMiesiaca = new Date(Date.UTC(rok, mies, 0)).getUTCDate();
  const miesiace = Math.max(1, Math.round((12 - mies + (dniMiesiaca - dzien + 1) / dniMiesiaca) * 2) / 2);
  return {
    read,
    goal,
    expected,
    missing: read.length < goal && brak >= 0.5 ? Math.ceil(brak) : 0,
    perMonth: read.length < goal ? Math.ceil(((goal - read.length) / miesiace) * 10) / 10 : null,
    months: Array.from({ length: 12 }, (_, m) => read.filter((b) => Number(b.finishedOn!.slice(5, 7)) === m + 1)),
  };
}

// Przeczytane w tym roku według gatunków, „bez gatunku” na końcu; usuniętego gatunku nie ma w d.genres
export function genreShare(d: LearnData): { genre: Genre | null; n: number; pct: number }[] {
  const { read } = challenge(d);
  const znane = new Set(d.genres.map((g) => g.id));
  const ile = (genre: Genre | null) => {
    const n = read.filter((b) => (genre ? b.genreId === genre.id : b.genreId === null || !znane.has(b.genreId))).length;
    return { genre, n, pct: Math.round((n / read.length) * 100) };
  };
  return [...d.genres.map(ile).sort((a, b) => b.n - a.n), ile(null)].filter((g) => g.n > 0);
}

// Nieodhaczone terminy i „Ukończ do” nieukończonych kursów, od najstarszego; tego samego dnia bez godziny na końcu
export function deadlines(courses: Course[], today: IsoDate): { course: Course; term: Term | null; date: IsoDate; startMin: number | null; days: number }[] {
  return courses
    .filter((c) => c.status !== "fin")
    .flatMap((course) => [
      ...(course.due ? [{ course, term: null, date: course.due, startMin: null }] : []),
      ...course.terms.filter((t) => !t.done).map((term) => ({ course, term, date: term.date, startMin: term.startMin })),
    ])
    .sort((a, b) => a.date.localeCompare(b.date) || (a.startMin ?? 1440) - (b.startMin ?? 1440))
    .map((x) => ({ ...x, days: dniDo(x.date, today) }));
}

export function inProgress(d: Pick<LearnData, "books" | "courses">): number {
  return d.books.filter((b) => b.status === "now").length + d.courses.filter((c) => c.status === "active").length;
}

// „11–17.11”, a przez granicę miesiąca „28.11–04.12”
export function weekLabel(week: Pick<StudyDay, "date">[]): string {
  const [od, doDnia] = [week[0].date, week[6].date];
  return `${od.slice(0, 7) === doDnia.slice(0, 7) ? Number(od.slice(8)) : dzienMies(od)}–${dzienMies(doDnia)}`;
}

const dzienKrotko = (date: IsoDate, today: IsoDate) => (date === today ? "dziś" : DNI_SKROT[weekdayOf(date)]);
const cudzyslow = (nazwy: string[]) => nazwy.map((n) => `„${n}”`).join(", ");

// Sześć liczb ekranu książek (CMLearnBooks, tablica ro)
export function booksReadout(d: LearnData): Readout[] {
  const rok = d.today.slice(0, 4);
  const { read, goal, expected, missing } = challenge(d);
  const gotowe = read.length >= goal;
  const teraz = d.books.filter((b) => b.status === "now");
  const chce = d.books.filter((b) => b.status === "want");
  const ocenione = d.books.filter((b) => b.status === "read" && b.rating > 0);
  const dawne = [...new Set(ocenione.flatMap((b) => (b.finishedOn && b.finishedOn.slice(0, 4) < rok ? [b.finishedOn.slice(0, 4)] : [])))].sort();
  const stronyPrzeczytane = suma(read.map((b) => b.pages ?? 0));
  const stronyTeraz = suma(teraz.map((b) => (b.pages ? b.page : 0)));
  const krotko = (b: Book) => b.title.split(":")[0];
  const procent = (b: Book) => {
    const p = bookPct(b);
    return p === null ? "—" : `${p}%`;
  };

  const kursy = suma(d.week.map((x) => x.courses));
  const czytanie = suma(d.week.map((x) => x.reading));
  const razem = kursy + czytanie;
  const cel = d.goalHours * 60;
  const dniKursow = d.week.filter((x) => x.courses > 0).map((x) => `${dzienKrotko(x.date, d.today)} ${hm(x.courses)}`);
  const dniCzytania = d.week.filter((x) => x.reading > 0);
  // Dni pod rząd po tyle samo: „pt–pn po 20 min”, inaczej lista dni
  const rowno = dniCzytania.length > 1 && dniCzytania.every((x, i) => x.reading === dniCzytania[0].reading && x.date === addDays(dniCzytania[0].date, i));
  const opisCzytania = [
    d.readingHabits.length > 0 && `${d.readingHabits.length > 1 ? "nawyki" : "nawyk"} ${cudzyslow(d.readingHabits)}`,
    rowno
      ? `${dzienKrotko(dniCzytania[0].date, d.today)}–${dzienKrotko(dniCzytania[dniCzytania.length - 1].date, d.today)} po ${hmLong(dniCzytania[0].reading)}`
      : dniCzytania.map((x) => `${dzienKrotko(x.date, d.today)} ${hm(x.reading)}`).join(", "),
  ].filter(Boolean);

  return [
    {
      k: `Wyzwanie ${rok}`,
      v: String(read.length),
      u: `/ ${goal}`,
      bar: Math.min(100, Math.round((read.length / goal) * 100)),
      d: gotowe ? "cel osiągnięty" : missing > 0 ? `brakuje ${missing} do tempa` : "w tempie",
      tone: missing > 0 ? "dn" : "up",
      sub: gotowe ? "możesz podnieść cel" : `zostało ${goal - read.length} do końca roku`,
      rows: [
        { k: `Przeczytane w ${rok}`, v: `${read.length} z ${goal}` },
        { k: "Tempo na dziś", v: `${przecinek(expected)} książki` },
        { k: "Ostatnia", v: read.at(-1)?.title ?? "—" },
      ],
      note: "",
    },
    {
      k: "Czytam teraz",
      v: String(teraz.length),
      u: slowo(teraz.length, "książka", "książki", "książek"),
      bar: null,
      d: teraz.map(procent).join(" · ") || "nic w trakcie",
      tone: null,
      sub: teraz.map((b) => krotko(b).split(",")[0]).join(", "),
      rows: teraz.map((b) => ({ k: krotko(b), v: b.pages ? `str. ${b.page} z ${b.pages}` : procent(b) })),
      note:
        teraz.length === 0
          ? "Zacznij książkę z listy „Do przeczytania”."
          : d.readingHabits.length === 0
            ? "Książki liczą strony. Czas czytania doda nawyk „Licz jako czytanie”."
            : `Książki liczą strony. Czas czytania ${d.readingHabits.length > 1 ? "dodają nawyki" : "dodaje nawyk"} ${cudzyslow(d.readingHabits)}.`,
    },
    {
      k: "Strony",
      v: tysiace(stronyPrzeczytane + stronyTeraz),
      u: "str.",
      bar: null,
      d: `w ${rok}, z bieżącymi`,
      tone: null,
      sub: `${tysiace(stronyPrzeczytane)} z przeczytanych`,
      rows: [
        { k: "Przeczytane w całości", v: `${tysiace(stronyPrzeczytane)} str.` },
        { k: "Z książek w trakcie", v: `${tysiace(stronyTeraz)} str.` },
      ],
      note: "",
    },
    {
      k: "Średnia ocena",
      v: ocenione.length > 0 ? przecinek(suma(ocenione.map((b) => b.rating)) / ocenione.length) : "—",
      u: "/ 5",
      bar: null,
      d: plPlural(ocenione.length, "ocena", "oceny", "ocen"),
      tone: null,
      sub: dawne.length > 0 ? `także z ${[...new Set([dawne[0], dawne[dawne.length - 1]])].join("–")}` : "",
      rows: [5, 4, 3, 2, 1].map((n) => ({ k: `${n}★`, v: String(ocenione.filter((b) => b.rating === n).length) })).filter((x) => x.v !== "0"),
      note: "Ocenę zmienisz gwiazdkami w bibliotece.",
    },
    {
      k: "Do przeczytania",
      v: String(chce.length),
      u: "",
      bar: null,
      d: "na półce czeka",
      tone: null,
      sub: `${tysiace(suma(chce.map((b) => b.pages ?? 0)))} str. razem`,
      // Dymek mieści kilka tytułów, a przejęta lista może mieć ich setki
      rows: [...chce.slice(0, 6).map((b) => b.title), ...(chce.length > 6 ? [`i ${chce.length - 6} więcej`] : [])].map((v, i) => ({ k: i ? "" : "Tytuły", v })),
      note: chce.length > 0 ? "" : "Lista jest pusta.",
    },
    {
      k: "Nauka · tydzień",
      v: hm(razem),
      u: `/ ${d.goalHours} h`,
      bar: Math.min(100, Math.round((razem / cel) * 100)),
      d: `kursy ${hm(kursy)}`,
      tone: null,
      sub: `czytanie ${hm(czytanie)} · ${weekLabel(d.week)}`,
      rows: [
        { k: "Tydzień", v: weekLabel(d.week) },
        { k: "Kursy", v: hmLong(kursy) },
        { k: "Czytanie", v: hmLong(czytanie) },
        { k: razem < cel ? `Do celu ${d.goalHours} h brakuje` : `Ponad cel ${d.goalHours} h`, v: hmLong(Math.abs(cel - razem)) },
      ],
      note: `Kursy: ${dniKursow.join(", ") || "jeszcze nic"} (lekcje i bloki „Kursy” w Kalendarzu). Czytanie: ${
        opisCzytania.join(", ") || "minuty z nawyku „Licz jako czytanie”, którego jeszcze nie masz"
      }.`,
    },
  ];
}

// „środa 20:00”, krótko „śr. 20:00”. Od siódmego dnia sam dzień tygodnia znaczyłby najbliższy, więc jest data
export function blockLabel(b: { date: IsoDate; startMin: number }, d: Pick<LearnData, "today" | "clock">, krotko = false): string {
  const godzina = formatClockTime(Math.floor(b.startMin / 60), b.startMin % 60, d.clock);
  if (dniDo(b.date, d.today) >= 7) return `${dzienMies(b.date)}, ${godzina}`;
  return `${krotko ? `${DNI_SKROT[weekdayOf(b.date)]}.` : DNI_PELNE[weekdayOf(b.date)].toLowerCase()} ${godzina}`;
}

// Kurs w „Kontynuuj naukę”: ostatnio wybrany, a gdy nie jest już w trakcie, pierwszy aktywny
export function featuredCourse(courses: Course[], id?: string | null): Course | undefined {
  const wTrakcie = courses.filter((c) => c.status === "active");
  return wTrakcie.find((c) => c.id === id) ?? wTrakcie[0];
}

// Sześć liczb ekranu kursów (CMLearnCourses, tablica ro). „Następna lekcja” dotyczy kursu z „Kontynuuj naukę”.
export function coursesReadout(d: LearnData, featuredId?: string | null): Readout[] {
  const wTrakcie = d.courses.filter((c) => c.status === "active");
  const plan = d.courses.filter((c) => c.status === "plan").length;
  const ukonczone = d.courses.filter((c) => c.status === "fin");
  const ostatni = ukonczone.reduce<Course | null>((a, c) => (a === null || (c.finishedOn ?? "") > (a.finishedOn ?? "") ? c : a), null);
  const teraz = d.books.filter((b) => b.status === "now").length;
  const godzina = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, d.clock);

  // Nazwa przed „ — ” idzie do wyniku, reszta do opisu
  const kurs = featuredCourse(d.courses, featuredId);
  const nazwa = kurs?.lessons[kurs.done];
  const [glowna, ...reszta] = kurs ? (nazwa || `Lekcja ${kurs.done + 1}`).split(" — ") : ["—"];
  const blok = kurs?.nextBlock;
  const kiedyBlok = blok ? blockLabel(blok, d, true) : "bez bloku";

  const lekcje = suma(d.weekLessons.map((x) => x.n));
  const dlugosci = wTrakcie.map((c) => c.lessonMin);
  const terminy = deadlines(d.courses, d.today);
  const termin = terminy.find((x) => x.days >= 0);
  const terminGodzina = termin && termin.startMin !== null ? `, ${godzina(termin.startMin)}` : "";
  const terminKurs = !termin
    ? ""
    : termin.term
      ? termin.course.title
      : termin.course.status === "plan"
        ? "nie zaczęty"
        : `zostało ${plPlural(termin.course.lessons.length - termin.course.done, "lekcja", "lekcje", "lekcji")}`;

  const kursy = suma(d.week.map((x) => x.courses));
  const czytanie = suma(d.week.map((x) => x.reading));
  const razem = kursy + czytanie;
  const cel = d.goalHours * 60;
  const procent = Math.round((razem / cel) * 100);
  const bezNawyku = d.readingHabits.length === 0 && czytanie === 0;
  const dniCzytania = d.week.filter((x) => x.reading > 0).map((x) => x.reading);
  const poRowno = dniCzytania.length > 0 && dniCzytania.every((m) => m === dniCzytania[0]) ? `, ${dniCzytania.length} × ${hmLong(dniCzytania[0])}` : "";
  const skadCzytanie = bezNawyku
    ? "minuty z nawyku „Licz jako czytanie”, którego jeszcze nie masz"
    : `minuty z ${d.readingHabits.length > 1 ? "nawyków" : "nawyku"} ${cudzyslow(d.readingHabits) || "„Licz jako czytanie”"}${poRowno}`;

  return [
    {
      k: "W trakcie",
      v: String(wTrakcie.length),
      u: `z ${d.courses.length}`,
      bar: null,
      d: plPlural(plan, "planowany", "planowane", "planowanych"),
      tone: null,
      sub: `+ ${plPlural(teraz, "książka", "książki", "książek")} = ${inProgress(d)} w toku`,
      rows: [
        { k: "Kursy W trakcie", v: String(wTrakcie.length) },
        { k: "Ukończone", v: String(ukonczone.length) },
        { k: "Czytane książki", v: String(teraz) },
        { k: "Licznik „Nauka”", v: String(inProgress(d)) },
      ],
      note: "Ukończone są w zakładce obok. Kursy w trakcie razem z czytanymi książkami dają licznik „Nauka” w pasku bocznym.",
    },
    {
      k: "Następna lekcja",
      v: glowna,
      u: "",
      nazwa: kurs && true,
      bar: null,
      d: kurs ? (reszta.length > 0 ? `${reszta.join(" — ")} · ${kiedyBlok}` : kiedyBlok) : "brak kursu w trakcie",
      tone: kurs ? "up" : null,
      sub: kurs ? `${nazwa ? `lekcja ${kurs.done + 1} ` : ""}z ${kurs.lessons.length} · ${kurs.lessonMin} min` : "",
      rows: blok
        ? [
            { k: "Najbliższy blok", v: blockLabel(blok, d) },
            { k: "Kategoria", v: "Kursy" },
          ]
        : [],
      note: !kurs ? "Zacznij kurs, żeby zaplanować lekcję." : blok ? "" : "Termin ustawisz w panelu kursu: Wszystkie lekcje → Bloki nauki.",
    },
    {
      k: "Lekcje w tygodniu",
      v: String(lekcje),
      u: slowo(lekcje, "lekcja", "lekcje", "lekcji"),
      bar: null,
      d: `${hmLong(kursy)} kursów`,
      tone: "up",
      sub: d.weekLessons.filter((x) => x.n > 0).map((x) => `${dzienKrotko(x.date, d.today)} ${x.n}`).join(" · "),
      rows: [
        { k: "Ukończone lekcje", v: String(lekcje) },
        { k: "Okres", v: "7 dni do dziś" },
        ...(dlugosci.length > 0 ? [{ k: "Jedna lekcja", v: `${[...new Set([Math.min(...dlugosci), Math.max(...dlugosci)])].join("–")} min` }] : []),
      ],
      note: "Wliczają się w czas nauki.",
    },
    {
      k: "Najbliższy termin",
      v: termin ? String(termin.days) : "—",
      u: termin ? slowo(termin.days, "dzień", "dni", "dni") : "",
      bar: null,
      d: termin ? (termin.term?.name ?? termin.course.title) : terminy.length > 0 ? `${terminy.length} po terminie` : "brak terminów",
      tone: !termin && terminy.length > 0 ? "dn" : null,
      sub: termin ? `${dzienMies(termin.date)}${terminGodzina} · ${terminKurs}` : "",
      rows: termin
        ? [
            { k: "Kurs", v: termin.course.title },
            { k: "Termin", v: formatDatePl(termin.date) + terminGodzina },
            { k: "Wszystkich terminów", v: String(terminy.length) },
          ]
        : [],
      note: termin ? "" : terminy.length > 0 ? "Wszystkie terminy już minęły." : "Żaden kurs nie ma terminu.",
    },
    {
      k: "Certyfikaty",
      v: String(ukonczone.length),
      u: "",
      bar: null,
      d: ostatni?.finishedOn ? `ostatni ${dzienMies(ostatni.finishedOn)}` : "jeszcze żaden",
      tone: null,
      sub: ostatni?.title ?? "",
      rows: [],
      note: "Ukończenie ostatniej lekcji kursu dodaje certyfikat do panelu 06.",
    },
    {
      k: "Nauka · tydzień",
      v: hm(razem),
      u: `/ ${d.goalHours} h`,
      bar: Math.min(100, procent),
      d: `${procent}% · ${razem >= cel ? "cel osiągnięty" : `zostało ${hm(cel - razem)}`}`,
      tone: razem >= cel ? "up" : null,
      sub: "",
      rows: [
        { k: "Kursy", v: hmLong(kursy) },
        { k: "Czytanie", v: bezNawyku ? "brak nawyku" : hmLong(czytanie) },
      ],
      note: `Kursy to lekcje i bloki Kursy w Kalendarzu, czytanie to ${skadCzytanie}. Ta sama liczba na planszy Książki.`,
    },
  ];
}

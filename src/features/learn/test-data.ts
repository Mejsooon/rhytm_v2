// Dane testowe Nauki z makiet CMLearnBooks i CMLearnCourses (dziś = wtorek 17.11.2026, 16:40).
// Wspólne dla testów reguł i ekranów oraz stron podglądowych.
import type { Book, Course, Genre, LearnData } from "./model";

export const DZIS = "2026-11-17";

// GS z makiety; id = nazwa
export const GATUNKI: Genre[] = (
  [
    ["Rozwój", "#6b9a78"], ["Bezpieczeństwo", "#2f5239"], ["Finanse", "#e2b53c"], ["Biznes", "#8ea3e0"], ["Fantastyka", "#c9b3e6"],
    ["Programowanie", "#e9a46b"], ["Historia", "#a8a29e"], ["Kryminał", "#b4534b"], ["Biografia", "#4b86a6"], ["Powieść", "#d58bb0"],
  ] as const
).map(([name, color]) => ({ id: name, name, color }));

export const ksiazka = (o: Partial<Book> = {}): Book => ({
  id: "x",
  title: "Test",
  author: "Autor",
  status: "want",
  pages: 100,
  page: 0,
  pct: null,
  rating: 0,
  finishedOn: null,
  genreId: null,
  note: "",
  createdAt: "2026-10-01T12:00:00+00:00",
  ...o,
});

// BASE z makiety CMLearnBooks: tytuł, autor, status, strony, strona, ocena, data, gatunek
export const KSIAZKI: Book[] = (
  [
    ["Atomic Habits", "James Clear", "now", 320, 142, 0, null, "Rozwój"],
    ["Hacking: The Art of Exploitation", "Jon Erickson", "now", 488, 96, 0, null, "Bezpieczeństwo"],
    ["Psychologia pieniędzy", "Morgan Housel", "read", 256, 256, 5, "2026-11-02", "Finanse"],
    ["Deep Work", "Cal Newport", "read", 296, 296, 4, "2026-10-12", "Rozwój"],
    ["Zero to One", "Peter Thiel", "read", 224, 224, 4, "2026-08-28", "Biznes"],
    ["Diuna", "Frank Herbert", "read", 712, 712, 5, "2026-06-15", "Fantastyka"],
    ["The Pragmatic Programmer", "D. Thomas, A. Hunt", "read", 352, 352, 3, "2026-04-20", "Programowanie"],
    ["Ostatnie życzenie", "Andrzej Sapkowski", "read", 332, 332, 4, "2026-02-03", null],
    ["Sapiens", "Yuval Noah Harari", "read", 544, 544, 4, "2025-12-11", "Historia"],
    ["The Web Application Hacker’s Handbook", "D. Stuttard, M. Pinto", "want", 912, 0, 0, null, "Bezpieczeństwo"],
    ["Clean Code", "Robert C. Martin", "want", 464, 0, 0, null, null],
    ["Mindset", "Carol Dweck", "drop", 320, 88, 0, null, "Rozwój"],
  ] as const
).map(([title, author, status, pages, page, rating, finishedOn, genreId], i) =>
  ksiazka({ id: `b${i + 1}`, title, author, status, pages, page, rating, finishedOn, genreId, createdAt: `2026-10-${String(i + 1).padStart(2, "0")}T12:00:00+00:00` }),
);

export const kurs = (o: Partial<Course> = {}): Course => ({
  id: "k",
  title: "Kurs",
  platform: "Udemy",
  lessons: Array.from({ length: 10 }, () => ""),
  done: 0,
  lessonMin: 30,
  due: null,
  status: "active",
  finishedOn: null,
  plan: null,
  nextBlock: null,
  terms: [],
  updatedAt: "2026-11-01T12:00:00+00:00",
  ...o,
});

const bezNazw = (n: number) => Array.from({ length: n }, () => "");

// BASE, L0 i TM0 z makiety CMLearnCourses
export const KURSY: Course[] = [
  kurs({
    id: "jpt",
    title: "Jr Penetration Tester",
    platform: "TryHackMe",
    lessons: [
      "Wprowadzenie do pentestów", "Etyka i zakres testów", "Metodologia: rozpoznanie", "Nmap — skanowanie portów", "Nmap — skrypty NSE",
      "Enumeracja usług", "Protokoły sieciowe", "Web — jak działa HTTP", "OWASP Top 10 — przegląd", "Content discovery", "Subdomain enumeration",
      "Uwierzytelnianie — błędy", "IDOR", "File inclusion", "Burp Suite — podstawy", "Burp Suite — Repeater", "Burp Suite — Intruder",
      "SQL injection", "XSS", "Command injection", "SSRF", "Metasploit — wprowadzenie", "Metasploit — exploitation", "Reverse i bind shell",
      "Eskalacja uprawnień Linux", "Eskalacja uprawnień Windows", "Hasła — łamanie hashy", "Raportowanie", "Pokój ćwiczeniowy 1",
      "Pokój ćwiczeniowy 2", "Pokój ćwiczeniowy 3", "Egzamin końcowy",
    ],
    done: 14,
    lessonMin: 45,
    due: "2027-01-31",
    plan: { days: [3], startMin: 1200, durationMin: 45 },
    nextBlock: { date: "2026-11-18", startMin: 1200 },
  }),
  kurs({
    id: "py",
    title: "Python od podstaw",
    lessons: [
      "Instalacja i pierwsze kroki", ...Array.from({ length: 40 }, (_, i) => `Temat ${i + 2}`), "Słowniki i zbiory", "Słowniki — metody",
      "Funkcje — argumenty", "Funkcje — zakres zmiennych", "Moduły i pakiety", "Pliki — odczyt", "Pliki — zapis", "Wyjątki", "Klasy — podstawy",
      "Klasy — dziedziczenie", "Generatory", "Dekoratory", "Testy z pytest", "Wirtualne środowiska", "Requests i API", "Projekt: parser logów",
      "Projekt: CLI", "Projekt: API z FastAPI", "Podsumowanie", "Quiz końcowy", "Bonus: typowanie", "Bonus: asyncio", "Certyfikat",
    ],
    done: 41,
    lessonMin: 20,
    plan: { days: [5], startMin: 1140, durationMin: 30 },
    nextBlock: { date: "2026-11-20", startMin: 1140 },
  }),
  kurs({
    id: "net",
    title: "Sieci komputerowe — CCNA 1",
    platform: "Cisco NetAcad",
    lessons: [
      "Sieci wokół nas", "Podstawowa łączność", "Protokoły i modele", "Warstwa fizyczna", "Systemy liczbowe", "Warstwa łącza danych",
      "Przełączanie Ethernet", "Adresacja IPv4", "Podsieci IPv4", "Adresacja IPv6", "ICMP", "Warstwa transportowa", "Warstwa aplikacji",
      "Bezpieczeństwo sieci", "Budowa małej sieci", "Konfiguracja urządzeń", "Egzamin końcowy",
    ],
    done: 6,
    lessonMin: 60,
    due: "2026-12-20",
    plan: { days: [7], startMin: 600, durationMin: 60 },
    nextBlock: { date: "2026-11-22", startMin: 600 },
    terms: [
      { id: "m6", courseId: "net", name: "Test modułu 6", date: "2026-11-05", startMin: null, done: true },
      { id: "m7", courseId: "net", name: "Test modułu 7", date: "2026-11-19", startMin: 1020, done: false },
      { id: "m8", courseId: "net", name: "Test modułu 8", date: "2026-12-09", startMin: null, done: false },
    ],
  }),
  kurs({
    id: "fr",
    title: "Framer dla projektantów",
    platform: "Inna",
    lessons: [
      "Interfejs Framera", "Stack i layout", "Komponenty", "Warianty", "Interakcje", "CMS", "Responsywność", "Animacje", "SEO", "Publikacja",
      "Własna domena", "Projekt końcowy",
    ],
    lessonMin: 25,
    status: "plan",
  }),
  kurs({ id: "mat", title: "Matematyka dyskretna", platform: "YouTube", lessons: bezNazw(20), status: "plan", due: "2026-11-23" }),
  kurs({ id: "lin", title: "Linux Fundamentals", platform: "TryHackMe", lessons: bezNazw(9), done: 9, status: "fin", finishedOn: "2026-11-03" }),
  kurs({ id: "git", title: "Git i GitHub", lessons: bezNazw(18), done: 18, lessonMin: 20, status: "fin", finishedOn: "2026-10-14" }),
];

// DAYS z makiety: śr–wt, kursy 2:00 i czytanie 1:20
export const learnData = (o: Partial<LearnData> = {}): LearnData => ({
  today: DZIS,
  nowMin: 1000,
  timezone: "Europe/Warsaw",
  clock: "24",
  weekStart: "mon",
  goalHours: 5,
  bookGoal: 12,
  books: KSIAZKI,
  genres: GATUNKI,
  courses: KURSY,
  week: [
    { date: "2026-11-11", courses: 0, reading: 0 },
    { date: "2026-11-12", courses: 0, reading: 0 },
    { date: "2026-11-13", courses: 0, reading: 20 },
    { date: "2026-11-14", courses: 0, reading: 20 },
    { date: "2026-11-15", courses: 0, reading: 20 },
    { date: "2026-11-16", courses: 90, reading: 20 },
    { date: "2026-11-17", courses: 30, reading: 0 },
  ],
  weekLessons: [
    { date: "2026-11-16", n: 3 },
    { date: "2026-11-17", n: 1 },
  ],
  readingHabits: ["Czytanie 20 min"],
  ...o,
});

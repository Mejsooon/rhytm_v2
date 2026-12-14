// Pieniądze: kwoty, limity z historią, liczby miesiąca i teksty odczytu obu ekranów — czyste funkcje.
// Kwoty to całe grosze; złotówki są tylko w bazie i w gotowych tekstach.
import { formatDatePl, MIESIACE, type IsoDate } from "@/components/controls/calendar-math";
import { MIESIACE_DOP } from "@/features/calendar/pl";
import { addDays } from "@/features/calendar/view-range";
import { shortDate } from "@/features/habits/text";
import { plPlural } from "@/features/sport/model";
import { miejscownik, type Readout } from "@/features/sport/stats-model";
import { monthBounds } from "@/features/today/model";
import { renewalsBetween, subscriptionFields, subsTotals, upcomingRenewals, type Subscription, type SubscriptionsData } from "./subscriptions";

export type Account = {
  id: string;
  name: string;
  kind: "own" | "card" | "cash" | "savings";
  bank: string;
  startDate: IsoDate | null;
  // chwila ustawienia salda startowego, z dokładnością bazy
  startSetAt: string | null;
  // stan na koniec oglądanego miesiąca (w bieżącym = balanceToday); null = bez salda albo konto zaczęte później
  balance: number | null;
  balanceToday: number | null;
  archived: boolean;
  hasTx: boolean;
};
export type Category = { id: string; name: string; color: string; system: "fixed" | "trip" | "other" | null };
export type Tx = {
  id: string;
  kind: "expense" | "income" | "transfer" | "correction";
  date: IsoDate;
  description: string;
  // dodatnia; ujemne bywają tylko korekta i zwrot z wyjazdu (wydatek)
  amount: number;
  categoryId: string | null;
  incomeOther: boolean;
  accountId: string;
  toAccountId: string | null;
  tripId: string | null;
  // płatność albo zwrot żywej rezerwacji z Podróży
  bookingId: string | null;
  // zapłata zostawiona po usuniętej rezerwacji: zwykły wydatek wyjazdu z dopiskiem
  cancelled?: boolean;
  renewal: boolean;
  // z wyciągu banku
  imported: boolean;
  createdAt: string;
};
export type LimitRow = { categoryId: string; month: string; amount: number | null };
export type MonthTotal = { month: string; kind: Tx["kind"]; categoryId: string | null; total: number; n: number };
// Wyjazd spoza Kosza, liczony w Pieniądzach; paid = wszystkie jego zapłaty minus zwroty, także z innych miesięcy
export type MoneyTrip = { id: string; title: string; start: IsoDate; end: IsoDate; budget: number; paid: number };
// Nieopłacona rezerwacja z terminem w ciągu 30 dni; amount = ile zostało do zapłaty
export type DueBooking = { id: string; tripId: string; tripTitle: string; name: string; date: IsoDate; amount: number };
export type MoneyData = {
  today: IsoDate;
  month: string;
  firstMonth: string;
  weekStart: "mon" | "sun";
  // symbol, np. „zł”
  currency: string;
  showRenewals: boolean;
  todayRenewals: boolean;
  accounts: Account[];
  defaultAccountId: string;
  categories: Category[];
  limits: LimitRow[];
  totals: MonthTotal[];
  // transakcje oglądanego miesiąca od najnowszych
  txs: Tx[];
  // od najwcześniejszego
  trips: MoneyTrip[];
  due: DueBooking[];
  subs: SubscriptionsData;
};

export type MonthStats = {
  past: boolean;
  day: number;
  days: number;
  daysLeft: number;
  income: number;
  spent: number;
  left: number;
  fixedPaid: number;
  fixedLeft: number;
  // kategoria „Podróże”: w „Wydane”, ale poza słupkami, limitem dziennym, tempem i porównaniami
  trips: number;
  // wydatki z kont oszczędnościowych: nie zmniejszają „Zostało do wydania”
  fromSavings: number;
  // wyjazd do paska w Budżetach: najpóźniejszy z tych, które mają transakcje w tym miesiącu
  trip: MoneyTrip | null;
  limitSum: number;
  // wydane w kategoriach z limitem i ich plan na dziś
  paced: number;
  expected: number | null;
  // zapas do planu na dziś, a w zamkniętym miesiącu do sumy limitów (minus = za szybko); bez limitów null
  pace: number | null;
  dayLimit: number | null;
  byCategory: { category: Category; spent: number; n: number; limit: number | null; auto: boolean }[];
  // txs także z podróżami, kwoty bez nich
  // trips: podróże dnia, poza limitem
  perDay: { day: number; free: number; fixed: number; trips: number; noLimit: number; txs: Tx[] }[];
  over: { category: Category; by: number }[];
};
// note to linijka pod wynikiem, sub drobny podpis pod nią; bar w procentach
export type MoneyReadout = {
  k: string;
  v: string;
  u: string;
  // v to nazwa, nie liczba: krój tekstowy, za długa kończy się wielokropkiem
  nazwa?: boolean;
  // v to „3:20”, a zmiana ma się przeliczyć
  czas?: boolean;
  note?: string;
  noteTone?: "up" | "down";
  sub?: string;
  bar?: number;
  tri?: Readout["tri"];
  tip: { rows: { k: string; v: string }[]; note?: string };
};

// Waluty profilu
export const SYMBOLE: Record<string, string> = { PLN: "zł", EUR: "€", USD: "$", GBP: "£" };

export function toGrosze(v: number): number {
  return Math.round(v * 100);
}

// „−1 234,56” z twardą spacją, bez waluty
export function liczba(gr: number, decimals: 0 | 2 = 2): string {
  const n = Math.round(Math.abs(gr) / (decimals === 0 ? 100 : 1));
  const cale = String(decimals === 0 ? n : Math.floor(n / 100)).replace(/\B(?=(\d{3})+$)/g, " ");
  return `${gr < 0 && n > 0 ? "−" : ""}${cale}${decimals === 0 ? "" : `,${String(n % 100).padStart(2, "0")}`}`;
}

export function formatZl(gr: number, currency: string, decimals: 0 | 2 = 2): string {
  return `${liczba(gr, decimals)} ${currency}`;
}

// Kwota wpisana przez użytkownika w groszach; null = to nie jest kwota z najwyżej 2 miejscami po przecinku
export function parseAmount(s: string): number | null {
  const m = /^([-−]?)(\d+)(?:[.,](\d{1,2}))?$/.exec(s.replace(/\s/g, ""));
  if (!m) return null;
  const gr = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0"));
  return m[1] ? 0 - gr : gr;
}

// Obowiązuje najnowszy wpis nie późniejszy niż miesiąc; jego kwota null = bez limitu
export function limitOn(limits: LimitRow[], categoryId: string, month: string): number | null {
  let wpis: LimitRow | null = null;
  for (const l of limits) {
    if (l.categoryId === categoryId && l.month <= month && (wpis === null || l.month > wpis.month)) wpis = l;
  }
  return wpis?.amount ?? null;
}

// Odnowienia od jutra (dzisiejsze jest już transakcją) do końca miesiąca
function renewalsLeft(d: MoneyData, month: string): number {
  if (month < d.today.slice(0, 7)) return 0;
  return renewalsBetween(d.subs.subs, addDays(d.today, 1), monthBounds(month).to).reduce((a, o) => a + (o.sub.price ?? 0), 0);
}

// Limit kategorii przy podanych wydatkach; „Stałe płatności” bez ręcznej kwoty: zapłacone + odnowienia do końca miesiąca
export function categoryLimit(d: MoneyData, category: Category, month: string, spent: number): { limit: number | null; auto: boolean } {
  if (category.system === "trip") return { limit: null, auto: false };
  const reczny = limitOn(d.limits, category.id, month);
  const auto = category.system === "fixed" && reczny === null;
  return { limit: auto ? spent + renewalsLeft(d, month) || null : reczny, auto };
}

const suma = (txs: Tx[]) => txs.reduce((a, t) => a + t.amount, 0);

export function monthStats(d: MoneyData): MonthStats {
  const past = d.month < d.today.slice(0, 7);
  const koniec = monthBounds(d.month).to;
  const days = Number(koniec.slice(8));
  const day = past ? days : Number(d.today.slice(8));

  const wydatki = d.txs.filter((t) => t.kind === "expense");
  const income = suma(d.txs.filter((t) => t.kind === "income"));
  const spent = suma(wydatki);
  const staleId = d.categories.find((c) => c.system === "fixed")?.id;
  const fixedPaid = suma(wydatki.filter((t) => t.categoryId === staleId));
  const fixedLeft = renewalsLeft(d, d.month);
  const podrozeId = d.categories.find((c) => c.system === "trip")?.id;
  const trips = suma(wydatki.filter((t) => t.categoryId === podrozeId));
  const oszczednosci = new Set(d.accounts.filter((a) => a.kind === "savings").map((a) => a.id));
  const fromSavings = suma(wydatki.filter((t) => oszczednosci.has(t.accountId)));

  const byCategory = d.categories.map((category) => {
    const jej = wydatki.filter((t) => t.categoryId === category.id);
    const wydane = suma(jej);
    return { category, spent: wydane, n: jej.length, ...categoryLimit(d, category, d.month, wydane) };
  });
  const zLimitem = byCategory.filter((c) => c.limit !== null);
  const zmienne = zLimitem.filter((c) => c.category.system !== "fixed");
  const limitSum = zLimitem.reduce((a, c) => a + (c.limit ?? 0), 0);
  const paced = zLimitem.reduce((a, c) => a + c.spent, 0);
  const expected = zmienne.length > 0 ? Math.round((limitSum * day) / days) : null;
  const bezLimitu = new Set(byCategory.filter((c) => c.limit === null).map((c) => c.category.id));

  return {
    past,
    day,
    days,
    daysLeft: days - day,
    income,
    spent,
    left: income - spent + fromSavings,
    fixedPaid,
    fixedLeft,
    trips,
    fromSavings,
    trip: d.trips.findLast((w) => wydatki.some((t) => t.tripId === w.id)) ?? null,
    limitSum,
    paced,
    expected,
    pace: expected === null ? null : expected - paced,
    dayLimit: zmienne.length > 0 ? Math.round(zmienne.reduce((a, c) => a + (c.limit ?? 0), 0) / days) : null,
    byCategory,
    perDay: Array.from({ length: days }, (_, i) => {
      const txs = wydatki.filter((t) => Number(t.date.slice(8)) === i + 1);
      const free = txs.filter((t) => t.categoryId !== staleId && t.categoryId !== podrozeId);
      return {
        day: i + 1,
        free: suma(free),
        fixed: suma(txs.filter((t) => t.categoryId === staleId)),
        trips: suma(txs.filter((t) => t.categoryId === podrozeId)),
        noLimit: suma(free.filter((t) => bezLimitu.has(t.categoryId ?? ""))),
        txs,
      };
    }),
    over: zLimitem.flatMap((c) => (c.spent > (c.limit ?? 0) ? [{ category: c.category, by: c.spent - (c.limit ?? 0) }] : [])),
  };
}

// „18.11”
export const dzienMies = (date: IsoDate) => formatDatePl(date).slice(0, 5);
export const kiedy = (days: number) => (days === 0 ? "dziś" : days === 1 ? "jutro" : `za ${days} dni`);
// „przypomnienie 30.11”: dzień przed płatnością
export const przypomnienie = (s: Subscription) =>
  !s.remind || s.next === null ? "bez przypomnienia" : `przypomnienie ${s.days === 1 ? "dziś" : dzienMies(addDays(s.next, -1))}`;
const procent = (a: number, b: number) => Math.round((a / b) * 100);
// „w listopadzie”, „we wrześniu”
export const wMiesiacu = (month: string) => `${month.endsWith("-09") ? "we" : "w"} ${miejscownik(month)}`;
export const poprzedni = (month: string) => addDays(`${month}-01`, -1).slice(0, 7);
const nazwaKrotka = (t: Tx) => t.description.split(",")[0];
// Najbliższe odnowienie (ta sama definicja co na Dziś i w Ctrl K), ale nie dalej niż za 30 dni
const najblizsze = (d: MoneyData) => {
  const next = subsTotals(d.subs.subs).next;
  return next !== null && next.next !== null && next.days !== null && next.days <= 30 ? { ...next, next: next.next, days: next.days } : null;
};

// „Najbliższe płatności” (30 dni): odnowienia subskrypcji i nieopłacone rezerwacje z Podróży, rosnąco
export function upcomingPayments(d: MoneyData): { id: string; date: IsoDate; days: number; name: string; amount: number; sub: Subscription | null; booking: DueBooking | null }[] {
  return [
    ...upcomingRenewals(d.subs.subs, d.today).map(({ sub, date, days }) => ({ id: `${sub.rowId} ${date}`, date, days, name: sub.name, amount: sub.price ?? 0, sub, booking: null })),
    ...d.due.map((booking) => ({
      id: booking.id,
      date: booking.date,
      days: Math.round((Date.parse(booking.date) - Date.parse(d.today)) / 86_400_000),
      name: booking.name,
      amount: booking.amount,
      sub: null,
      booking,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));
}

// Zmiana względem poprzedniego miesiąca, wydatki bez podróży; „=” gdy różnica zaokrągla się do 0%, bez danych nie ma znaczka
function zmiana(d: MoneyData, kind: "income" | "expense", teraz: number, wiecejDobrze: boolean): Readout["tri"] {
  const pop = poprzedni(d.month);
  const podrozeId = d.categories.find((c) => c.system === "trip")?.id;
  const przed = d.totals
    .filter((t) => t.month === pop && t.kind === kind && (podrozeId === undefined || t.categoryId !== podrozeId))
    .reduce((a, t) => a + t.total, 0);
  if (przed <= 0) return undefined;
  const pct = Math.abs(procent(teraz - przed, przed));
  const wiecej = teraz > przed;
  const w = wMiesiacu(d.month);
  return {
    dir: pct === 0 ? "eq" : wiecej === wiecejDobrze ? "up" : "dn",
    h: pct === 0 ? `Tyle samo co ${wMiesiacu(pop)}` : `${wiecej ? "+" : "−"}${pct}% ${wiecej ? "więcej" : "mniej"} niż ${wMiesiacu(pop)}`,
    d: `W${w.slice(1)} ${formatZl(teraz, d.currency, 0)}, ${wMiesiacu(pop)} ${formatZl(przed, d.currency, 0)}.`,
  };
}

// Sześć liczb miesiąca: inny zestaw w bieżącym, inny w zamkniętym (CMMoney, tablica ro)
export function monthReadout(d: MoneyData, s: MonthStats): MoneyReadout[] {
  const zl = (gr: number, dec?: 0 | 2) => formatZl(gr, d.currency, dec);
  const u = d.currency;
  const w = wMiesiacu(d.month);
  const doKonca = dzienMies(monthBounds(d.month).to);
  const wplywy = d.txs.filter((t) => t.kind === "income");
  const ileWydatkow = String(d.txs.filter((t) => t.kind === "expense").length);
  const ileStalych = s.byCategory.find((c) => c.category.system === "fixed")?.n ?? 0;
  const poOdnowieniach = s.left - s.fixedLeft;

  const przychody: MoneyReadout = {
    k: "Przychody",
    v: liczba(s.income, 0),
    u,
    sub: `${plPlural(wplywy.length, "wpływ", "wpływy", "wpływów")}${s.past ? "" : ` ${w}`}`,
    tri: zmiana(d, "income", s.income, true),
    tip: { rows: wplywy.map((t) => ({ k: `${nazwaKrotka(t)} (${shortDate(t.date)})`, v: zl(t.amount, 0) })) },
  };
  const udzial = Math.max(0, procent(s.left, s.income));
  const zostaje: MoneyReadout =
    s.income === 0
      ? { k: "Zostaje z przychodów", v: "—", u: "", note: "brak przychodów", tip: { rows: [{ k: "Zostało", v: zl(s.left) }] } }
      : {
          k: "Zostaje z przychodów",
          v: String(udzial),
          u: "%",
          bar: Math.min(100, udzial),
          note: `${zl(s.left, 0)} z ${zl(s.income, 0)}`,
          tip: {
            rows: [
              { k: "Zostało", v: zl(s.left) },
              { k: "Z przychodów", v: zl(s.income) },
              ...(s.past ? [] : [{ k: `Po odnowieniach do ${doKonca}`, v: `${Math.max(0, procent(poOdnowieniach, s.income))}%` }]),
            ],
          },
        };
  const bilans = [
    { k: "Przychody", v: zl(s.income) },
    { k: "Minus wydane", v: zl(s.spent) },
    ...(s.fromSavings !== 0 ? [{ k: "Opłacone z oszczędności", v: `${s.fromSavings > 0 ? "+" : ""}${zl(s.fromSavings)}` }] : []),
  ];
  const bezPodrozy = s.spent - s.trips;
  const wTymPodroze = s.trips !== 0 ? [{ k: "W tym podróże", v: zl(s.trips) }] : [];

  if (s.past) {
    const wLimitach = s.pace !== null && s.pace >= 0;
    const pomijane = d.categories.filter((c) => c.system === "fixed" || c.system === "trip").map((c) => c.id);
    const najwiekszy = d.txs
      .filter((t) => t.kind === "expense" && !pomijane.includes(t.categoryId ?? ""))
      .reduce<Tx | null>((a, t) => (a === null || t.amount > a.amount ? t : a), null);
    const kategoria = d.categories.find((c) => c.id === najwiekszy?.categoryId);
    return [
      {
        k: "Zostało",
        v: liczba(s.left),
        u,
        note: "na koniec miesiąca",
        noteTone: s.left < 0 ? "down" : undefined,
        tip: { rows: bilans, note: "Nie przechodzi na kolejny miesiąc." },
      },
      przychody,
      {
        k: "Wydane",
        v: liczba(s.spent, 0),
        u,
        ...(s.pace !== null && { note: wLimitach ? "w limitach" : "ponad limity", noteTone: wLimitach ? ("up" as const) : ("down" as const) }),
        sub: `${zl(bezPodrozy / s.days, 0)}/dz. bez podróży`,
        tri: zmiana(d, "expense", bezPodrozy, false),
        tip: {
          rows: [
            { k: "Dokładnie", v: zl(s.spent) },
            ...wTymPodroze,
            { k: "Wydatków", v: ileWydatkow },
            ...(s.expected !== null ? [{ k: "Suma limitów", v: zl(s.limitSum, 0) }] : []),
          ],
        },
      },
      {
        k: "Stałe płatności",
        v: liczba(s.fixedPaid),
        u,
        note: plPlural(ileStalych, "odnowienie", "odnowienia", "odnowień"),
        sub: bezPodrozy > 0 ? `${procent(s.fixedPaid, bezPodrozy)}% wydatków bez podróży` : undefined,
        tip: {
          rows: [
            { k: "Zapłacone", v: zl(s.fixedPaid) },
            // Podpis karty ucina się przy 1440 px
            ...(bezPodrozy > 0 ? [{ k: "Wydatki bez podróży", v: zl(bezPodrozy) }] : []),
          ],
        },
      },
      {
        k: "Największy wydatek",
        v: najwiekszy ? liczba(najwiekszy.amount) : "—",
        u: najwiekszy ? u : "",
        note: najwiekszy ? nazwaKrotka(najwiekszy) : "brak",
        sub: najwiekszy ? [dzienMies(najwiekszy.date), kategoria?.name.toLowerCase()].filter(Boolean).join(" · ") : undefined,
        tip: { rows: [], note: "Bez stałych płatności i podróży." },
      },
      zostaje,
    ];
  }

  const sumy = subsTotals(d.subs.subs);
  const nx = upcomingPayments(d)[0];
  const konto = d.accounts.find((a) => a.id === nx?.sub?.accountId && !a.archived) ?? d.accounts.find((a) => a.id === d.defaultAccountId);
  const doOdnowienia = renewalsBetween(d.subs.subs, addDays(d.today, 1), monthBounds(d.month).to).map((o) => o.sub.name);
  const zaSzybko = s.pace !== null && s.pace < 0;
  const dni = plPlural(s.day, "dzień", "dni", "dni");
  return [
    {
      k: "Zostało do wydania",
      v: liczba(s.left),
      u,
      note: s.daysLeft === 0 ? "ostatni dzień miesiąca" : `ok. ${zl(Math.max(0, s.left) / s.daysLeft, 0)} dziennie`,
      noteTone: s.left < 0 ? "down" : undefined,
      sub: s.daysLeft === 0 ? undefined : `do końca ${plPlural(s.daysLeft, "dzień", "dni", "dni")}`,
      tip: { rows: [...bilans, { k: `Odnowienia do ${doKonca}`, v: zl(s.fixedLeft) }, { k: "Po odnowieniach zostaje", v: zl(poOdnowieniach) }] },
    },
    przychody,
    {
      k: "Wydane",
      v: liczba(s.spent, 0),
      u,
      ...(s.expected !== null && !zaSzybko && { note: "w planie", noteTone: "up" as const }),
      sub: `${zl(bezPodrozy / s.day, 0)}/dz. bez podróży`,
      tri:
        s.expected !== null && zaSzybko
          ? {
              dir: "dn",
              h: `Tempo o ${zl(Math.abs(s.pace ?? 0), 0)} szybsze niż plan`,
              d: `W kategoriach z limitem wydane ${zl(s.paced, 0)}, plan na ${dni} to ${zl(s.expected, 0)}.`,
            }
          : undefined,
      tip: {
        rows: [
          { k: "Dokładnie", v: zl(s.spent) },
          { k: "Wydatków", v: ileWydatkow },
          { k: "W tym stałe płatności", v: zl(s.fixedPaid) },
          ...wTymPodroze,
          ...(s.expected !== null ? [{ k: `Plan na ${dni}`, v: zl(s.expected, 0) }] : []),
        ],
      },
    },
    {
      k: "Stałe płatności",
      v: liczba(sumy.monthly),
      u,
      note: plPlural(sumy.active, "aktywna", "aktywne", "aktywnych"),
      sub: `${zl(s.fixedLeft)} do ${doKonca}`,
      tip: {
        rows: [
          { k: "Miesięcznie", v: zl(sumy.monthly) },
          { k: `Jeszcze ${w}`, v: zl(s.fixedLeft) },
          { k: `Zapłacone ${w}`, v: zl(s.fixedPaid) },
          { k: "Odnowień zapłaconych", v: String(ileStalych) },
          ...(doOdnowienia.length > 0 ? [{ k: `Do ${doKonca}`, v: new Intl.ListFormat("pl").format(doOdnowienia) }] : []),
        ],
        note: "Roczne płatności są rozłożone na 12 miesięcy.",
      },
    },
    nx
      ? {
          k: "Następna płatność",
          v: liczba(nx.amount),
          u,
          note: `${nx.name} · ${kiedy(nx.days)}`,
          sub: [dzienMies(nx.date), nx.booking?.tripTitle ?? konto?.name.toLowerCase()].filter(Boolean).join(" · "),
          tip: {
            rows: [{ k: "Płatność", v: nx.name }, { k: "Termin", v: dzienMies(nx.date) }],
            note: nx.booking
              ? "Trafi do Podróży, gdy oznaczysz rezerwację jako opłaconą."
              : nx.days === 0
                ? "Jest już w Stałych płatnościach."
                : `Trafi do Stałych płatności.${nx.sub?.remind ? " Przypomnienie przyjdzie dzień wcześniej." : ""}`,
          },
        }
      : {
          k: "Następna płatność",
          v: "—",
          u: "",
          note: "brak w 30 dniach",
          tip: { rows: [], note: "W najbliższych 30 dniach nie ma odnowień ani płatności za wyjazdy." },
        },
    zostaje,
  ];
}

// Sześć liczb subskrypcji, zawsze dla bieżącego miesiąca (CMMoneySubs, tablica ro)
export function subsReadout(d: MoneyData, s: MonthStats): MoneyReadout[] {
  const zl = (gr: number, dec?: 0 | 2) => formatZl(gr, d.currency, dec);
  const u = d.currency;
  const w = wMiesiacu(d.month);
  const nrMiesiaca = Number(d.month.slice(5)) - 1;
  const koniec = monthBounds(d.month).to;
  const sumy = subsTotals(d.subs.subs);
  const aktywne = d.subs.subs.filter((x) => x.active);
  const wstrzymane = d.subs.subs.filter((x) => !x.active);
  const miesieczne = aktywne.filter((x) => x.cycle === "month").reduce((a, x) => a + (x.price ?? 0), 0);
  const roczne = aktywne.filter((x) => x.cycle === "year").reduce((a, x) => a + (x.price ?? 0), 0);
  // Dodane w tym miesiącu, od największej kwoty miesięcznej; zmian cen i wstrzymań nie śledzimy
  const naMiesiac = (x: (typeof aktywne)[number]) => (x.price ?? 0) / (x.cycle === "year" ? 12 : 1);
  const nowe = aktywne.filter((x) => x.price !== null && x.createdOn.startsWith(d.month)).sort((a, b) => naMiesiac(b) - naMiesiac(a));
  const doOdnowienia = renewalsBetween(d.subs.subs, addDays(d.today, 1), koniec);
  const nx = najblizsze(d);
  // Samo ustawienie profilu chowa odnowienia tylko w Kalendarzu, a wyłączone pole wyłącza też powiadomienia
  const bezPrzypomnien = subscriptionFields(d.subs.fields).odnowienie?.config.show_in_calendar === false;
  return [
    {
      k: "Miesięcznie",
      v: liczba(sumy.monthly),
      u,
      ...(nowe.length > 0 && {
        note: `+${zl(nowe.reduce((a, x) => a + naMiesiac(x), 0), 0)} od ${MIESIACE_DOP[(nrMiesiaca + 11) % 12]}`,
        sub: nowe[0].name,
      }),
      tip: { rows: [{ k: "Aktywne miesięczne", v: zl(miesieczne) }, { k: "Roczne rozłożone na 12", v: zl(roczne / 12) }], note: "Wstrzymane się nie liczą." },
    },
    {
      k: "Rocznie",
      v: liczba(sumy.yearly, 0),
      u,
      note: "szacunkowo",
      sub: `roczne ${zl(roczne)}`,
      tip: { rows: [], note: "Miesięczne razy 12 plus pełne ceny rocznych subskrypcji, przy obecnych cenach." },
    },
    {
      k: `Jeszcze ${w}`,
      v: liczba(s.fixedLeft),
      u,
      note: `${doOdnowienia.length > 0 ? plPlural(doOdnowienia.length, "odnowienie", "odnowienia", "odnowień") : "nic więcej"} do ${dzienMies(koniec)}`,
      sub: `zapłacone ${zl(s.fixedPaid)}`,
      tip: {
        rows: [...doOdnowienia.map((o) => ({ k: o.sub.name, v: dzienMies(o.date) })), { k: `Razem ${w}`, v: zl(s.fixedPaid + s.fixedLeft) }],
        // Przy ręcznym limicie plan kategorii jest inny
        note: s.byCategory.some((c) => c.auto)
          ? `${doOdnowienia.length > 0 ? "" : `Bez odnowień do ${dzienMies(koniec)}. `}Razem tyle, ile ma plan kategorii Stałe płatności w budżecie.`
          : undefined,
      },
    },
    {
      k: "Następne odnowienie",
      v: nx?.name ?? "—",
      u: "",
      nazwa: nx !== null,
      noteTone: nx ? "up" : undefined,
      note: nx ? `${kiedy(nx.days)} · ${zl(nx.price ?? 0)}` : "brak w 30 dniach",
      sub: nx ? `${dzienMies(nx.next)} · ${bezPrzypomnien ? "bez przypomnienia" : przypomnienie(nx)}` : undefined,
      tip: {
        // Pełna nazwa, bo na karcie może być skrócona
        rows: nx ? [{ k: "Subskrypcja", v: nx.name }] : [],
        note:
          nx && !nx.remind
            ? "Ta subskrypcja jest ukryta w Kalendarzu, więc nie ma też przypomnienia ani kartki na Dziś."
            : bezPrzypomnien
              ? `Odnowienia są ukryte w Kalendarzu i nie mają przypomnień.${d.todayRenewals ? " Kartka na Dziś pojawia się dzień wcześniej." : ""}`
              : `${d.showRenewals ? "W Kalendarzu widać je w dniu płatności." : "Odnowienia są ukryte w Kalendarzu."} ${
                  d.todayRenewals ? "Przypomnienie i kartka na Dziś pojawiają się dzień wcześniej." : "Przypomnienie pojawia się dzień wcześniej."
                }`,
      },
    },
    {
      k: "Aktywne",
      v: String(aktywne.length),
      u: `z ${d.subs.subs.length}`,
      note:
        wstrzymane.length > 0
          ? plPlural(wstrzymane.length, "wstrzymana", "wstrzymane", "wstrzymanych")
          : aktywne.length > 0
            ? "wszystkie aktywne"
            : undefined,
      sub: wstrzymane.map((x) => x.name).join(", ") || undefined,
      tip: { rows: [], note: "Wstrzymane zostają na liście, ale nie liczą się do sum, budżetu ani kalendarza." },
    },
    {
      k: "Udział w wydatkach",
      ...(s.spent - s.trips > 0
        ? { v: ((s.fixedPaid / (s.spent - s.trips)) * 100).toFixed(1).replace(".", ","), u: "%", note: `${liczba(s.fixedPaid)} z ${zl(s.spent - s.trips)}` }
        : { v: "—", u: "", note: "brak wydatków" }),
      sub: "wydatków bez podróży",
      tip: {
        rows: [],
        note: `Stałe płatności zapłacone ${w} podzielone przez wydatki ${MIESIACE_DOP[nrMiesiaca]} bez podróży z pulpitu Pieniądze / ${MIESIACE[nrMiesiaca]}.`,
      },
    },
  ];
}

// Zdanie pod tytułem miesiąca; bez limitów nie mówi o tempie ani o limitach
export function monthLead(d: MoneyData, s: MonthStats): string {
  const zl = (gr: number, dec?: 0 | 2) => formatZl(gr, d.currency, dec);
  if (s.past) {
    return [
      `Zostało ${zl(s.left)} z ${zl(s.income, 0)} przychodów`,
      `wydane ${zl(s.spent, 0)}`,
      s.over.length > 0 ? `ponad limit: ${s.over.map((o) => o.category.name).join(", ")}` : s.expected !== null ? "wszystkie kategorie w limicie" : null,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  const nx = upcomingPayments(d)[0];
  return [
    `Zostało ${zl(s.left)} do wydania`,
    s.pace === null
      ? null
      : s.pace >= 0
        ? `tempo w planie, ${zl(s.pace, 0)} zapasu`
        : `tempo o ${zl(-s.pace, 0)} szybsze niż plan`,
    `następna płatność: ${nx ? `${nx.name} ${kiedy(nx.days)}` : "brak"}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function subsLead(d: MoneyData): string {
  const sumy = subsTotals(d.subs.subs);
  return `${formatZl(sumy.monthly, d.currency)} miesięcznie · ${plPlural(sumy.active, "aktywna", "aktywne", "aktywnych")} · przypomnienie dzień wcześniej`;
}

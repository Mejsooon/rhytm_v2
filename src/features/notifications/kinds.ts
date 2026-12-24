// Key + "_enabled" is a notification_settings column, except habits, block (before_block_min) and renewals. The times
// are set in the database (add_module_notifications).
export const KIND_GROUPS = [
  {
    module: "Dziś",
    kinds: [
      { key: "today", title: "Plan dnia rano", description: "O 7:30: bloki, nawyki i posiłki na dziś" },
      { key: "summary", title: "Podsumowanie dnia", description: "Wieczorem, o godzinie z ustawień Kalendarza" },
    ],
  },
  {
    module: "Kalendarz",
    kinds: [
      { key: "block", title: "Początek bloku", description: "5 min przed startem" },
      { key: "ask", title: "Jak poszło?", description: "Po końcu bloku, żeby go potwierdzić" },
    ],
  },
  {
    module: "Sport",
    kinds: [
      { key: "sport", title: "Trening z planu", description: "O 8:00 w dniu treningu" },
      { key: "week", title: "Podsumowanie tygodnia", description: "W niedzielę o 19:00: czas, dystans i kcal" },
      { key: "records", title: "Nowe rekordy", description: "Po zapisaniu treningu, w którym padł rekord" },
    ],
  },
  {
    module: "Nawyki i sen",
    kinds: [
      { key: "habits", title: "Przypomnienia nawyków", description: "O godzinie ustawionej przy nawyku" },
      { key: "streaks", title: "Serie nawyków", description: "Przy 7, 10, 14, 21 i 30 dniach, potem co 30" },
      { key: "bedtime", title: "Pora snu", description: "O porze snu z Celów, żeby zacząć się wyciszać" },
    ],
  },
  {
    module: "Pieniądze",
    kinds: [
      { key: "renewals", title: "Odnowienia subskrypcji", description: "Dzień przed pobraniem płatności, o 9:00" },
      { key: "renewed", title: "Odnowione subskrypcje", description: "W dniu odnowienia, o 9:00" },
      { key: "limit", title: "Przekroczony limit", description: "Gdy wydatki w kategorii przekroczą limit miesiąca" },
    ],
  },
  {
    module: "Projekty",
    kinds: [{ key: "risk", title: "Zagrożony projekt", description: "Gdy termin jest blisko, a postęp za mały; najwyżej raz w tygodniu" }],
  },
  {
    module: "Odżywianie",
    kinds: [{ key: "meal", title: "Posiłek do odhaczenia", description: "Godzinę po porze posiłku z planu, jeśli nie jest odhaczony" }],
  },
  {
    module: "Podróże",
    kinds: [
      { key: "flight", title: "Wylot", description: "3 h przed wylotem, także w cichą noc" },
      { key: "checkin", title: "Check-in", description: "24 h przed wylotem, gdy zwykle otwiera się odprawa" },
      { key: "payment", title: "Płatność za rezerwację", description: "Dzień przed terminem, o 9:00" },
    ],
  },
] as const;

export type KindKey = (typeof KIND_GROUPS)[number]["kinds"][number]["key"];
export const KIND_KEYS: KindKey[] = KIND_GROUPS.flatMap((g) => g.kinds.map((k) => k.key));
// Hidden without the consent to health data
export const HEALTH_KINDS: readonly KindKey[] = ["sport", "week", "records", "bedtime", "meal"];
export const FLAG_KEYS = ["today", "summary", "ask", "sport", "week", "records", "streaks", "bedtime", "renewed", "limit", "risk", "meal", "flight", "checkin", "payment"] as const;
export type FlagColumn = `${(typeof FLAG_KEYS)[number]}_enabled`;

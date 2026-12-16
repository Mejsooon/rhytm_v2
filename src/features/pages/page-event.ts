// Ekran strony → pasek boczny i bloki „Strona”: nowa nazwa, ikona albo gwiazdka, bez pobierania danych od nowa
export const PAGE_EVENT = "rhytm:strona";
export type PageEventDetail = { id: string; title?: string; icon?: string; favorite?: boolean };

// Baza z bloku nie powstała (limit planu, błąd): edytor zabiera jej blok. detail = id bazy
export const DATABASE_FAILED = "rhytm:baza-nie-powstala";

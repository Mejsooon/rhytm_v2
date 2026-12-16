// Ekran strony → pasek boczny i bloki „Strona”: nowa nazwa, ikona albo gwiazdka, bez pobierania danych od nowa
export const PAGE_EVENT = "rhytm:strona";
export type PageEventDetail = { id: string; title?: string; icon?: string; favorite?: boolean };

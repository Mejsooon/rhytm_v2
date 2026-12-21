import type { IsoDate } from "@/components/controls/calendar-math";
import type { Link } from "./planned-change";

export const calendarLink = (date: IsoDate): Link => ({ href: `/kalendarz?widok=tydzien&data=${date}`, label: "Pokaż w Kalendarzu" });
export const sportLink = (date: IsoDate): Link => ({ href: `/sport?miesiac=${date.slice(0, 7)}`, label: "Pokaż w Sporcie" });

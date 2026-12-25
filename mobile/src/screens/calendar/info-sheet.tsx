import ExternalLink from "lucide-react-native/icons/external-link";
import EyeOff from "lucide-react-native/icons/eye-off";

import type { CalendarLayers } from "@/features/phone/contract";
import { calendarCount, dm, nights, rangeText, tzShift } from "@/features/travel/model";

import { Fragment } from "react";

import { CardList } from "~/components/card";
import type { SheetParts } from "~/components/sheet";
import { blocksText, capital, clockText, dayText, joined } from "~/screens/today/words";

import { ActionRow, Facts, Footnote, type SheetProps } from "./block-sheet";
import { longDay } from "./look";
import { type Info, renewalAmount } from "./model";

type Props = Pick<SheetProps, "data" | "calendar" | "notYet"> & {
  info: Info;
  isUnfolded: boolean;
  onUnfold: (tripId: string) => void;
  onHide: (layer: keyof CalendarLayers) => void;
};
type Parts = { title?: string; subtitle: string; rows: { k: string; v: string }[]; footnote: string; go: [label: string, module: string, id?: string]; more?: [label: string, onPress: () => void] };

export function infoParts(id: number, { info, notYet, ...props }: Props): SheetParts {
  const { title, subtitle, rows, footnote, go, more } = partsOf({ info, ...props });
  const body = (
    <Fragment key={id}>
      <Facts rows={rows} minHeight={50} />
      <Footnote>{footnote}</Footnote>
      <CardList inset={48}>
        <ActionRow key="go" label={go[0]} Icon={ExternalLink} hasMore onPress={() => notYet(go[1], go[2])} />
        {more && <ActionRow key="more" label={more[0]} Icon={EyeOff} onPress={more[1]} />}
      </CardList>
    </Fragment>
  );
  return { title: title ?? info.short, subtitle, body };
}

function partsOf({ info, data, calendar, isUnfolded, onUnfold, onHide }: Omit<Props, "notYet">): Parts {
  const { source, day } = info;
  const { clock, currency } = data.profile;
  const near = dayText(day, calendar.today);
  const when = near.includes(" ") ? longDay(day) : `${near}, ${longDay(day)}`;
  if (source.kind === "due") {
    return { title: info.title.split(", ")[0], subtitle: when, rows: source.event.rows, footnote: "Przypomnienie dzień przed terminem rezerwacji. Nie zajmuje czasu.", go: ["Otwórz wyjazd", "Podróże", source.event.tripId] };
  }
  if (source.kind === "trip") {
    const { event } = source;
    const trips = data.trips!;
    const found = trips.trips.find(({ trip }) => trip.id === event.tripId)!;
    const shift = tzShift(found.trip, trips.context.timezone);
    const hasSport = data.hasHealth && data.layers.showSport;
    const skipped = trips.skips.filter((skip) => skip.tripId === event.tripId && (hasSport || !skip.key.startsWith("t:"))).length;
    return {
      subtitle: `${rangeText(event.date, event.endDate)}, cały dzień`,
      rows: [
        { k: "Noce", v: String(nights(found.trip)) },
        { k: "Godziny", v: shift ? `lokalne, ${shift}` : "bez zmiany strefy" },
        { k: "Loty i plan", v: blocksText(calendarCount(found, trips.context)) },
        { k: "Pominięte", v: blocksText(skipped) },
      ],
      footnote: `${data.hasHealth ? "Stałe bloki i treningi" : "Stałe bloki"} pomijamy w dni wyjazdu.${found.trip.keep.length ? ` Zostaje to, co zabierasz: ${found.trip.keep.join(", ")}.` : ""}`,
      go: ["Otwórz wyjazd", "Podróże", event.tripId],
      more: skipped ? [isUnfolded ? "Ukryj pominięte bloki" : "Pokaż pominięte bloki", () => onUnfold(event.tripId)] : undefined,
    };
  }
  if (source.kind === "term") {
    const { term } = source;
    return {
      subtitle: joined(when, "termin kursu"),
      rows: [{ k: "Kurs", v: term.courseTitle }, ...(term.startMin === null ? [] : [{ k: "Godzina", v: clockText(term.startMin, clock) }])],
      footnote: "Terminy pochodzą z kursów w Nauce. Tutaj tylko je widać i nie zajmują czasu.",
      go: ["Otwórz kurs", "Nauka", term.courseId],
    };
  }
  if (source.kind === "page") {
    const { pageDate } = source;
    return {
      subtitle: joined(when, "data ze Stron"),
      rows: [
        { k: "Strona", v: pageDate.pageTitle },
        { k: "Kolumna", v: pageDate.fieldName },
      ],
      footnote: "Datę zmienisz w tabeli. Tutaj tylko ją widać i nie zajmuje czasu.",
      go: ["Otwórz w Stronach", "Strony", `${pageDate.pageId}?row=${pageDate.rowId}`],
      more: ["Ukryj daty ze Stron", () => onHide("showPages")],
    };
  }
  const { renewal } = source;
  const amount = renewalAmount(renewal.amount, currency);
  return {
    subtitle: joined(near.includes(" ") ? when : capital(when), "odnowienie"),
    rows: [
      ...(amount ? [{ k: "Kwota", v: amount }] : []),
      { k: "Cykl", v: renewal.cycle === "year" ? "co rok" : "co miesiąc" },
      { k: "Następne odnowienie", v: dm(renewal.next) },
      ...(renewal.categoryLabel ? [{ k: renewal.categoryName, v: renewal.categoryLabel }] : []),
    ],
    footnote: "Odnowienia pochodzą z Subskrypcji. Tutaj tylko je widać.",
    go: ["Otwórz w Subskrypcjach", "Subskrypcje"],
    more: ["Ukryj odnowienia", () => onHide("showRenewals")],
  };
}

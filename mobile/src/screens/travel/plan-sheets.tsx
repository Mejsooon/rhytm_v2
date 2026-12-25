import Car from "lucide-react-native/icons/car";
import Footprints from "lucide-react-native/icons/footprints";
import MapPin from "lucide-react-native/icons/map-pin";
import MoveUpRight from "lucide-react-native/icons/move-up-right";
import { useEffect, useEffectEvent, useState } from "react";
import { StyleSheet } from "react-native";

import type { Place } from "@/features/travel/geo";
import { hoursText, kmText, type LatLon, type RouteLeg, TRAVEL_NAME, TRIP_COLORS, tripDays, type TripSummary } from "@/features/travel/model";
import type { Travel } from "@/features/travel/routes";
import type { PointInput } from "@/features/travel/schemas";

import { run } from "~/auth/session";
import { CardList, Row } from "~/components/card";
import { Chip, ChipLine, RadioMark } from "~/components/choices";
import { Field } from "~/components/field";
import { useFold } from "~/components/form-rows";
import { MapView } from "~/components/map-view";
import { SearchField } from "~/components/search-field";
import type { SheetParts } from "~/components/sheet";
import { Toggle } from "~/components/toggle";
import { DeleteButton, Form, Go, LinkRow, Quiet } from "~/screens/learn/look";
import { Label } from "~/screens/projects/look";
import { BigField } from "~/screens/sport/look";
import { capital } from "~/screens/today/words";
import { colors } from "~/theme";

import { foundRows, knownPlaces, type PlaceChoice, placeNote, pointCalendarNote, pointClash, type PointDraft, pointText, readPoint, tappedRow, tappedText } from "./form-model";
import { HourRow, Line } from "./look";
import { pickScene } from "./map-model";
import { shortDay } from "./model";
import { useTravel } from "./provider";

type Props = { draft: PointDraft; trip: TripSummary | undefined; change: (next: Partial<PointDraft>) => void; onPlace: () => void; onSave: (input: PointInput, text: string) => void; onDelete: () => void };
export const pointParts = ({ trip, ...props }: Props): SheetParts => ({ title: props.draft.edit ? "Punkt planu" : "Nowy punkt", subtitle: trip?.trip.title, isTall: "fit", body: trip ? <PointForm trip={trip} {...props} /> : <Quiet>Tego wyjazdu już nie ma.</Quiet> });

function PointForm({ draft, trip, change, onPlace, onSave, onDelete }: Props & { trip: TripSummary }) {
  const { timezone, clock } = useTravel().data;
  const { open, toggle } = useFold();
  const { edit, day, startMin, endMin, title, costText, inCalendar } = draft;
  const { problem, input } = readPoint(draft);
  const clash = pointClash(draft, trip, timezone);
  const place = placeNote(draft, trip.trip);
  return (
    <Form problem={problem} label={edit ? "Zapisz zmiany" : "Dodaj do planu"} onSave={() => onSave(input, pointText(draft, input))}>
      <Field isTitle label="Co planujesz" placeholder="Co planujesz?" value={title} onChange={(text) => change({ title: text })} maxLength={120} returnKeyType="done" />
      <ChipLine label="Dzień" first={day - 1}>
        {tripDays(trip.trip).map((one) => (
          <Chip key={one.day} role="radio" isWhite label={capital(shortDay(one.date, ""))} isOn={one.day === day} onPress={() => change({ day: one.day })} />
        ))}
      </ChipLine>
      <CardList>
        <HourRow label="Od" value={startMin} first={600} isOpen={open === "start"} onToggle={toggle("start")} onChange={(min) => change({ startMin: min, ...(min === null && { endMin: null }) })} />
        <HourRow hasEnd label="Do" value={endMin} first={Math.min(1435, (startMin ?? 600) + 60)} disabled={startMin === null} isOpen={open === "end"} onToggle={toggle("end")} onChange={(min) => change({ endMin: min })} />
      </CardList>
      {clash !== "" && <Line color={colors.now}>{clash}</Line>}
      <CardList>
        <Row isPlain leading={<MapPin size={20} color={colors.secondary} />} title={place.title} detail={place.note} trailing={<Go />} onPress={onPlace} />
      </CardList>
      <BigField label="Koszt w złotych" placeholder="0" keyboardType="decimal-pad" value={costText} onChange={(text) => change({ costText: text })} maxLength={12} />
      <CardList>
        <Toggle inCard label="W Kalendarzu" detail={pointCalendarNote(draft, trip.trip, clock)} isOn={inCalendar && startMin !== null} disabled={startMin === null} onChange={(isOn) => change({ inCalendar: isOn })} />
      </CardList>
      {edit && <DeleteButton label="Usuń z planu" onPress={onDelete} />}
    </Form>
  );
}

// `trip`: undefined for one that is not saved yet; `near`: the middle of the search
type PlaceProps = { trip: TripSummary | undefined; near: LatLon | null; where: string; query: string; isForStay?: boolean; hasPlace: boolean; onPick: (choice: PlaceChoice) => void; onClear: () => void };
export const placeParts = ({ trip, where, ...props }: PlaceProps): SheetParts => ({ title: "Miejsce", subtitle: `${where}${trip?.trip.stayAt && !props.isForStay ? ", odległości od noclegu" : ""}`, isTall: "fit", body: <PlaceForm trip={trip} where={where} {...props} /> });

const TYPING_MS = 350;
type Answer = { query: string; isExact: boolean; places: Place[] | null };
function PlaceForm({ trip, near, where, query: first, isForStay, hasPlace, onPick, onClear }: PlaceProps) {
  const [text, setText] = useState(hasPlace ? "" : first);
  const [isExact, setExact] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [tapped, setTapped] = useState<LatLon | null>(null);
  const [isHeld, setHeld] = useState(false);
  const query = text.trim();
  const ask = useEffectEvent(async (isLeft: () => boolean) => {
    const reply = await run("findPlaces", query, near, isExact);
    if (!isLeft()) setAnswer({ query, isExact, places: reply.ok && "result" in reply ? reply.result : null });
  });
  useEffect(() => {
    if (query.length < 2) return;
    let isLeft = false;
    const timer = setTimeout(() => void ask(() => isLeft), TYPING_MS);
    return () => {
      isLeft = true;
      clearTimeout(timer);
    };
  }, [query, isExact]);

  const stayAt = isForStay ? null : (trip?.trip.stayAt ?? null);
  const known = trip && !isForStay ? knownPlaces(trip) : [];
  const isAnswered = answer?.query === query && answer.isExact === isExact;
  const found = isAnswered && answer.places ? foundRows(answer.places, stayAt) : [];
  const isAsking = query.length >= 2;
  const rows = isAsking ? found : known;
  // The best answer is chosen at once
  const row = rows.find(({ key }) => key === picked) ?? found[0];
  const choice = tapped ? tappedRow(tapped, query || first, stayAt).choice : row?.choice;
  const scene = pickScene({ near, stayAt, listed: row?.choice ?? null, tapped, color: trip?.trip.color ?? TRIP_COLORS[0].value });
  return (
    <Form problem={choice ? "" : "Wybierz miejsce"} label="Wybierz to miejsce" isHeld={isHeld} onSave={() => choice && onPick(choice)}>
      <SearchField
        label="Szukaj miejsca"
        placeholder="Szukaj miejsca"
        value={text}
        onChange={(next) => {
          setText(next);
          setExact(false);
          setPicked(null);
          setTapped(null);
        }}
      />
      {scene && (
        <>
          <MapView scene={scene} height={200} style={styles.map} onPick={setTapped} onHold={setHeld} />
          <Line>{tapped ? tappedText(tapped, stayAt) : "Dotknij mapy, żeby wskazać własne miejsce."}</Line>
        </>
      )}
      {!isAsking && known.length > 0 && <Label>W tym wyjeździe</Label>}
      {!isAsking && known.length === 0 && <Quiet>{`Wpisz nazwę albo adres, a poszukamy w: ${where || "cel wyjazdu"}.`}</Quiet>}
      {isAsking && !isAnswered && <Quiet>Szukam…</Quiet>}
      {isAsking && isAnswered && found.length === 0 && <Quiet>{answer.places ? `Nic nie znaleźliśmy. Zmień nazwę${scene ? " albo dotknij miejsca na mapie" : ""}.` : "Nie udało się poszukać. Sprawdź internet i spróbuj ponownie."}</Quiet>}
      {rows.length > 0 && (
        <CardList>
          {rows.map(({ key, title, detail }) => (
            <Row key={key} isPlain title={title} detail={detail} trailing={<RadioMark isOn={!tapped && key === row?.key} />} accessibilityRole="radio" accessibilityState={{ checked: !tapped && key === row?.key }} onPress={() => (setPicked(key), setTapped(null))} />
          ))}
        </CardList>
      )}
      {((isAsking && isAnswered && !isExact) || hasPlace) && (
        <CardList>
          {isAsking && isAnswered && !isExact && <LinkRow key="exact" label="Szukaj dokładniej" onPress={() => setExact(true)} />}
          {hasPlace && <LinkRow key="none" label="Bez miejsca" onPress={onClear} />}
        </CardList>
      )}
    </Form>
  );
}

const WAYS = [{ travel: "walk", Icon: Footprints }, { travel: "car", Icon: Car }, { travel: "straight", Icon: MoveUpRight }] as const;
export const legParts = ({ leg, title, onPick }: { leg: RouteLeg; title: string; onPick: (travel: Travel, text: string) => void }): SheetParts => ({
  title: "Jak tam dotrzesz",
  subtitle: `Do: ${title}`,
  body: (
      <CardList inset={48}>
        {WAYS.map(({ travel, Icon }) => {
          const isOn = leg.travel === travel;
          const detail = travel === "straight" ? "pociąg, metro, prom" : isOn && leg.min !== null ? `${hoursText(Math.max(1, leg.min))}, ${kmText(leg.km)}` : "trasa po drogach";
          return <Row key={travel} isPlain leading={<Icon size={20} color={colors.text} />} title={TRAVEL_NAME[travel]} detail={detail} trailing={<RadioMark isOn={isOn} />} accessibilityRole="radio" accessibilityState={{ checked: isOn }} onPress={() => onPick(travel, `${TRAVEL_NAME[travel]} do: ${title}`)} />;
        })}
      </CardList>
  ),
});

const styles = StyleSheet.create({ map: { borderRadius: 24 } });

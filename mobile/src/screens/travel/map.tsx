import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet } from "react-native";

import { dayColor, tripDays, type TripSummary } from "@/features/travel/model";

import { CardList, Row } from "~/components/card";
import { Chip, ChipLine, Segments } from "~/components/choices";
import { MapView } from "~/components/map-view";
import { SectionHead } from "~/components/section-head";
import { Go, Quiet } from "~/screens/learn/look";

import { TripPage } from "./look";
import { dayWays, routeScene, selectedPlace } from "./map-model";
import { subtitleOf } from "./model";
import { useTravel } from "./provider";
import { useRoutes } from "./use-routes";

export function RouteMapScreen() {
  const { id, day } = useLocalSearchParams<{ id: string; day?: string }>();
  const [isHeld, setHeld] = useState(false);
  return (
    <TripPage id={id} title="Mapa trasy" lead={({ trip }) => subtitleOf(trip)} isHeld={isHeld}>
      {(trip) => <RouteMap key={day} trip={trip} asked={Number(day) || null} onHold={setHeld} />}
    </TripPage>
  );
}

const WAYS = [{ value: "" as const, label: "Dobierz" }, { value: "walk" as const, label: "Pieszo" }, { value: "car" as const, label: "Samochodem" }];

type Way = (typeof WAYS)[number]["value"];

function RouteMap({ trip: saved, asked, onHold }: { trip: TripSummary; asked: number | null; onHold: (isHeld: boolean) => void }) {
  const { data, actions, openPoint, openTrip } = useTravel();
  const trip = useRoutes(saved);
  const days = tripDays(trip.trip);
  const [chosen, setChosen] = useState(asked);
  const [selected, setSelected] = useState<string | null>(null);
  // The trip can get shorter in the meantime
  const day = chosen !== null && chosen <= days.length ? chosen : null;
  const scene = routeScene(trip, day, selected);
  const place = selectedPlace(trip, selected, day, data.clock);
  const ways = day === null ? null : dayWays(trip, day);
  // Until the plan has the new way
  const [asking, setAsking] = useState<{ day: number; travel: Way } | null>(null);
  const way = asking && asking.day === day ? asking.travel : (ways?.travel as Way | null);
  const setWay = (travel: Way) => {
    if (day === null || !ways || travel === way) return;
    const next = { day, travel };
    setAsking(next);
    void actions.setDayTravel(trip.trip.id, day, ways.pointIds, travel || null).finally(() => setAsking((now) => (now === next ? null : now)));
  };
  const choose = (next: number | null) => {
    setChosen(next);
    setSelected(null);
  };
  return (
    <>
      <ChipLine label="Dzień na mapie" first={day ?? 0}>
        <Chip role="radio" isWhite label="Cały wyjazd" isOn={day === null} onPress={() => choose(null)} />
        {days.map((one) => (
          <Chip key={one.day} role="radio" isWhite dot={dayColor(one.day)} label={`Dzień ${one.day}`} isOn={day === one.day} onPress={() => choose(one.day)} />
        ))}
      </ChipLine>
      {scene ? (
        <>
          <MapView scene={scene} height={400} style={styles.map} onMark={(key) => setSelected((now) => (now === key ? null : key))} onHold={onHold} />
          {place ? (
            <CardList>
              <Row title={place.title} detail={place.detail} trailing={<Go />} onPress={() => (place.point ? openPoint(trip, place.point, place.day) : openTrip(trip))} />
            </CardList>
          ) : (
            <Quiet>Dotknij znacznika, żeby zobaczyć punkt.</Quiet>
          )}
          {day !== null && ways && ways.pointIds.length > 0 && (
            <>
              <SectionHead title="Jak się poruszasz" note={ways.note} />
              <Segments label="Jak się poruszasz" options={WAYS} value={way as Way} onChange={setWay} />
              <Quiet style={styles.note}>Na mapie: kropki to pieszo, linia ciągła samochodem, a przerywana w linii prostej. Jeden odcinek zmienisz w planie dnia.</Quiet>
            </>
          )}
        </>
      ) : (
        <Quiet style={styles.note}>Mapa pojawi się, gdy dodasz nocleg z miejscem na mapie albo punkt planu z miejscem.</Quiet>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  map: { borderRadius: 28, marginTop: 12, marginBottom: 12 },
  note: { paddingTop: 10 },
});

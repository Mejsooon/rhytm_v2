import { useLocalSearchParams, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";

import type { TripSummary } from "@/features/travel/model";

import { Button } from "~/components/button";
import { CardList, Row } from "~/components/card";
import { SavedToggle } from "~/components/toggle";
import { DateTile, Quiet } from "~/screens/learn/look";

import { TripPage } from "./look";
import { type CalendarRow, calendarOf, MODULE, subtitleOf } from "./model";
import { useTravel } from "./provider";

export function TripCalendarScreen() {
  const { data, actions, openPoint } = useTravel();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const open = (trip: TripSummary, { pointId, bookingId }: CalendarRow) => {
    const point = trip.points.find((one) => one.id === pointId);
    if (point) openPoint(trip, point, point.day);
    else if (bookingId) router.push({ pathname: `${MODULE}/rezerwacja/[id]`, params: { id: bookingId } });
  };
  return (
    <TripPage id={id} title="Kalendarz" lead={({ trip }) => subtitleOf(trip)}>
      {(trip) => {
        const { note, rows, clockNote } = calendarOf(trip, data);
        const { inCalendar, start } = trip.trip;
        return (
          <>
            <CardList>
              <SavedToggle key={String(inCalendar)} inCard label="Wyjazd w Kalendarzu" detail={note} isOn={inCalendar} onSave={(isOn) => actions.setTripCalendar(trip, isOn)} />
            </CardList>
            {rows.length > 0 && (
              <View style={styles.list}>
                <CardList inset={70}>
                  {rows.map((row) => (
                    <Row key={row.key} title={row.title} detail={row.detail} leading={<DateTile day={row.day} />} onPress={() => open(trip, row)} />
                  ))}
                </CardList>
              </View>
            )}
            {clockNote !== "" && <Quiet style={styles.note}>{clockNote}</Quiet>}
            {inCalendar && (
              <View style={styles.button}>
                <Button kind="quiet" isGray label="Pokaż w Kalendarzu" onPress={() => router.navigate({ pathname: "/kalendarz", params: { data: start, link: String(Date.now()) } })} />
              </View>
            )}
          </>
        );
      }}
    </TripPage>
  );
}

const styles = StyleSheet.create({ list: { paddingTop: 12 }, note: { paddingTop: 12 }, button: { paddingTop: 20 } });

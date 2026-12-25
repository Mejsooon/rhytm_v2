import Plus from "lucide-react-native/icons/plus";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Card, Dot } from "~/components/card";
import { Chip, Chips } from "~/components/choices";
import { MapView } from "~/components/map-view";
import { ModulePage } from "~/components/module-page";
import { Press } from "~/components/press";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { Numbers } from "~/screens/habits";
import { Empty } from "~/screens/learn/look";
import { colors, fonts } from "~/theme";

import { HOME, tripPath, TripRows } from "./look";
import { tripsScene } from "./map-model";
import { allTrips } from "./model";
import { useTravel } from "./provider";

export function AllTripsScreen() {
  const { data, openTrip } = useTravel();
  const router = useRouter();
  const { lead, up, past, months, numbers } = allTrips(data);
  const [isPast, setPast] = useState(up.length === 0 && past.length > 0);
  const rows = isPast ? past : up;
  const scene = tripsScene(data.trips);
  return (
    <ModulePage title="Wszystkie wyjazdy" lead={lead} back={HOME} add={{ Icon: Plus, label: "Dodaj wyjazd", onPress: () => openTrip(null) }}>
      {scene && <MapView scene={scene} height={300} style={styles.map} />}
      <Chips label="Które wyjazdy">
        <Chip role="radio" isWhite label="Nadchodzące" value={String(up.length)} isOn={!isPast} onPress={() => setPast(false)} />
        <Chip role="radio" isWhite label="Minione" value={String(past.length)} isOn={isPast} onPress={() => setPast(true)} />
      </Chips>
      <View style={styles.gap} />
      {rows.length ? <TripRows rows={rows} /> : <Empty>{isPast ? "Minione wyjazdy pojawią się tutaj." : "Nic nie jest zaplanowane."}</Empty>}
      <SectionHead title="Rok w miesiącach" />
      <Card style={styles.year}>
        {months.map(({ key, label, isNow, trips }, i) => (
          <View key={key} style={[styles.month, i % 3 < 2 && styles.right, i < 9 && styles.under]}>
            <Txt variant="secondary" color={isNow ? colors.now : colors.secondary} style={isNow && styles.strong}>
              {label}
            </Txt>
            {trips.map(({ trip }) => (
              <Press key={trip.id} accessibilityLabel={`Otwórz wyjazd: ${trip.title}`} onPress={() => router.push(tripPath(trip.id))} style={styles.trip}>
                <Dot color={trip.color} />
                <Txt numberOfLines={2} style={styles.name}>
                  {trip.title}
                </Txt>
              </Press>
            ))}
          </View>
        ))}
      </Card>
      <View style={styles.gap} />
      <Card style={styles.clipped}>
        <Numbers cells={numbers} />
      </Card>
    </ModulePage>
  );
}

const styles = StyleSheet.create({
  clipped: { overflow: "hidden" },
  gap: { height: 12 },
  map: { borderRadius: 28, marginBottom: 14 },
  strong: { fontFamily: fonts.semibold },
  year: { flexDirection: "row", flexWrap: "wrap", overflow: "hidden" },
  month: { width: "33.333%", minHeight: 72, paddingTop: 9, paddingRight: 6, paddingBottom: 6, paddingLeft: 12, borderColor: colors.line },
  right: { borderRightWidth: StyleSheet.hairlineWidth },
  under: { borderBottomWidth: StyleSheet.hairlineWidth },
  trip: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18 },
});

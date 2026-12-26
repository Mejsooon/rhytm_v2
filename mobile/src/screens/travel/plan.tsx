import BedDouble from "lucide-react-native/icons/bed-double";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import Car from "lucide-react-native/icons/car";
import Footprints from "lucide-react-native/icons/footprints";
import MoveUpRight from "lucide-react-native/icons/move-up-right";
import Plane from "lucide-react-native/icons/plane";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { tripDays, type TripSummary } from "@/features/travel/model";

import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { MapView } from "~/components/map-view";
import { Press } from "~/components/press";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { Quiet } from "~/screens/learn/look";
import { colors, fonts } from "~/theme";

import { Amount, MoreRow, TripPage } from "./look";
import { dayScene } from "./map-model";
import { clockNote, dayPlan, dayTiles, MODULE, type PlanItem, subtitleOf } from "./model";
import { useTravel } from "./provider";
import { useRoutes } from "./use-routes";

export function PlanScreen() {
  const { id, day } = useLocalSearchParams<{ id: string; day?: string }>();
  return (
    <TripPage id={id} title="Plan dni" lead={({ trip }) => subtitleOf(trip)}>
      {(trip) => <Plan key={day} trip={trip} asked={Number(day) || null} />}
    </TripPage>
  );
}

const WAY = { walk: Footprints, car: Car, straight: MoveUpRight };

function Plan({ trip: saved, asked }: { trip: TripSummary; asked: number | null }) {
  const { data, live, openPoint, openLeg, openStay } = useTravel();
  const router = useRouter();
  const trip = useRoutes(saved);
  const { timezone } = data;
  const count = tripDays(trip.trip).length;
  const [chosen, setChosen] = useState(asked ?? (live?.trip.trip.id === trip.trip.id ? live.day : 1));
  // The trip can get shorter in the meantime
  const day = Math.min(chosen, count);
  const { title, note, items } = dayPlan(trip, day, data, live);
  const scene = dayScene(trip, day);
  const shift = clockNote(trip.trip, timezone);
  const add = () => openPoint(trip, null, day);
  const open = ({ point, bookingId, stay }: PlanItem) => {
    if (point) openPoint(trip, point, day);
    else if (bookingId) router.push({ pathname: `${MODULE}/rezerwacja/[id]`, params: { id: bookingId } });
    else if (stay) openStay(trip, stay.name);
  };
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel="Dzień" style={styles.days} contentContainerStyle={styles.daysBody}>
        {dayTiles(trip, data.today, timezone).map((tile) => {
          const isOn = tile.day === day;
          return (
            <Press key={tile.day} accessibilityRole="radio" accessibilityLabel={tile.about} accessibilityState={{ checked: isOn }} onPress={() => setChosen(tile.day)} containerStyle={styles.dayBox} style={[styles.day, isOn && styles.dayOn]}>
              <Txt color={isOn ? "#d4d4d8" : colors.secondary} style={styles.weekday}>
                {tile.weekday}
              </Txt>
              <Txt color={isOn ? "#ffffff" : tile.isToday ? colors.now : colors.text} style={styles.number}>
                {tile.number}
              </Txt>
              <View style={[styles.dot, !tile.hasPlan && styles.noDot]} />
            </Press>
          );
        })}
      </ScrollView>
      {scene && (
        <Press accessibilityLabel={`Otwórz mapę dnia ${day}, ${scene.marks.map(({ label }) => label).join(", ")}`} onPress={() => router.push({ pathname: `${MODULE}/mapa/[id]`, params: { id: trip.trip.id, day: String(day) } })} containerStyle={styles.map}>
          <MapView scene={scene} height={210} style={styles.round} />
        </Press>
      )}
      <SectionHead title={title} note={note} />
      {items.length === 0 ? (
        <Card style={styles.empty}>
          <Txt color={colors.secondary}>Ten dzień jest pusty. Wystarczy jeden punkt, resztę dodasz później.</Txt>
          <Button label="Dodaj punkt" onPress={add} />
        </Card>
      ) : (
        <Card style={styles.list}>
          {items.length > 1 && <View style={[styles.thread, !!items.at(-1)!.stay?.addressLabel && styles.shortThread]} />}
          {items.map((item) => (
            <View key={item.key}>
              {item.leg && (
                <Press accessibilityLabel={`${item.leg.text}, zmień dojazd do: ${item.title}`} onPress={() => openLeg(trip, item.leg!.route)} style={styles.leg}>
                  <LegIcon item={item} />
                  <Txt color={colors.secondary} style={styles.legText}>
                    {`${item.leg.text}${item.leg.isFromStay ? " od noclegu" : ""}`}
                  </Txt>
                  <ChevronDown size={16} color={colors.chevron} />
                </Press>
              )}
              <Press accessibilityLabel={[item.time, item.title, item.isNow && "teraz", item.detail, item.value].filter(Boolean).join(", ")} onPress={() => open(item)} style={styles.item}>
                <Txt style={styles.time}>{item.time}</Txt>
                <Mark item={item} color={trip.trip.color} />
                <View style={styles.text}>
                  <Txt variant="bodyStrong">{item.title}</Txt>
                  {item.isNow && (
                    <Txt variant="secondary" color={colors.now} style={styles.strong}>
                      teraz
                    </Txt>
                  )}
                  {item.detail !== "" && (
                    <Txt variant="secondary" color={colors.secondary}>
                      {item.detail}
                    </Txt>
                  )}
                </View>
                {item.value !== "" && <Amount>{item.value}</Amount>}
              </Press>
              {!!item.stay?.addressLabel && (
                <Press accessibilityLabel={`${item.stay.addressLabel}: ${item.title}`} onPress={() => openStay(trip, item.stay!.name)} style={styles.address}>
                  <Txt variant="secondary" color={colors.link} style={styles.strong}>
                    {item.stay.addressLabel}
                  </Txt>
                </Press>
              )}
            </View>
          ))}
          <View style={styles.add}>
            <MoreRow label="Dodaj punkt" onPress={add} />
          </View>
        </Card>
      )}
      {shift !== "" && <Quiet style={styles.shift}>{shift}</Quiet>}
    </>
  );
}

function LegIcon({ item }: { item: PlanItem }) {
  const Icon = WAY[item.leg!.route.travel];
  return <Icon size={16} color={colors.secondary} />;
}
function Mark({ item, color }: { item: PlanItem; color: string }) {
  const isBed = item.stay !== null || item.point?.atStay || item.point?.kind === "bed";
  const background = isBed ? colors.text : item.point ? color : "#2b437f";
  return (
    <View style={[styles.mark, { backgroundColor: background }]}>
      {isBed ? (
        <BedDouble size={15} color="#ffffff" />
      ) : !item.point ? (
        <Plane size={15} color="#ffffff" />
      ) : item.number === null ? (
        <View style={styles.blank} />
      ) : (
        <Txt color="#ffffff" maxFontSizeMultiplier={1.2} style={styles.markText}>
          {item.number}
        </Txt>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  strong: { fontFamily: fonts.semibold },
  days: { marginHorizontal: -16 },
  daysBody: { gap: 5, paddingHorizontal: 16, paddingBottom: 2, flexGrow: 1 },
  map: { marginTop: 12 },
  round: { borderRadius: 28 },
  dayBox: { flexGrow: 1 },
  day: { minWidth: 62, minHeight: 72, borderRadius: 18, backgroundColor: colors.card, alignItems: "center", justifyContent: "center", boxShadow: "0 0 0 0.5px rgba(24,24,27,0.1)" },
  dayOn: { backgroundColor: colors.text },
  weekday: { fontSize: 13, lineHeight: 17 },
  number: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 25, letterSpacing: -0.4 },
  dot: { width: 5, height: 5, borderRadius: 2.5, marginTop: 3, backgroundColor: colors.chevron },
  noDot: { opacity: 0 },
  empty: { borderRadius: 28, padding: 16, gap: 16 },
  list: { borderRadius: 28, paddingTop: 6, overflow: "hidden" },
  // From the first mark to the last one
  thread: { position: "absolute", left: 87, top: 30, bottom: 90, width: 2, backgroundColor: "#e4e4e2" },
  shortThread: { bottom: 130 },
  item: { minHeight: 56, flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  time: { width: 46, fontFamily: fonts.semibold, fontSize: 16, lineHeight: 28, fontVariant: ["tabular-nums"] },
  mark: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", boxShadow: "0 0 0 3px #ffffff" },
  markText: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18 },
  blank: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#ffffff" },
  text: { flex: 1, minWidth: 0, paddingTop: 3 },
  leg: { minHeight: 44, marginVertical: -6, flexDirection: "row", alignItems: "center", gap: 7, paddingLeft: 114, paddingRight: 16 },
  address: { minHeight: 44, marginTop: -10, justifyContent: "center", paddingLeft: 114, paddingRight: 16 },
  legText: { flexShrink: 1, fontSize: 13, lineHeight: 18 },
  add: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.card },
  shift: { paddingTop: 14 },
});

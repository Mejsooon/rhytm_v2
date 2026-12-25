import Plus from "lucide-react-native/icons/plus";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { Bar } from "~/screens/learn/look";
import { colors, fonts } from "~/theme";

import { Amount, KindTile, TripPage } from "./look";
import { bookingRows, bookingsHead, MODULE, subtitleOf } from "./model";
import { useTravel } from "./provider";

export function BookingsScreen() {
  const { data, tripOf, openBooking } = useTravel();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const own = tripOf(id);
  const add = () => own && openBooking(own, null);
  return (
    <TripPage id={id} title="Rezerwacje" lead={({ trip }) => subtitleOf(trip)} add={{ Icon: Plus, label: "Dodaj rezerwację", onPress: add }}>
      {(trip) => {
        const head = bookingsHead(trip, data.currency);
        const rows = bookingRows(trip, data);
        if (!rows.length)
          return (
            <Card style={styles.empty}>
              <Txt color={colors.secondary}>Dodaj lot, nocleg albo bilety. Kody i terminy zapłaty będą w jednym miejscu.</Txt>
              <Button label="Dodaj rezerwację" onPress={add} />
            </Card>
          );
        return (
          <>
            <Card style={styles.head}>
              <Txt color={colors.secondary} style={styles.small}>
                {head.label}
              </Txt>
              <Txt style={styles.value}>{head.value}</Txt>
              <Bar part={head.part} color={colors.green} style={styles.bar} />
              <Txt variant="secondary" color={colors.secondary}>
                {head.note}
              </Txt>
            </Card>
            <CardList inset={66}>
              {rows.map(({ booking, title, detail, amount, status, tone }) => (
                <Press key={booking.id} accessibilityLabel={[title, detail, amount, status].filter(Boolean).join(", ")} onPress={() => router.push({ pathname: `${MODULE}/rezerwacja/[id]`, params: { id: booking.id } })} style={styles.row}>
                  <KindTile kind={booking.kind} />
                  <View style={styles.grow}>
                    <Txt variant="bodyStrong">{title}</Txt>
                    <Txt variant="secondary" color={colors.secondary}>
                      {detail}
                    </Txt>
                  </View>
                  <View style={styles.end}>
                    <Amount>{amount}</Amount>
                    {status !== "" && (
                      <Txt variant="secondary" color={tone ? colors[tone] : colors.link}>
                        {status}
                      </Txt>
                    )}
                  </View>
                </Press>
              ))}
            </CardList>
          </>
        );
      }}
    </TripPage>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  end: { alignItems: "flex-end" },
  empty: { borderRadius: 28, padding: 16, gap: 16 },
  head: { borderRadius: 28, padding: 16, marginBottom: 12 },
  small: { fontSize: 15, lineHeight: 20 },
  value: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 40, letterSpacing: -1.02, fontVariant: ["tabular-nums"] },
  bar: { marginTop: 10, marginBottom: 6 },
  row: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
});

import Copy from "lucide-react-native/icons/copy";
import { setStringAsync } from "expo-clipboard";
import { useLocalSearchParams } from "expo-router";
import { StyleSheet, View } from "react-native";

import { bookingMoney } from "@/features/travel/model";

import { Button } from "~/components/button";
import { Card, CardList, Row } from "~/components/card";
import { ModulePage } from "~/components/module-page";
import { Press } from "~/components/press";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { SavedToggle } from "~/components/toggle";
import { colors, fonts } from "~/theme";

import { Amount, LegView, Missing, MoreRow } from "./look";
import { bookingView, MODULE, plain } from "./model";
import { useTravel } from "./provider";

export function BookingScreen() {
  const { data, actions, openBooking, openPay, openRefund } = useTravel();
  const toast = useToast();
  const { id } = useLocalSearchParams<{ id: string }>();
  const trip = data.trips.find(({ bookings }) => bookings.some((one) => one.id === id));
  const booking = trip?.bookings.find((one) => one.id === id);
  if (!trip || !booking) return <Missing what="Tej rezerwacji już nie ma." />;
  const { lead, legs, when, hours, pay, history, calendar } = bookingView(trip, booking, data);
  const { net } = bookingMoney(booking, trip.trip.people, trip.payments);
  const { code } = booking;
  async function copy() {
    const isCopied = await setStringAsync(code).catch(() => false);
    toast(isCopied ? `Skopiowany kod: ${code}` : "Nie udało się skopiować kodu.");
  }
  return (
    <ModulePage title={plain(booking.title)} lead={lead} back={{ label: "Rezerwacje", path: { pathname: `${MODULE}/rezerwacje/[id]`, params: { id: trip.trip.id } } }} onEdit={() => openBooking(trip, booking)}>
      <Card style={styles.ticket}>
        <View style={styles.part}>
          {legs.length > 0 ? (
            legs.map((leg, i) => (
              <View key={leg.day} style={i > 0 && styles.back}>
                <LegView leg={leg} />
              </View>
            ))
          ) : (
            <>
              <Txt style={styles.when}>{when}</Txt>
              <Txt color={colors.secondary} style={styles.small}>
                {hours}
              </Txt>
            </>
          )}
        </View>
        {code !== "" && (
          <View style={styles.code}>
            <View style={[styles.hole, styles.holeLeft]} />
            <View style={[styles.hole, styles.holeRight]} />
            <View style={styles.grow}>
              <Txt variant="secondary" color={colors.secondary}>
                Kod rezerwacji
              </Txt>
              <Txt selectable style={styles.codeText}>
                {code}
              </Txt>
            </View>
            <Press accessibilityLabel="Kopiuj kod" onPress={() => void copy()} style={styles.copy}>
              <Copy size={20} color={colors.text} />
            </Press>
          </View>
        )}
      </Card>
      <SectionHead title="Płatność" />
      <Card style={styles.pay}>
        <Txt color={colors.secondary} style={styles.small}>
          {pay.label}
        </Txt>
        <Txt style={styles.value}>{pay.value}</Txt>
        <Txt color={pay.tone ? colors[pay.tone] : colors.secondary} style={styles.small}>
          {pay.note}
        </Txt>
        {pay.canPay && (
          <View style={styles.button}>
            <Button label="Oznacz jako opłacone" onPress={() => openPay(trip, booking)} />
          </View>
        )}
      </Card>
      {(history.length > 0 || net > 0) && (
        <View style={styles.gap}>
          <CardList>
            {[
              ...history.map((one) => <Row key={one.id} isPlain title={one.title} detail={one.detail} trailing={<Amount color={one.isRefund ? colors.link : undefined}>{one.value}</Amount>} />),
              ...(net > 0 ? [<MoreRow key="refund" label="Zapisz zwrot pieniędzy" onPress={() => openRefund(trip, booking)} />] : []),
            ]}
          </CardList>
        </View>
      )}
      {calendar && (
        <View style={styles.gap}>
          <CardList>
            <SavedToggle key={`${id}:${booking.inCalendar}`} inCard label="W Kalendarzu" detail={() => (trip.trip.inCalendar ? calendar : "cały wyjazd jest poza Kalendarzem")} isOn={booking.inCalendar && trip.trip.inCalendar} disabled={!trip.trip.inCalendar} onSave={(isOn) => actions.setBookingCalendar(trip.trip.id, booking, isOn)} />
          </CardList>
        </View>
      )}
    </ModulePage>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  small: { fontSize: 15, lineHeight: 20 },
  ticket: { borderRadius: 28 },
  part: { padding: 16 },
  back: { marginTop: 18 },
  when: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.62 },
  code: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 14, borderTopWidth: 1.5, borderColor: colors.line, borderStyle: "dashed" },
  hole: { position: "absolute", top: -9, width: 15, height: 15, borderRadius: 8, backgroundColor: colors.background },
  holeLeft: { left: -8 },
  holeRight: { right: -8 },
  codeText: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, letterSpacing: 0.96 },
  copy: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.quiet },
  pay: { borderRadius: 28, padding: 16 },
  value: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 40, letterSpacing: -1.02, fontVariant: ["tabular-nums"] },
  button: { paddingTop: 14 },
  gap: { paddingTop: 12 },
});

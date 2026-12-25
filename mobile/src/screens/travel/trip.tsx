import CalendarIcon from "lucide-react-native/icons/calendar";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import Luggage from "lucide-react-native/icons/luggage";
import MapIcon from "lucide-react-native/icons/map";
import Ticket from "lucide-react-native/icons/ticket";
import Wallet from "lucide-react-native/icons/wallet";
import type { LucideIcon } from "lucide-react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";

import { hasMap, tripDays, tripMoney } from "@/features/travel/model";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { ModulePage } from "~/components/module-page";
import { Press } from "~/components/press";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { Go } from "~/screens/learn/look";
import { blocksText } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { HOME, LegView, LiveRows, Missing, TodoRows } from "./look";
import { calendarOf, daysText, mainLeg, MODULE, plannedDays, todoOf, tripHead, tripLead } from "./model";
import { useTravel } from "./provider";

export function TripScreen() {
  const { data, live, tripOf, openTrip, openExpense } = useTravel();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const trip = tripOf(id);
  if (!trip) return <Missing />;
  const own = live?.trip.trip.id === id ? live : null;
  const head = tripHead(trip, own, data);
  const leg = mainLeg(trip, data);
  const todo = todoOf([trip], data, true);
  const { money, items, packed, bookings } = trip;
  const days = tripDays(trip.trip).length;
  const planned = plannedDays(trip, data.timezone);
  const text = (cents: number) => tripMoney(cents, data.currency);
  const open = (page: "plan" | "rezerwacje" | "budzet" | "pakowanie" | "kalendarz" | "mapa") => () => router.push({ pathname: `${MODULE}/${page}/[id]`, params: { id } });
  return (
    <ModulePage title={trip.trip.title} lead={tripLead(trip)} back={HOME} onEdit={() => openTrip(trip)}>
      <Card style={styles.head}>
        <View style={styles.main}>
          <Txt color={colors.secondary} style={styles.small}>
            {head.label}
          </Txt>
          <Txt color={head.isBad ? colors.danger : colors.text} style={styles.value}>
            {head.value}
          </Txt>
          {head.note !== "" && (
            <Txt color={colors.secondary} style={styles.small}>
              {head.note}
            </Txt>
          )}
        </View>
        {leg && (
          <Press accessibilityLabel={`Rezerwacja lotu, ${leg.day}, ${leg.about}`} onPress={() => router.push({ pathname: `${MODULE}/rezerwacja/[id]`, params: { id: leg.bookingId } })} style={styles.leg}>
            <LegView leg={leg} />
          </Press>
        )}
      </Card>
      {own && (
        <Card style={styles.live}>
          <LiveRows live={own} />
          <View style={styles.button}>
            <Button label="Dodaj wydatek" onPress={() => openExpense(trip, null)} />
          </View>
        </Card>
      )}
      {todo.length > 0 && (
        <>
          <SectionHead title="Do zrobienia" />
          <TodoRows items={todo} />
        </>
      )}
      <View style={styles.pages}>
        <CardList inset={48}>
          <PageLink key="plan" Icon={CalendarDays} title="Plan dni" value={planned < days ? `${planned} z ${days} dni` : daysText(days)} onPress={open("plan")} />
          <PageLink key="bookings" Icon={Ticket} title="Rezerwacje" value={String(bookings.length)} note={money.due > 0 ? `do opłacenia ${text(money.due)}` : ""} onPress={open("rezerwacje")} />
          <PageLink key="budget" Icon={Wallet} title="Budżet" value={money.left < 0 ? `${text(-money.left)} ponad` : `zostaje ${text(money.left)}`} isBad={money.left < 0} onPress={open("budzet")} />
          <PageLink key="packing" Icon={Luggage} title="Do spakowania" value={items.length ? `${packed} z ${items.length}` : "bez listy"} onPress={open("pakowanie")} />
          <PageLink key="calendar" Icon={CalendarIcon} title="W Kalendarzu" value={trip.trip.inCalendar ? blocksText(calendarOf(trip, data).count) : "wyłączone"} onPress={open("kalendarz")} />
          {hasMap(trip) && <PageLink key="map" Icon={MapIcon} title="Mapa trasy" value="" onPress={open("mapa")} />}
        </CardList>
      </View>
    </ModulePage>
  );
}

const PageLink = ({ Icon, title, value, note = "", isBad, onPress }: { Icon: LucideIcon; title: string; value: string; note?: string; isBad?: boolean; onPress: () => void }) => (
  <Press accessibilityLabel={[title, value, note].filter(Boolean).join(", ")} onPress={onPress} style={styles.page}>
    <Icon size={20} color={colors.text} />
    <View style={styles.grow}>
      <Txt>{title}</Txt>
      {note !== "" && (
        <Txt variant="secondary" color={colors.now}>
          {note}
        </Txt>
      )}
    </View>
    <Txt variant="secondary" color={isBad ? colors.danger : colors.secondary} style={isBad && styles.strong}>
      {value}
    </Txt>
    <Go />
  </Press>
);

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  strong: { fontFamily: fonts.semibold },
  head: { borderRadius: 28 },
  main: { padding: 16 },
  small: { fontSize: 15, lineHeight: 20 },
  value: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 40, letterSpacing: -1.02, fontVariant: ["tabular-nums"] },
  leg: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 16, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  live: { borderRadius: 28, marginTop: 12, paddingTop: 6, paddingBottom: 16 },
  button: { paddingHorizontal: 16, paddingTop: 12 },
  pages: { paddingTop: 24 },
  page: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
});

// The trip on the day it starts, while it lasts and in the week before.
import * as Clipboard from "expo-clipboard";
import Copy from "lucide-react-native/icons/copy";
import { StyleSheet, View } from "react-native";

import type { TodayTripData } from "@/features/travel/load-travel";
import { bookingName, dm, flightLegs, hoursText, nights, tripCard, tripMoney, type TripTodo } from "@/features/travel/model";
import { plPlural } from "@/features/sport/model";

import { Button } from "~/components/button";
import { Card, CardList, Row } from "~/components/card";
import { Chip } from "~/components/choices";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { colors, fonts } from "~/theme";

import type { Day, LoadedDay } from "./day";
import { Headline, Kicker } from "./now-card";
import type { Actions } from "./use-actions";
import { clockText, dayRange, dayText, joined, onDay } from "./words";

export type TripPlace = "trip" | "expense" | "map";
type Props = { data: LoadedDay; day: Day; actions: Actions; onTrip: (place: TripPlace, day?: number | null) => void };

export function Trip({ data, day, actions, onTrip }: Props) {
  const toast = useToast();
  const loaded = data.trip as TodayTripData;
  const { context } = loaded;
  const trip = day.trip!;
  const card = tripCard(trip, context.timezone);
  const { trip: info } = trip.data;
  const { clock } = data.profile;
  const money = (cents: number) => tripMoney(cents, context.currency);
  const count = nights(info);
  const nightsText = count ? plPlural(count, "noc", "noce", "nocy") : "jeden dzień";
  const { phase } = card;
  const departure = flightLegs(trip.data, context.timezone)[0];
  const code = phase === "fly" ? card.rows.find((row) => row.flight?.code)?.flight?.code : undefined;
  const label = phase === "soon" ? `Za ${plPlural(card.daysTo, "dzień", "dni", "dni")}` : `${phase === "fly" && departure ? "Dziś wylot, dzień" : "Dzień"} ${card.day} z ${card.days}`;
  const meta =
    phase === "soon"
      ? joined(departure ? `Wylot ${onDay(departure.date)} o ${clockText(departure.startMin, clock)}` : `Początek ${onDay(info.start)}`, nightsText)
      : phase === "fly"
        ? joined(dayRange(info.start, info.end), nightsText)
        : "";

  async function copy(text: string) {
    const isCopied = await Clipboard.setStringAsync(text).catch(() => false);
    toast(isCopied ? `Skopiowano kod ${text}` : "Nie udało się skopiować kodu.");
  }

  return (
    <>
      <Card style={phase === "soon" && styles.apart}>
        <View style={styles.head}>
          <Kicker color={colors.trip}>{label}</Kicker>
          <Headline>{info.title}</Headline>
          {meta !== "" && (
            <Txt variant="secondary" color={colors.secondary}>
              {meta}
            </Txt>
          )}
        </View>
        {card.rows.map((row, i) => {
          const isNext = row.key === card.next?.key;
          const { point, flight } = row;
          const end = row.endMin !== null && !row.guessedEnd && clockText(row.endMin, clock);
          const place = flight ? flight.number : point && (point.atStay ? info.stay : point.place || point.address);
          const detail = joined(isNext && `za ${hoursText(card.nextIn)}`, place !== row.title && place, end && `${flight ? "lądowanie" : "do"} ${end}`);
          return (
            <View key={row.key}>
              {i > 0 && <View style={styles.line} />}
              <Row
                title={row.title}
                detail={detail || undefined}
                detailColor={isNext ? colors.now : undefined}
                isDimmed={row.past}
                leading={
                  <Txt variant="mono" style={styles.time}>
                    {row.startMin === null ? "" : clockText(row.startMin, clock)}
                  </Txt>
                }
              />
            </View>
          );
        })}
        {phase === "on" && (
          <Txt variant="secondary" color={colors.secondary} style={styles.money}>
            Wydatki dziś <Txt variant="secondary" style={styles.strong}>{money(card.spentToday)}</Txt>
            {info.budget > 0 ? `. ${card.money.left < 0 ? `${money(-card.money.left)} ponad budżet wyjazdu` : `Zostaje ${money(card.money.left)} z ${money(info.budget)}`}` : ""}
          </Txt>
        )}
        <View style={styles.buttons}>
          {phase === "on" ? (
            <>
              <Button label="Dodaj wydatek" containerStyle={styles.grow} onPress={() => onTrip("expense")} />
              <Button kind="quiet" label="Mapa" containerStyle={styles.grow} onPress={() => onTrip("map", card.day)} />
            </>
          ) : (
            <>
              {code && <Button label={`Kod ${code}`} Icon={Copy} containerStyle={styles.grow} onPress={() => void copy(code)} />}
              <Button kind="quiet" label="Otwórz wyjazd" containerStyle={styles.grow} onPress={() => onTrip("trip")} />
            </>
          )}
        </View>
      </Card>
      {card.todo.length > 0 && (
        <>
          <SectionHead title={phase === "fly" ? "Przed wyjściem" : "Do zrobienia przed wyjazdem"} count={String(card.todo.length)} />
          <CardList>
            {card.todo.map((todo) => {
              const row = todoRow(todo, trip.today, money);
              return (
                <Row
                  key={row.key}
                  title={row.title}
                  detail={row.detail}
                  trailing={<View style={styles.chip}><Chip label={row.button} accessibilityLabel={`${row.button}: ${row.title}`} onPress={() => (todo.kind === "pay" || todo.kind === "item" ? void actions.settleTrip(todo) : onTrip("trip"))} /></View>}
                />
              );
            })}
          </CardList>
        </>
      )}
    </>
  );
}

function todoRow(todo: TripTodo, today: string, money: (cents: number) => string): { key: string; title: string; detail?: string; button: string } {
  if (todo.kind === "item") return { key: todo.item.id, title: `Spakuj: ${todo.item.title}`, button: "Mam" };
  if (todo.kind === "pack") return { key: "pack", title: `Spakuj ${plPlural(todo.left, "rzecz", "rzeczy", "rzeczy")}`, detail: `gotowe ${todo.done} z ${todo.all}`, button: "Lista" };
  if (todo.kind === "days") {
    const { days } = todo;
    const title = days.length === 1 ? `Zaplanuj dzień ${days[0].day}` : `Zaplanuj ${days.length < 4 ? `dni ${days.map(({ day }) => day).join(", ")}` : plPlural(days.length, "dzień", "dni", "dni")}`;
    return { key: "days", title, detail: `${days.length > 1 ? "od " : ""}${dayText(days[0].date, "")}, nic w planie`, button: "Zaplanuj" };
  }
  const { id, title, dueDate, kind } = todo.booking;
  const due = !dueDate ? "" : dueDate < today ? `, po terminie (${dm(dueDate)})` : dueDate === today ? `, dziś${kind === "stay" ? " na miejscu" : ""}` : ` do ${dayText(dueDate, "")}`;
  return { key: id, title: `Zapłać: ${bookingName(title)}`, detail: `${money(todo.left)}${due}`, button: "Zapłacone" };
}

const styles = StyleSheet.create({
  apart: { marginTop: 12 },
  head: { paddingTop: 18, paddingHorizontal: 20, paddingBottom: 10 },
  line: { position: "absolute", top: 0, left: 76, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  time: { width: 48 },
  money: { paddingTop: 10, paddingHorizontal: 20 },
  strong: { fontFamily: fonts.semibold },
  buttons: { flexDirection: "row", gap: 10, paddingTop: 12, paddingHorizontal: 16, paddingBottom: 16 },
  grow: { flex: 1 },
  chip: { marginRight: -4 },
});

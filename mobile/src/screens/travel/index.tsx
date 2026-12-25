import Luggage from "lucide-react-native/icons/luggage";
import Map from "lucide-react-native/icons/map";
import Plus from "lucide-react-native/icons/plus";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { nightsText } from "@/features/travel/list-model";
import type { TripSummary } from "@/features/travel/model";

import { Button } from "~/components/button";
import { Card, CardList, Row } from "~/components/card";
import { MapView } from "~/components/map-view";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { Numbers } from "~/screens/habits";
import { Go } from "~/screens/learn/look";
import { PageRow } from "~/screens/projects";
import { colors, fonts } from "~/theme";

import { LiveRows, TodoRows, tripPath, TripRows } from "./look";
import { tripsScene } from "./map-model";
import { daysText, leftText, type Live, MODULE, overview, shortDay, TEMPLATE_NAMES, termText } from "./model";
import { useTravel } from "./provider";

const FIRST_TODO = 3;
const FIRST_PAST = 3;

export function TravelScreen() {
  const { data, live, now, openTrip, openExpense } = useTravel();
  const router = useRouter();
  // From another module: a new trip, or an expense of the one that is on
  const { add, link } = useLocalSearchParams<{ add?: string; link?: string }>();
  const opened = useRef<string | null>(null);
  const openLinked = useEffectEvent(() => {
    if (!link || opened.current === link) return;
    opened.current = link;
    if (add === "expense" && live) openExpense(live.trip, null);
    else if (add) openTrip(null);
  });
  useEffect(() => openLinked(), [link]);
  const [isWhole, setWhole] = useState(false);
  const { lead, nearest, todo, others, past, year, numbers } = overview(data, now);
  return (
    <Place
      title="Podróże"
      lead={lead}
      left={<BackPill label="Moduły" accessibilityLabel="Wróć do modułów" onPress={() => router.dismissTo("/moduly")} />}
      right={<RoundButtons actions={[{ Icon: Plus, label: "Dodaj wyjazd", onPress: () => openTrip(null) }]} />}
    >
      {data.trips.length === 0 ? (
        <Card style={styles.empty}>
          <Txt variant="sheetTitle" accessibilityRole="header">
            Dokąd jedziesz?
          </Txt>
          <Txt color={colors.secondary} style={styles.emptyText}>
            Podaj cel i daty. Resztę, czyli plan dni, rezerwacje, budżet i listę rzeczy, uzupełnisz po kolei.
          </Txt>
          <Button label="Dodaj wyjazd" onPress={() => openTrip(null)} />
        </Card>
      ) : (
        <>
          {live ? (
            <LiveCard live={live} />
          ) : nearest ? (
            <NearestCard trip={nearest} />
          ) : (
            <Card style={styles.next}>
              <Row title="Zaplanuj kolejny wyjazd" detail="wystarczy cel i daty" trailing={<Go />} onPress={() => openTrip(null)} />
            </Card>
          )}
          {todo.length > 0 && (
            <>
              <SectionHead title="Do zrobienia" />
              <TodoRows items={isWhole ? todo : todo.slice(0, FIRST_TODO)} onMore={todo.length > FIRST_TODO && !isWhole ? { label: `Pokaż wszystkie ${todo.length}`, onPress: () => setWhole(true) } : undefined} />
            </>
          )}
          {others.length > 0 && (
            <>
              <SectionHead title="Kolejne" />
              <TripRows rows={others} />
            </>
          )}
          {numbers.length > 0 && (
            <>
              <SectionHead title={`Rok ${year}`} />
              <Card style={styles.clipped}>
                <Numbers cells={numbers} />
              </Card>
            </>
          )}
          {past.length > 0 && (
            <>
              <SectionHead title="Minione" />
              <TripRows rows={past.slice(0, FIRST_PAST)} />
            </>
          )}
          <View style={styles.pages}>
            <CardList inset={48}>
              <PageRow key="all" Icon={Map} title="Wszystkie na mapie" value={String(data.trips.length)} onPress={() => router.push(`${MODULE}/wszystkie`)} />
              <PageRow key="templates" Icon={Luggage} title="Szablony pakowania" value={String(TEMPLATE_NAMES.length)} onPress={() => router.push(`${MODULE}/szablony`)} />
            </CardList>
          </View>
        </>
      )}
    </Place>
  );
}

function NearestCard({ trip }: { trip: TripSummary }) {
  const router = useRouter();
  const { title, start, end } = trip.trip;
  const [value, unit] = daysText(trip.daysTo).split(" ");
  const isToday = trip.daysTo <= 0;
  const scene = tripsScene([trip], 96);
  return (
    <Press accessibilityLabel={`Otwórz wyjazd: ${title}, ${isToday ? "dziś" : `${value} ${unit} do wyjazdu`}`} onPress={() => router.push(tripPath(trip.trip.id))}>
      <Card style={styles.big}>
        {scene && <MapView scene={scene} height={250} />}
        <View style={scene ? styles.over : styles.count}>
          <Txt style={[styles.days, scene && styles.glow]}>{isToday ? "Dziś" : value}</Txt>
          <Txt variant="bodyStrong" style={scene && styles.glow}>{isToday ? "początek wyjazdu" : `${unit} do wyjazdu`}</Txt>
        </View>
        <View style={styles.foot}>
          <View style={styles.grow}>
            <Txt style={styles.name}>{title}</Txt>
            <Txt color={colors.secondary} style={styles.term}>
              {`${termText({ start, end })}, ${trip.nights ? nightsText(trip.nights) : "jeden dzień"}`}
            </Txt>
          </View>
          <Go />
        </View>
      </Card>
    </Press>
  );
}

function LiveCard({ live }: { live: Live }) {
  const { data, openExpense } = useTravel();
  const router = useRouter();
  const { trip } = live;
  const { id, title } = trip.trip;
  return (
    <Card style={styles.live}>
      <Press accessibilityLabel={`Otwórz wyjazd: ${title}`} onPress={() => router.push(tripPath(id))} style={styles.foot}>
        <View style={styles.grow}>
          <Txt variant="secondary" color={colors.now} style={styles.strong}>
            {`Dzień ${live.day} z ${live.days}, ${shortDay(live.today, "")}`}
          </Txt>
          <Txt style={styles.liveName}>{title}</Txt>
        </View>
        <Go />
      </Press>
      <LiveRows live={live} />
      <View style={styles.buttons}>
        <Button containerStyle={styles.grow} label="Dodaj wydatek" onPress={() => openExpense(trip, null)} />
        <Button containerStyle={styles.grow} kind="quiet" label="Plan dnia" onPress={() => router.push({ pathname: `${MODULE}/plan/[id]`, params: { id, day: String(live.day) } })} />
      </View>
      <Txt variant="secondary" color={trip.money.left < 0 ? colors.danger : colors.secondary} style={styles.left}>
        {leftText(trip, data.currency)}
      </Txt>
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  clipped: { overflow: "hidden" },
  strong: { fontFamily: fonts.semibold },
  empty: { borderRadius: 28, paddingTop: 22, paddingHorizontal: 16, paddingBottom: 16 },
  emptyText: { paddingTop: 4, paddingBottom: 18 },
  next: { borderRadius: 28, paddingVertical: 8 },
  big: { borderRadius: 28, overflow: "hidden" },
  count: { paddingHorizontal: 16, paddingTop: 14 },
  over: { position: "absolute", left: 16, top: 12 },
  glow: { textShadowColor: "#ffffff", textShadowRadius: 8, textShadowOffset: { width: 0, height: 0 } },
  days: { fontFamily: fonts.bold, fontSize: 56, lineHeight: 62, letterSpacing: -1.96, fontVariant: ["tabular-nums"] },
  foot: { minHeight: 74, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  name: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, letterSpacing: -0.48 },
  term: { fontSize: 15, lineHeight: 20 },
  live: { borderRadius: 28, paddingTop: 6, paddingBottom: 16 },
  liveName: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.58 },
  buttons: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  left: { paddingHorizontal: 16, paddingTop: 12, textAlign: "center" },
  pages: { paddingTop: 24 },
});

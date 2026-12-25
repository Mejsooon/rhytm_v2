import Box from "lucide-react-native/icons/box";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import ChefHat from "lucide-react-native/icons/chef-hat";
import Plus from "lucide-react-native/icons/plus";
import ShoppingBasket from "lucide-react-native/icons/shopping-basket";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useEffectEvent, useRef } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { Go, LinkRow } from "~/screens/learn/look";
import { PageRow } from "~/screens/projects";
import { dayRange, weekdayLower } from "~/screens/today/words";
import { colors, fonts } from "~/theme";

import { MacroBar, Meals, StackBar } from "./look";
import { dayView, fullDays, macrosOf, nextMeal, num, stackOf, todayShopping, type Waiting, waitingYesterday } from "./model";
import { useFood } from "./provider";

export function FoodScreen() {
  const { data, index, openAdd } = useFood();
  const router = useRouter();
  const toast = useToast();
  const { today, entries, recipes, products } = data;
  const isEmpty = entries.length === 0 && recipes.length === 0;
  const waiting = waitingYesterday({ data, index });
  const add = () => openAdd(today, nextMeal(data));
  // From another module: something new on the plate
  const { add: isAdding, link } = useLocalSearchParams<{ add?: string; link?: string }>();
  const opened = useRef<string | null>(null);
  const openLinked = useEffectEvent(() => {
    if (!link || opened.current === link) return;
    opened.current = link;
    if (isAdding) add();
  });
  useEffect(() => openLinked(), [link]);
  const notYet = (what: string) => toast(`${what}: jeszcze nie działa w tej wersji aplikacji.`);
  return (
    <Place
      title="Odżywianie"
      lead={`${weekdayLower(today)}, ${dayRange(today, today)}`}
      left={<BackPill label="Moduły" accessibilityLabel="Wróć do modułów" onPress={() => router.dismissTo("/moduly")} />}
      right={<RoundButtons actions={[{ Icon: Plus, label: "Dodaj posiłek", onPress: add }]} />}
    >
      {waiting && <Yesterday waiting={waiting} />}
      {isEmpty ? (
        <Card style={styles.empty}>
          <Txt variant="sheetTitle" accessibilityRole="header">
            Co dziś jesz?
          </Txt>
          <Txt color={colors.secondary} style={styles.emptyText}>
            Dodaj jeden posiłek, a pokażemy, ile zostało na dziś. Przepisy możesz dopisać później.
          </Txt>
          <Button label="Dodaj posiłek" onPress={add} />
        </Card>
      ) : (
        <>
          <Balance onOpen={() => router.push("/moduly/odzywianie/bilans")} />
          <Meals food={{ data, index }} date={today} />
        </>
      )}
      <View style={styles.links}>
        <CardList inset={48}>
          <PageRow Icon={CalendarDays} title="Plan posiłków" value={isEmpty ? "" : fullDays({ data, index })} onPress={() => router.push("/moduly/odzywianie/plan")} />
          <PageRow Icon={ShoppingBasket} title="Zakupy" value={isEmpty ? "" : todayShopping(data)} onPress={() => router.push("/moduly/odzywianie/zakupy")} />
          <PageRow Icon={ChefHat} title="Przepisy" value={String(recipes.length)} onPress={() => notYet("Przepisy")} />
          <PageRow Icon={Box} title="Produkty" value={String(products.length)} onPress={() => notYet("Produkty")} />
        </CardList>
      </View>
    </Place>
  );
}

function Balance({ onOpen }: { onOpen: () => void }) {
  const { data, index } = useFood();
  const view = dayView({ data, index }, data.today);
  const { left, need, totals } = view;
  return (
    <Press accessibilityLabel={`Otwórz bilans dnia. ${left < 0 ? "Ponad zapotrzebowanie" : "Zostało na dziś"}: ${num(Math.abs(left))} kcal`} onPress={onOpen}>
      <Card style={styles.balance}>
        <View style={styles.top}>
          <Txt variant="secondary" color={colors.secondary} style={styles.grow}>
            {left < 0 ? "Ponad zapotrzebowanie" : "Zostało na dziś"}
          </Txt>
          <Go />
        </View>
        <Txt color={left < 0 ? colors.danger : colors.text} style={styles.left}>
          {`${num(Math.abs(left))} `}
          <Txt color={left < 0 ? colors.danger : colors.text} style={styles.unit}>
            kcal
          </Txt>
        </Txt>
        <StackBar stack={stackOf(view)} />
        <Txt variant="secondary" color={colors.secondary}>
          {`zjedzone ${num(totals.eaten.kcal)}, w planie ${num(totals.plan.kcal)} z ${num(need)}`}
        </Txt>
        <View style={styles.macros}>
          {macrosOf(view).map((macro) => (
            <View key={macro.key} style={styles.grow}>
              <Txt variant="secondary" color={colors.secondary}>
                {macro.label}
              </Txt>
              <Txt numberOfLines={1} adjustsFontSizeToFit style={styles.macro}>
                {macro.eaten}
                {macro.goal && <Txt variant="secondary" color={colors.secondary}>{` ${macro.goal}`}</Txt>}
              </Txt>
              <MacroBar macro={macro} />
            </View>
          ))}
        </View>
      </Card>
    </Press>
  );
}

function Yesterday({ waiting: { title, rows } }: { waiting: Waiting }) {
  const { change } = useFood();
  return (
    <View style={styles.yesterday}>
      <CardList>
        <View>
          <View style={styles.ask}>
            <Txt variant="bodyStrong" accessibilityRole="header">
              {title}
            </Txt>
          </View>
          {rows.map(({ entry, name, detail }) => (
            <View key={entry.id} style={styles.waiting}>
              <Txt style={styles.medium}>{name}</Txt>
              <Txt variant="secondary" color={colors.secondary}>
                {detail}
              </Txt>
              <View style={styles.answers}>
                <Button label="Zjedzone" accessibilityLabel={`Zjedzone: ${name}`} containerStyle={styles.grow} onPress={() => change([{ op: "status", id: entry.id, status: "eaten" }], `Zjedzone wczoraj: ${name}`)} />
                <Button kind="quiet" label="Pominięte" accessibilityLabel={`Pominięte: ${name}`} containerStyle={styles.grow} onPress={() => change([{ op: "status", id: entry.id, status: "skipped" }], `Pominięte wczoraj: ${name}`)} />
              </View>
            </View>
          ))}
        </View>
        {rows.length > 1 && <LinkRow label="Wszystko zjedzone" onPress={() => change(rows.map(({ entry }) => ({ op: "status", id: entry.id, status: "eaten" })), "Wczoraj wszystko zjedzone")} />}
      </CardList>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  medium: { fontFamily: fonts.medium },
  balance: { borderRadius: 28, padding: 16, marginBottom: 12 },
  top: { flexDirection: "row", alignItems: "center" },
  left: { fontFamily: fonts.bold, fontSize: 48, lineHeight: 54, letterSpacing: -1.68, marginBottom: 9, fontVariant: ["tabular-nums"] },
  unit: { fontFamily: fonts.bold, fontSize: 22, letterSpacing: -0.44 },
  macros: { flexDirection: "row", gap: 14, paddingTop: 16 },
  macro: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 22, letterSpacing: -0.34, fontVariant: ["tabular-nums"] },
  yesterday: { marginBottom: 12 },
  ask: { minHeight: 56, justifyContent: "center", paddingHorizontal: 16 },
  waiting: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14 },
  answers: { flexDirection: "row", gap: 8, paddingTop: 10 },
  empty: { borderRadius: 28, paddingTop: 22, paddingHorizontal: 16, paddingBottom: 16, marginBottom: 12 },
  emptyText: { paddingTop: 4, paddingBottom: 18 },
  links: { paddingTop: 12 },
});

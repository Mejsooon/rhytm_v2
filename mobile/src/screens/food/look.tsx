import type { LucideIcon } from "lucide-react-native";
import Cherry from "lucide-react-native/icons/cherry";
import CookingPot from "lucide-react-native/icons/cooking-pot";
import Moon from "lucide-react-native/icons/moon";
import Plus from "lucide-react-native/icons/plus";
import Sun from "lucide-react-native/icons/sun";
import type { ComponentProps } from "react";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import Animated, { cubicBezier } from "react-native-reanimated";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { Macro, Meal, Recipe } from "@/features/food/model";

import { Card, CardList, Dot } from "~/components/card";
import { CheckMark } from "~/components/choices";
import { ModulePage } from "~/components/module-page";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { IconTile, type Tint } from "~/screens/settings/rows";
import { colors, fonts } from "~/theme";
import { motion } from "~/utils/motion";

import { type Choice, type EntryRow, type Food, grams, isOpenDay, kcal, MACROS, mealsOf, type MealView, num, type MacroView, type Stack } from "./model";
import { useFood } from "./provider";

export const HOME = { label: "Odżywianie", path: "/moduly/odzywianie" } as const;
export const FoodPage = (props: Omit<ComponentProps<typeof ModulePage>, "back">) => <ModulePage {...props} back={HOME} />;

const EATEN = colors.green;
const MEAL_LOOK: Record<Meal, { Icon: LucideIcon; tint: Tint }> = {
  br: { Icon: Sun, tint: "gold" },
  lu: { Icon: CookingPot, tint: "orange" },
  sn: { Icon: Cherry, tint: "purple" },
  di: { Icon: Moon, tint: "sea" },
};

export const MealTile = ({ meal }: { meal: Meal }) => <IconTile {...MEAL_LOOK[meal]} />;

// Eaten and planned out of what the day needs
export const StackBar = ({ stack, style }: { stack: Stack; style?: ViewStyle }) => (
  <View style={[styles.stack, style]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
    {stack.eaten > 0 && <Animated.View style={[grow, { width: `${stack.eaten}%`, backgroundColor: EATEN }]} />}
    {stack.plan > 0 && <Animated.View style={[grow, { width: `${stack.plan}%`, backgroundColor: stack.isOver ? "#e98f86" : "#a9c8b1" }]} />}
  </View>
);
export const MacroBar = ({ macro, isLarge }: { macro: MacroView; isLarge?: boolean }) => (
  <View style={[styles.macro, isLarge && styles.largeMacro]}>
    <Animated.View style={[styles.part, grow, { width: `${macro.totalPart}%`, backgroundColor: macro.color, opacity: 0.3 }]} />
    <Animated.View style={[styles.part, grow, { width: `${macro.eatenPart}%`, backgroundColor: macro.color }]} />
  </View>
);

export const Thirds = ({ value, style }: { value: Macro; style?: StyleProp<ViewStyle> }) => (
  <View style={[styles.thirds, style]}>
    {MACROS.map(({ key, label, color }) => (
      <View key={key} style={styles.grow}>
        <View style={styles.name}>
          <Dot color={color} />
          <Txt variant="secondary" color={colors.secondary}>
            {label}
          </Txt>
        </View>
        <Txt style={styles.third}>{grams(value[key])}</Txt>
      </View>
    ))}
  </View>
);

export const ChoiceRow = ({ choice: { name, detail, value }, onPress }: { choice: Choice; onPress: () => void }) => (
  <Press accessibilityLabel={`${name}, ${value}, ${detail}`} onPress={onPress} style={styles.choice}>
    <View style={styles.grow}>
      <Txt>{name}</Txt>
      <Txt variant="secondary" color={colors.secondary}>
        {detail}
      </Txt>
    </View>
    <Txt variant="bodyStrong" style={styles.number}>
      {value}
    </Txt>
  </Press>
);

// Kcal and macro of one item
export const ValueCard = ({ value }: { value: Macro }) => (
  <Card style={styles.value}>
    <View accessible accessibilityLiveRegion="polite" accessibilityLabel={[kcal(value.kcal), ...MACROS.map(({ key, label }) => `${label} ${grams(value[key])}`)].join(", ")}>
      <Txt style={styles.energy}>
        {`${num(value.kcal)} `}
        <Txt style={styles.unit}>kcal</Txt>
      </Txt>
      <Thirds value={value} />
    </View>
  </Card>
);

// `food`: of the shown week
export const Meals = ({ food, date }: { food: Food; date: IsoDate }) => mealsOf(food, date).map((meal) => <MealCard key={meal.key} date={date} meal={meal} />);
function MealCard({ date, meal }: { date: IsoDate; meal: MealView }) {
  const { data, change, openAdd, openEntry, sayLocked } = useFood();
  const guarded = (act: () => void) => (isOpenDay(date, data) ? act : sayLocked);
  const offer = ({ id, name }: Recipe) => change([{ op: "add", date, meal: meal.key, recipeId: id, qty: 1 }], `${name} na ${meal.acc}`);
  return (
    <View style={styles.card}>
      <CardList inset={meal.offers.length > 0 ? 16 : 58}>
        <View>
          <View style={styles.head}>
            <MealTile meal={meal.key} />
            <View style={styles.grow}>
              <Txt variant="bodyStrong" accessibilityRole="header">
                {meal.label}
              </Txt>
              <Txt variant="secondary" color={colors.secondary}>
                {meal.time}
              </Txt>
            </View>
            {meal.sum !== "" && (
              <Txt variant="secondary" color={colors.secondary} style={styles.sum}>
                {meal.sum}
              </Txt>
            )}
            <Press accessibilityLabel={`Dodaj na ${meal.acc}`} onPress={guarded(() => openAdd(date, meal.key))} style={styles.plus}>
              <Plus size={21} color={colors.link} />
            </Press>
          </View>
          {meal.offers.length > 0 && (
            <Txt variant="secondary" color={colors.secondary} style={styles.offers}>
              {meal.offerText}
            </Txt>
          )}
        </View>
        {meal.rows.map((row) => (
          <FoodRow
            key={row.entry.id}
            row={row}
            canCheck={date <= data.today}
            onCheck={guarded(() => change([{ op: "status", id: row.entry.id, status: row.isEaten ? "plan" : "eaten" }], null))}
            onOpen={guarded(() => openEntry(row.entry))}
          />
        ))}
        {meal.offers.map(({ recipe, detail }) => (
          <Press key={recipe.id} accessibilityLabel={`Wstaw na ${meal.acc}: ${recipe.name}`} onPress={() => offer(recipe)} style={styles.row}>
            <View style={styles.grow}>
              <Txt>{recipe.name}</Txt>
              <Txt variant="secondary" color={colors.secondary}>
                {detail}
              </Txt>
            </View>
            <Txt variant="bodyStrong" color={colors.link}>
              Wstaw
            </Txt>
          </Press>
        ))}
      </CardList>
    </View>
  );
}

function FoodRow({ row: { name, detail, value, isEaten, isDimmed, isUnanswered }, canCheck, onCheck, onOpen }: { row: EntryRow; canCheck: boolean; onCheck: () => void; onOpen: () => void }) {
  const color = isDimmed ? colors.secondary : colors.text;
  return (
    <View style={styles.entry}>
      {canCheck && (
        <Press accessibilityRole="checkbox" accessibilityLabel={`Zjedzone: ${name}`} accessibilityState={{ checked: isEaten }} onPress={onCheck} style={styles.check}>
          <CheckMark isOn={isEaten} size={28} />
        </Press>
      )}
      <Press accessibilityLabel={`Zmień: ${[name, detail, isUnanswered && "bez odpowiedzi", value !== "–" && `${value} kcal`].filter(Boolean).join(", ")}`} onPress={onOpen} containerStyle={styles.grow} style={[styles.row, canCheck && styles.checked]}>
        <View style={styles.grow}>
          <Txt color={color}>{name}</Txt>
          <Txt variant="secondary" color={colors.secondary}>
            {detail}
            {isUnanswered && (
              <Txt variant="secondary" color={colors.now}>
                , bez odpowiedzi
              </Txt>
            )}
          </Txt>
        </View>
        <Txt variant="bodyStrong" color={color} style={styles.number}>
          {value}
        </Txt>
      </Press>
    </View>
  );
}

const grow = motion({ transitionProperty: "width", transitionDuration: "400ms", transitionTimingFunction: cubicBezier(0.32, 0.72, 0, 1) });

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  number: { fontVariant: ["tabular-nums"] },
  stack: { flexDirection: "row", gap: 2, height: 12, borderRadius: 6, overflow: "hidden", backgroundColor: "#ececeb", marginTop: 14, marginBottom: 8 },
  macro: { height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: "#ececeb", marginTop: 6 },
  largeMacro: { height: 8, borderRadius: 4 },
  part: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 4 },
  value: { paddingHorizontal: 16, paddingVertical: 14 },
  energy: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 36, letterSpacing: -0.84, fontVariant: ["tabular-nums"] },
  unit: { fontFamily: fonts.bold, fontSize: 17, letterSpacing: -0.17 },
  thirds: { flexDirection: "row", gap: 14, paddingTop: 8 },
  name: { flexDirection: "row", alignItems: "center", gap: 6 },
  third: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 22, letterSpacing: -0.34, fontVariant: ["tabular-nums"] },
  choice: { minHeight: 62, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  card: { marginBottom: 12 },
  head: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 16, paddingRight: 6, paddingVertical: 8 },
  sum: { fontFamily: fonts.medium, fontVariant: ["tabular-nums"] },
  plus: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  offers: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 2 },
  entry: { flexDirection: "row", alignItems: "center" },
  check: { width: 58, height: 58, alignItems: "center", justifyContent: "center" },
  row: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  checked: { paddingLeft: 0 },
});

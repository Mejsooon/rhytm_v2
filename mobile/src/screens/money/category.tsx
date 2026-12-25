import { useLocalSearchParams, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";

import { Card, Row } from "~/components/card";
import { Glass } from "~/components/glass";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { BackPill } from "~/components/round-buttons";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { BudgetBar, BudgetNote, Go, Quiet, TxDays } from "./look";
import { budgetOf, groupByDay, type HistoryBar, historyOf, monthWord } from "./model";
import { useMoney } from "./provider";

const OVER = "#d9836f";
const SHOWN = "#6b9a78";
const OTHER = "#c5d8ca";

export function CategoryScreen() {
  const { data, stats, openCategory } = useMoney();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const own = stats.byCategory.find(({ category }) => category.id === id);
  const back = <BackPill label="Pieniądze" accessibilityLabel="Wróć: Pieniądze" onPress={() => router.dismissTo("/moduly/pieniadze")} />;
  if (!own)
    return (
      <Place title="Kategoria" left={back}>
        <Quiet>Tej kategorii już nie ma.</Quiet>
      </Place>
    );
  const { category } = own;
  const budget = budgetOf(own, data, stats);
  const history = historyOf(data, category);
  const txs = data.txs.filter(({ kind, categoryId }) => kind === "expense" && categoryId === id);
  return (
    <Place
      title={category.name}
      lead={`${monthWord(data.month)} ${data.month.slice(0, 4)}`}
      left={back}
      right={
        <Press accessibilityLabel="Edytuj kategorię" onPress={() => openCategory(category)}>
          <Glass radius={22} style={styles.edit}>
            <Txt variant="bodyStrong">Edytuj</Txt>
          </Glass>
        </Press>
      }
    >
      <Card style={styles.budget}>
        <Txt style={styles.spent}>
          {budget.value}
          <Txt color={colors.secondary} style={styles.limit}>
            {budget.limit}
          </Txt>
        </Txt>
        <BudgetBar budget={budget} isLarge />
        <BudgetNote budget={budget} isLarge />
      </Card>
      {history.length > 0 && <History bars={history} />}
      {category.system === "fixed" && (
        <Card style={styles.link}>
          <Row title="Subskrypcje" detail="to one zasilają tę kategorię" trailing={<Go />} onPress={() => router.push({ pathname: "/moduly/pieniadze/subskrypcje", params: { from: category.id } })} />
        </Card>
      )}
      {txs.length > 0 ? (
        <TxDays groups={groupByDay(txs, data)} data={data} />
      ) : (
        <View style={styles.none}>
          <Quiet>Bez transakcji w tym miesiącu.</Quiet>
        </View>
      )}
    </Place>
  );
}

const History = ({ bars }: { bars: HistoryBar[] }) => (
  <Card style={styles.history}>
    <View style={styles.bars}>
      {bars.map(({ month, name, value, height, limit, isOver, isShown }) => (
        <View key={month} accessible style={styles.column}>
          <Txt style={styles.value}>{value}</Txt>
          <View style={styles.chart}>
            <View style={[styles.bar, { height: `${height * 100}%`, backgroundColor: isOver ? OVER : isShown ? SHOWN : OTHER }]} />
            {limit !== null && <View style={[styles.mark, { bottom: `${limit * 100}%` }]} />}
          </View>
          <Txt variant="secondary" color={colors.secondary}>
            {name}
          </Txt>
        </View>
      ))}
    </View>
    {bars.some(({ limit }) => limit !== null) && (
      <Txt variant="secondary" color={colors.secondary} style={styles.about}>
        Kreska to limit w danym miesiącu.
      </Txt>
    )}
  </Card>
);

const styles = StyleSheet.create({
  edit: { height: 44, paddingHorizontal: 18, justifyContent: "center" },
  budget: { paddingTop: 18, paddingHorizontal: 16, paddingBottom: 16, borderRadius: 28 },
  spent: { fontFamily: fonts.bold, fontSize: 36, lineHeight: 42, letterSpacing: -1.15, fontVariant: ["tabular-nums"] },
  limit: { fontSize: 16, lineHeight: 22, letterSpacing: -0.18 },
  link: { marginTop: 12 },
  none: { paddingTop: 22 },
  history: { padding: 16, marginTop: 12 },
  bars: { flexDirection: "row", gap: 14 },
  column: { flex: 1, alignItems: "center" },
  value: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, fontVariant: ["tabular-nums"] },
  chart: { alignSelf: "stretch", height: 110, marginVertical: 6 },
  bar: { position: "absolute", left: 0, right: 0, bottom: 0, borderRadius: 10 },
  mark: { position: "absolute", left: -4, right: -4, height: 2, borderRadius: 1, backgroundColor: "#4b4b52", boxShadow: "0 0 0 1.5px #ffffff" },
  about: { paddingTop: 10, textAlign: "center" },
});

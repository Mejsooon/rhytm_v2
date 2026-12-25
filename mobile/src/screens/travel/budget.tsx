import { useLocalSearchParams } from "expo-router";
import { StyleSheet, View } from "react-native";

import { Button } from "~/components/button";
import { Card, CardList, Dot, Row } from "~/components/card";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { Numbers } from "~/screens/habits";
import { Quiet } from "~/screens/learn/look";
import { colors, fonts } from "~/theme";

import { Amount, TripPage } from "./look";
import { budgetOf, plain, subtitleOf } from "./model";
import { useTravel } from "./provider";

export function BudgetScreen() {
  const { data, openExpense, openPoint } = useTravel();
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <TripPage id={id} title="Budżet" lead={({ trip }) => subtitleOf(trip)}>
      {(trip) => {
        const { label, value, isOver, note, parts, numbers, expenses, planned } = budgetOf(trip, data);
        const rest = 1 - parts.reduce((sum, { part }) => sum + part, 0);
        const add = () => openExpense(trip, null);
        return (
          <>
            <Card style={styles.head}>
              <Txt color={colors.secondary} style={styles.small}>
                {label}
              </Txt>
              <Txt color={isOver ? colors.danger : colors.text} style={styles.value}>
                {value}
              </Txt>
              <Txt color={colors.secondary} style={styles.small}>
                {note}
              </Txt>
              <View style={styles.bar} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                {parts.map((part) => part.part > 0 && <View key={part.label} style={{ flexGrow: part.part, backgroundColor: part.color }} />)}
                {rest > 0 && <View style={{ flexGrow: rest }} />}
              </View>
              {parts.map((part) => (
                <View key={part.label} accessible style={styles.legend}>
                  <Dot color={part.color} />
                  <Txt style={styles.grow}>{part.label}</Txt>
                  <Amount>{part.value}</Amount>
                </View>
              ))}
            </Card>
            <View style={styles.gap} />
            <Card style={styles.clipped}>
              <Numbers cells={numbers} />
            </Card>
            <SectionHead title="Inne wydatki" link={expenses.length ? "Dodaj" : undefined} linkLabel="Dodaj wydatek" onLink={add} />
            {expenses.length ? (
              <CardList>
                {expenses.map(({ payment, title, detail, value: amount }) => (
                  <Row key={payment.id} title={title} detail={detail} trailing={<Amount>{amount}</Amount>} onPress={() => openExpense(trip, payment)} />
                ))}
              </CardList>
            ) : (
              <Card style={styles.empty}>
                <Txt color={colors.secondary}>{trip.trip.inMoney ? "Tu trafiają kawy, taksówki i pamiątki. Zapisane od razu są w\u00a0Pieniądzach." : "Tu trafiają kawy, taksówki i pamiątki. Zostają tylko w\u00a0tym wyjeździe, bo ma wyłączone Pieniądze."}</Txt>
                <Button label="Dodaj wydatek" onPress={add} />
              </Card>
            )}
            {planned.length > 0 && (
              <>
                <SectionHead title="Koszty z planu dni" />
                <CardList>
                  {planned.map(({ point, detail, value: amount }) => (
                    <Row key={point.id} title={plain(point.title)} detail={detail} trailing={<Amount>{amount}</Amount>} onPress={() => openPoint(trip, point, point.day)} />
                  ))}
                </CardList>
                <Quiet style={styles.note}>{trip.trip.inMoney ? "To szacunek. W\u00a0Pieniądzach pojawi się dopiero wpisany wydatek." : "Koszt punktów planu wliczamy do budżetu."}</Quiet>
              </>
            )}
          </>
        );
      }}
    </TripPage>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  clipped: { overflow: "hidden" },
  small: { fontSize: 15, lineHeight: 20 },
  head: { borderRadius: 28, padding: 16 },
  value: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 40, letterSpacing: -1.02, fontVariant: ["tabular-nums"] },
  bar: { flexDirection: "row", gap: 2, height: 12, borderRadius: 6, overflow: "hidden", marginTop: 12, marginBottom: 8, backgroundColor: "#e9e9e8" },
  legend: { minHeight: 34, flexDirection: "row", alignItems: "center", gap: 10 },
  gap: { height: 12 },
  empty: { padding: 16, gap: 16 },
  note: { paddingTop: 10 },
});

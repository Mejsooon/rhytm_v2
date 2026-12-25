import Copy from "lucide-react-native/icons/copy";
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "~/components/button";
import { Card, CardList } from "~/components/card";
import { CheckMark, Chip, ChipLine } from "~/components/choices";
import { Press } from "~/components/press";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { Bar, Empty, Go, Quiet } from "~/screens/learn/look";
import { colors } from "~/theme";

import { FoodPage } from "./look";
import { daysOf, firstPeriod, type Period, periodsOf, type ShoppingItem, shoppingView } from "./model";
import { useFood } from "./provider";

export function ShoppingScreen() {
  const { data, openItem } = useFood();
  const toast = useToast();
  const [picked, setPicked] = useState<Period>(() => firstPeriod(data));
  const periods = periodsOf(data);
  // "Do niedzieli" is gone on Sunday
  const period = periods.some(({ value }) => value === picked) ? picked : "7d";
  const { days, isEmpty, title, count, part, unplanned, groups, home, copy } = shoppingView(data, period);
  const open = ({ row }: ShoppingItem) => openItem(row, daysOf(period, data));
  const copyList = () =>
    void Clipboard.setStringAsync(copy).then(
      () => toast("Lista skopiowana"),
      () => toast("Nie udało się skopiować listy. Spróbuj ponownie."),
    );
  return (
    <FoodPage title="Zakupy" lead={days}>
      <View style={styles.periods}>
        <ChipLine label="Na kiedy">
          {periods.map(({ value, label }) => (
            <Chip key={value} role="radio" isWhite label={label} isOn={value === period} onPress={() => setPicked(value)} />
          ))}
        </ChipLine>
      </View>
      {isEmpty ? (
        <Empty>Nic do kupienia. Lista bierze składniki z zaplanowanych posiłków, więc najpierw dodaj je do planu.</Empty>
      ) : (
        <>
          <Card style={styles.summary}>
            <View style={styles.top} accessibilityLiveRegion="polite">
              <Txt variant="sheetTitle" style={styles.grow}>
                {title}
              </Txt>
              <Txt variant="secondary" color={colors.secondary} style={styles.number}>
                {count}
              </Txt>
            </View>
            <Bar part={part} color={colors.green} style={styles.bar} />
          </Card>
          {unplanned !== "" && <Quiet style={styles.unplanned}>{unplanned}</Quiet>}
          {groups.map(({ label, items }) => (
            <View key={label}>
              <SectionHead title={label} isSmall />
              <CardList inset={58}>
                {items.map((item) => (
                  <ItemRow key={item.row.product.id} item={item} onOpen={() => open(item)} />
                ))}
              </CardList>
            </View>
          ))}
          {copy !== "" && <Button kind="quiet" isGray Icon={Copy} label="Kopiuj listę" containerStyle={styles.copy} onPress={copyList} />}
          {home.length > 0 && (
            <>
              <SectionHead title="Mam w domu" />
              <CardList>
                {home.map((item) => (
                  <Press key={item.row.product.id} accessibilityLabel={`${item.name}, ${item.amount}`} onPress={() => open(item)} style={styles.home}>
                    <Txt style={styles.grow}>{item.name}</Txt>
                    <Txt variant="secondary" color={colors.secondary}>
                      {item.amount}
                    </Txt>
                    <Go />
                  </Press>
                ))}
              </CardList>
            </>
          )}
        </>
      )}
    </FoodPage>
  );
}

function ItemRow({ item: { row, name, amount }, onOpen }: { item: ShoppingItem; onOpen: () => void }) {
  const { shop } = useFood();
  const { product, done, reserved, need } = row;
  return (
    <View style={styles.row}>
      {/* Together with the meals before this period. Unticking leaves what they need, so the same tap may not bring all back. */}
      <Press accessibilityRole="checkbox" accessibilityLabel={`Kupione: ${name}`} accessibilityState={{ checked: done }} onPress={() => shop(product.id, { boughtQty: done ? reserved : reserved + need }, done ? `Niekupione: ${name}` : null)} style={styles.check}>
        <CheckMark isOn={done} size={28} />
      </Press>
      <Press accessibilityLabel={`Szczegóły: ${name}, ${amount}`} onPress={onOpen} containerStyle={styles.grow} style={styles.item}>
        <Txt color={done ? colors.secondary : colors.text} style={styles.grow}>
          {name}
        </Txt>
        <Txt variant="secondary" color={colors.secondary} style={styles.amount}>
          {amount}
        </Txt>
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  number: { fontVariant: ["tabular-nums"] },
  periods: { paddingBottom: 12 },
  summary: { borderRadius: 28, padding: 16 },
  top: { flexDirection: "row", alignItems: "baseline", gap: 10 },
  bar: { marginTop: 12, marginBottom: 2 },
  unplanned: { paddingTop: 10 },
  copy: { marginTop: 20 },
  home: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  row: { flexDirection: "row", alignItems: "center" },
  check: { width: 58, height: 58, alignItems: "center", justifyContent: "center" },
  item: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: 12, paddingRight: 16, paddingVertical: 8 },
  amount: { fontSize: 15, lineHeight: 20 },
});

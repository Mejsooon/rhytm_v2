import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Landmark from "lucide-react-native/icons/landmark";
import Plus from "lucide-react-native/icons/plus";
import Repeat from "lucide-react-native/icons/repeat";
import ShoppingBasket from "lucide-react-native/icons/shopping-basket";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { formatMoney, previousMonth } from "@/features/money/model";

import { Card, CardList, Row } from "~/components/card";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { Numbers } from "~/screens/habits";
import { Failed } from "~/screens/habits/provider";
import { colors, fonts } from "~/theme";

import { Amount, BudgetBar, BudgetNote, Go, IconTile, LinkRow, Quiet, TxList } from "./look";
import { accountsOf, type Budget, budgetsOf, isEmpty, monthNumbers, monthOf, monthWord, nextMonth, type Payment, paymentsOf, subtitle } from "./model";
import { MonthCard } from "./month-card";
import { useMoney } from "./provider";

const LATEST = 5;
const FIRST_PAYMENTS = 4;

export function MoneyScreen() {
  const { data, stats, month, isReady, setMonth, openAdd, retry } = useMoney();
  const router = useRouter();
  // From another module: a month to show, or a new entry
  const { month: linkedMonth, add, link } = useLocalSearchParams<{ month?: string; add?: string; link?: string }>();
  const opened = useRef<string | null>(null);
  const openLinked = useEffectEvent(() => {
    if (!link || opened.current === link) return;
    opened.current = link;
    setMonth(linkedMonth ?? monthOf(data.today));
    if (add) openAdd();
  });
  useEffect(() => openLinked(), [link]);

  const empty = isEmpty(data);
  return (
    <Place
      title="Pieniądze"
      left={<BackPill label="Moduły" accessibilityLabel="Wróć do modułów" onPress={() => router.dismissTo("/moduly")} />}
      right={<RoundButtons actions={[{ Icon: Plus, label: "Dodaj transakcję", onPress: () => openAdd() }]} />}
    >
      <View style={styles.month}>
        <Txt color={colors.secondary} accessibilityLiveRegion="polite" style={styles.grow}>
          {isReady ? subtitle(data, stats) : `${monthWord(month)} ${month.slice(0, 4)}`}
        </Txt>
        <Press accessibilityLabel={`Poprzedni miesiąc: ${monthWord(previousMonth(month))}`} disabled={empty || month <= data.firstMonth} onPress={() => setMonth(previousMonth(month))} style={styles.arrow}>
          <ChevronLeft size={20} color={colors.text} strokeWidth={2.25} />
        </Press>
        <Press accessibilityLabel={`Następny miesiąc: ${monthWord(nextMonth(month))}`} disabled={month >= monthOf(data.today)} onPress={() => setMonth(nextMonth(month))} style={styles.arrow}>
          <ChevronRight size={20} color={colors.text} strokeWidth={2.25} />
        </Press>
      </View>
      {isReady ? empty ? <Empty /> : <Month key={data.month} /> : retry ? <Failed what="tego miesiąca" onRetry={retry} /> : <Quiet>{`Wczytuję ${monthWord(month)}.`}</Quiet>}
      {isReady && <Accounts />}
    </Place>
  );
}

function Month() {
  const { data, stats, openSub, openCategory: editCategory } = useMoney();
  const router = useRouter();
  const [hasAll, setAll] = useState(false);
  const { rows, note, parts, about } = budgetsOf(data, stats);
  const payments = paymentsOf(data, stats);
  const isLong = !hasAll && !stats.past && payments.length > FIRST_PAYMENTS;
  const openCategory = (id: string) => router.push({ pathname: "/moduly/pieniadze/kategoria/[id]", params: { id } });
  const openPayment = ({ sub, isTrip }: Payment) => {
    const trip = isTrip && data.categories.find(({ system }) => system === "trip");
    if (sub) openSub(sub);
    else if (trip) openCategory(trip.id);
    else router.push("/moduly/pieniadze/subskrypcje");
  };
  return (
    <>
      <MonthCard />
      <Card style={styles.numbers}>
        <Numbers cells={monthNumbers(data, stats)} />
      </Card>
      <SectionHead title="Budżety" note={note} />
      <Card style={styles.clipped}>
        {parts.length > 0 && (
          <View accessible accessibilityRole="image" accessibilityLabel={about} style={styles.stack}>
            {parts.map(({ id, color, spent }) => (
              <View key={id} style={[styles.part, { flexGrow: spent, backgroundColor: `${color}b3` }]} />
            ))}
          </View>
        )}
        {rows.map((budget, i) => (
          <BudgetRow key={budget.id} budget={budget} isFirst={i === 0} onPress={() => openCategory(budget.id)} />
        ))}
        <View>
          <View style={styles.line} />
          <LinkRow label="Dodaj kategorię" onPress={() => editCategory(null)} />
        </View>
      </Card>
      <SectionHead title="Transakcje" link="Wszystkie" linkLabel="Wszystkie transakcje" onLink={() => router.push("/moduly/pieniadze/transakcje")} />
      {data.txs.length > 0 ? <TxList txs={data.txs.slice(0, LATEST)} data={data} isShort /> : <Quiet>W tym miesiącu nic jeszcze nie ma.</Quiet>}
      <SectionHead title={stats.past ? "Opłacone płatności" : "Najbliższe płatności"} link="Subskrypcje" onLink={() => router.push("/moduly/pieniadze/subskrypcje")} />
      {payments.length > 0 ? (
        <CardList inset={70}>
          {(isLong ? payments.slice(0, FIRST_PAYMENTS) : payments).map((payment) => (
            <Row key={payment.id} title={payment.name} detail={payment.detail} leading={<DateTile payment={payment} />} trailing={<Amount>{formatMoney(payment.amount, data.currency)}</Amount>} onPress={() => openPayment(payment)} />
          ))}
          {isLong && <LinkRow label={`Pokaż wszystkie ${payments.length}, razem ${formatMoney(payments.reduce((sum, { amount }) => sum + amount, 0), data.currency)}`} onPress={() => setAll(true)} />}
        </CardList>
      ) : (
        <Quiet>{stats.past ? "W tym miesiącu nic się nie odnowiło." : "W najbliższych 30 dniach nie ma odnowień ani płatności za wyjazdy."}</Quiet>
      )}
    </>
  );
}

function BudgetRow({ budget, isFirst, onPress }: { budget: Budget; isFirst: boolean; onPress: () => void }) {
  const { name, look, value, limit, note } = budget;
  return (
    <View>
      {!isFirst && <View style={styles.line} />}
      <Press accessibilityLabel={`${name}: ${value}${limit}, ${note}`} onPress={onPress} style={styles.budget}>
        <IconTile look={look} />
        <View style={styles.grow}>
          <View style={styles.between}>
            <Txt variant="bodyStrong" style={styles.shrink}>
              {name}
            </Txt>
            <Txt style={styles.spent}>
              {value}
              <Txt color={colors.secondary} style={styles.limit}>
                {limit}
              </Txt>
            </Txt>
          </View>
          <BudgetBar budget={budget} />
          <BudgetNote budget={budget} />
        </View>
      </Press>
    </View>
  );
}

const DateTile = ({ payment: { day, isSoon } }: { payment: Payment }) => (
  <View style={[styles.date, isSoon && styles.soon]}>
    <Txt color={isSoon ? "#8a3f16" : colors.text} style={styles.dayNumber}>
      {Number(day.slice(8))}
    </Txt>
    <Txt color={isSoon ? "#8a3f16" : colors.text} style={styles.dayMonth}>
      {monthWord(day).slice(0, 3)}
    </Txt>
  </View>
);

const START = [
  { title: "Wydatek", detail: "kwota i kategoria", Icon: ShoppingBasket, background: "#e4efe6", color: colors.link },
  { title: "Saldo konta", detail: "wpisujesz je ręcznie", Icon: Landmark, background: "#e2e8f7", color: "#2b437f" },
  { title: "Stała płatność", detail: "abonament, karnet, czynsz", Icon: Repeat, background: "#fdf6dc", color: "#7a5a06" },
] as const;

function Empty() {
  const { data, stats, openAdd, openAccount, openFixed } = useMoney();
  const router = useRouter();
  const open = [() => openAdd(), () => openAccount(data.accounts.find(({ id }) => id === data.defaultAccountId) ?? null), openFixed];
  return (
    <>
      <Card style={styles.first}>
        <View style={styles.intro}>
          <Txt variant="sheetTitle" accessibilityRole="header">
            Zapisz pierwszy wydatek
          </Txt>
          <Txt color={colors.secondary}>Potem zobaczysz tu, ile zostało do końca miesiąca.</Txt>
        </View>
        {START.map(({ title, detail, Icon, background, color }, i) => (
          <View key={title}>
            {i > 0 && <View style={styles.line} />}
            <Row
              title={title}
              detail={detail}
              leading={
                <View style={[styles.startTile, { backgroundColor: background }]}>
                  <Icon size={20} color={color} />
                </View>
              }
              trailing={<Go />}
              onPress={open[i]}
            />
          </View>
        ))}
      </Card>
      <SectionHead title="Limity na miesiąc" />
      <CardList inset={66}>
        {budgetsOf(data, stats).rows.map((budget) => (
          <Row key={budget.id} isPlain title={budget.name} leading={<IconTile look={budget.look} />} trailing={<BudgetNote budget={budget} />} onPress={() => router.push({ pathname: "/moduly/pieniadze/kategoria/[id]", params: { id: budget.id } })} />
        ))}
      </CardList>
    </>
  );
}

function Accounts() {
  const { data, actions, openAccount, openStatement } = useMoney();
  const { total, rows } = accountsOf(data);
  const archived = data.accounts.filter((account) => account.archived);
  return (
    <>
      <SectionHead title="Konta" note={total} />
      <CardList inset={66}>
        {rows.map(({ id, name, detail, letters, balance }) => (
          <Row
            key={id}
            title={name}
            detail={detail}
            leading={
              <View style={styles.letters}>
                <Txt color={colors.tabLabel} style={styles.letterText}>
                  {letters}
                </Txt>
              </View>
            }
            trailing={<Amount color={balance === null ? colors.link : undefined}>{balance ?? "Ustaw saldo"}</Amount>}
            onPress={() => openAccount(data.accounts.find((account) => account.id === id) ?? null)}
          />
        ))}
        <LinkRow label="Dodaj konto" onPress={() => openAccount(null)} />
        <LinkRow label="Importuj wyciąg z banku" onPress={openStatement} />
      </CardList>
      {archived.length > 0 && (
        <>
          <Txt variant="secondary" color={colors.secondary} style={styles.archived}>
            Zarchiwizowane
          </Txt>
          <CardList>
            {archived.map((account) => (
              <Press key={account.id} accessibilityLabel={`Przywróć konto: ${account.name}`} onPress={() => void actions.restoreAccount(account)} style={styles.restore}>
                <Txt color={colors.secondary} style={styles.grow}>
                  {account.name}
                </Txt>
                <Txt color={colors.link} style={styles.medium}>
                  Przywróć
                </Txt>
              </Press>
            ))}
          </CardList>
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  medium: { fontFamily: fonts.medium },
  month: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: -14, paddingLeft: 4, paddingBottom: 12 },
  arrow: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "#e9e9e8" },
  numbers: { overflow: "hidden", marginTop: 12 },
  clipped: { overflow: "hidden" },
  stack: { height: 12, flexDirection: "row", gap: 2, borderRadius: 6, overflow: "hidden", marginTop: 16, marginHorizontal: 16, marginBottom: 8 },
  part: { flexBasis: 0, minWidth: 3 },
  line: { position: "absolute", top: 0, left: 66, right: 16, height: StyleSheet.hairlineWidth, backgroundColor: colors.line, zIndex: 1 },
  budget: { flexDirection: "row", gap: 12, paddingTop: 12, paddingHorizontal: 16, paddingBottom: 11 },
  between: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  spent: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21, fontVariant: ["tabular-nums"] },
  limit: { fontSize: 15, lineHeight: 21 },
  date: { width: 42, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#f2f2f1" },
  soon: { backgroundColor: "#fbe9df" },
  dayNumber: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 19 },
  dayMonth: { fontSize: 12, lineHeight: 14, letterSpacing: 0 },
  first: { paddingTop: 22, paddingHorizontal: 4, paddingBottom: 8, borderRadius: 28 },
  intro: { paddingHorizontal: 16, paddingBottom: 10, gap: 4 },
  startTile: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  letters: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.quiet },
  letterText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16 },
  archived: { paddingTop: 18, paddingHorizontal: 4, paddingBottom: 8 },
  restore: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
});

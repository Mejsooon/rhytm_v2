import Plus from "lucide-react-native/icons/plus";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { MONTHS_GENITIVE } from "@/features/calendar/pl";
import { plPlural } from "@/features/sport/model";

import { Button } from "~/components/button";
import { CardList } from "~/components/card";
import { Chip, Chips } from "~/components/choices";
import { Place } from "~/components/place";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { SearchField } from "~/components/search-field";
import { useScreen } from "~/data/screens";
import { Failed } from "~/screens/habits/provider";

import { LinkRow, Quiet, TxDays } from "./look";
import { countBetween, countText, type Filter, fitsFilter, groupByDay, monthWord } from "./model";
import { useMoney } from "./provider";
import { useMoneySearch } from "./use-search";

const FILTERS: [Filter, string][] = [["all", "Wszystkie"], ["expense", "Wydatki"], ["income", "Przychody"]];
const results = (count: number) => plPlural(count, "wynik", "wyniki", "wyników");

export function TransactionsScreen() {
  const { data, version, openAdd, openStatement } = useMoney();
  const router = useRouter();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [from, setFrom] = useState(data.month);
  const query = text.trim();
  const search = useMoneySearch(query, version);
  const found = search.found?.txs.filter(({ kind }) => fitsFilter(kind, filter));

  // Months with anything in them, newest first
  const months = [...new Set(data.totals.filter(({ n }) => n > 0).map(({ month }) => month))].filter((month) => month < data.month).sort().reverse();
  const earlier = months.find((month) => month < from);
  const count = countBetween(data, from, data.month, filter);
  const where = from < data.month ? ` od ${MONTHS_GENITIVE[Number(from.slice(5)) - 1]}` : `, ${monthWord(from)}`;
  const lead = !query ? countText(count) + where : found ? `${search.found?.isCut ? "ponad " : ""}${results(found.length)} ze wszystkich miesięcy` : "wszystkie miesiące";
  return (
    <Place
      title="Transakcje"
      lead={lead}
      left={<BackPill label="Pieniądze" accessibilityLabel="Wróć: Pieniądze" onPress={() => router.dismissTo("/moduly/pieniadze")} />}
      right={<RoundButtons actions={[{ Icon: Plus, label: "Dodaj transakcję", onPress: () => openAdd() }]} />}
    >
      <SearchField label="Szukaj transakcji" placeholder="Nazwa, kategoria albo wyjazd" value={text} onChange={setText} />
      <View style={styles.filters}>
        <Chips label="Rodzaj">
          {FILTERS.map(([value, label]) => (
            <Chip key={value} role="radio" isWhite label={label} isOn={filter === value} onPress={() => setFilter(value)} />
          ))}
        </Chips>
      </View>
      {query ? (
        search.isShort ? (
          <Note>Wpisz co najmniej dwa znaki.</Note>
        ) : search.hasFailed ? (
          <View style={styles.note}>
            <Failed what="wyników" onRetry={search.retry} />
          </View>
        ) : !found ? (
          <Note>Szukam.</Note>
        ) : found.length === 0 ? (
          <Note>{`Nie ma transakcji „${query}”.`}</Note>
        ) : (
          <>
            <TxDays groups={groupByDay(found, data)} data={data} />
            {search.found?.isCut && <Note>To najnowsze z nich. Dopisz więcej, żeby zawęzić.</Note>}
          </>
        )
      ) : (
        <>
          {count === 0 && <Note>Nic tu jeszcze nie ma.</Note>}
          <TxDays groups={groupByDay(data.txs.filter(({ kind }) => fitsFilter(kind, filter)), data)} data={data} />
          {months.filter((month) => month >= from).map((month) => <EarlierMonth key={month} month={month} filter={filter} />)}
          {earlier && (
            <View style={styles.more}>
              <Button kind="quiet" label={`Pokaż ${monthWord(earlier)}`} onPress={() => setFrom(earlier)} />
            </View>
          )}
        </>
      )}
      <View style={styles.more}>
        <CardList>
          <LinkRow label="Importuj wyciąg z banku" onPress={openStatement} />
        </CardList>
      </View>
    </Place>
  );
}

function EarlierMonth({ month, filter }: { month: string; filter: Filter }) {
  const { data, version } = useMoney();
  const { data: txs, hasFailed, refresh } = useScreen("moneyMonth", month);
  // It loads again together with the month on the main screen
  const seen = useRef(version);
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    void refresh();
  }, [version, refresh]);
  if (txs) return <TxDays groups={groupByDay(txs.filter(({ kind }) => fitsFilter(kind, filter)), data)} data={data} />;
  if (!hasFailed) return <Note>{`Wczytuję ${monthWord(month)}.`}</Note>;
  return (
    <View style={styles.note}>
      <Failed what="tego miesiąca" onRetry={() => void refresh()} />
    </View>
  );
}

const Note = ({ children }: { children: string }) => (
  <View style={styles.note}>
    <Quiet>{children}</Quiet>
  </View>
);

const styles = StyleSheet.create({
  filters: { paddingTop: 10 },
  note: { paddingTop: 22 },
  more: { paddingTop: 16 },
});

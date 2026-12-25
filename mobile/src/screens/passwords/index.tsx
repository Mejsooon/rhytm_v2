import Lock from "lucide-react-native/icons/lock";
import Plus from "lucide-react-native/icons/plus";
import ShieldAlert from "lucide-react-native/icons/shield-alert";
import ShieldCheck from "lucide-react-native/icons/shield-check";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { filterEntries } from "@/features/passwords/model";
import { LIMIT_INFO } from "@/features/plan/limits";

import { Button } from "~/components/button";
import { Card, Row } from "~/components/card";
import { Chip, ChipLine } from "~/components/choices";
import { Place } from "~/components/place";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { SearchField } from "~/components/search-field";
import { Txt } from "~/components/text";
import { Go } from "~/screens/learn/look";
import { Group, IconTile, SettingRow } from "~/screens/settings/rows";
import { colors } from "~/theme";
import { timeLeft, touchVault, useVault } from "~/vault/vault";

import { EntryList } from "./entry-row";
import { BigCard, Note } from "./look";
import { clockLeft, idleText, passwordsText, summaryOf } from "./model";
import { usePasswords } from "./provider";

export function PasswordsScreen() {
  const router = useRouter();
  const { data, checks, isFree, isOffline, lock, openNew } = usePasswords();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<string | null>(null);
  const { entries, categories, today } = data;
  const used = categories.filter(({ id }) => entries.some(({ categoryId }) => categoryId === id));
  const isSearching = query.trim() !== "";
  // A search looks everywhere
  const shown = filterEntries(entries, checks, today, { tab: isSearching ? null : tab, issue: null, q: query });
  const summary = summaryOf(data, checks);
  const openEntry = (id: string) => router.push({ pathname: "/moduly/hasla/[id]", params: { id } });
  return (
    <Place
      title="Hasła"
      left={<BackPill label="Moduły" accessibilityLabel="Wróć do modułów" onPress={() => router.dismissTo("/moduly")} />}
      right={<RoundButtons actions={[{ Icon: Lock, label: "Zablokuj sejf", onPress: lock }, { Icon: Plus, label: "Dodaj hasło", disabled: isOffline, onPress: () => openNew(tab) }]} />}
    >
      {entries.length === 0 ? (
        <BigCard title="Sejf jest pusty" text="Dodaj pierwsze hasło. Potem skopiujesz je stąd jednym dotknięciem.">
          <View style={styles.first}>
            <Button label="Dodaj hasło" disabled={isOffline} onPress={() => openNew(null)} />
          </View>
        </BigCard>
      ) : (
        <>
          <SearchField
            label="Szukaj serwisu albo loginu"
            placeholder="Szukaj serwisu albo loginu"
            value={query}
            onChange={(text) => {
              touchVault();
              setQuery(text);
            }}
            style={styles.gap}
          />
          {!isSearching && used.length > 1 && (
            <View style={styles.gap}>
              <ChipLine label="Kategoria">
                {[{ id: null, name: "Wszystkie" }, ...used].map(({ id, name }) => (
                  <Chip key={name} isWhite role="radio" label={name} isOn={id === (used.some((category) => category.id === tab) ? tab : null)} onPress={() => setTab(id)} />
                ))}
              </ChipLine>
            </View>
          )}
          {!isSearching && (
            <Card style={styles.gap}>
              <Row
                title={summary?.title ?? "Sprawdzam hasła"}
                detail={summary?.detail ?? "na tym telefonie, nic nie wysyłam"}
                isPlain
                leading={<IconTile Icon={summary?.isGood === false ? ShieldAlert : ShieldCheck} tint={summary?.isGood === false ? "gold" : "green"} />}
                trailing={summary && <Go />}
                style={styles.summary}
                onPress={summary ? () => router.push("/moduly/hasla/do-poprawy") : undefined}
              />
            </Card>
          )}
          {shown.length > 0 ? <EntryList entries={shown} onOpen={({ id }) => openEntry(id)} /> : <Txt style={styles.nothing}>Nic nie pasuje.</Txt>}
          <View style={styles.foot}>{isSearching ? <Note>Haseł i notatek nie przeszukujemy.</Note> : <LockNote count={isFree ? `${entries.length} z ${LIMIT_INFO.passwords.limit} w planie Free.` : `${passwordsText(entries.length)}.`} />}</View>
        </>
      )}
      {!isSearching && (
        <Group>
          <SettingRow title="Kategorie" value={String(categories.length)} onPress={() => router.push("/moduly/hasla/kategorie")} />
          <SettingRow title="Ustawienia sejfu" onPress={() => router.push("/moduly/ustawienia/sejf")} />
        </Group>
      )}
    </Place>
  );
}

function LockNote({ count }: { count: string }) {
  const { settings } = useVault();
  const [left, setLeft] = useState(timeLeft);
  useEffect(() => {
    const timer = setInterval(() => setLeft(timeLeft()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <Txt variant="secondary" color={colors.secondary} style={styles.note}>
      {`${count} Sejf zablokuje się po ${idleText(settings.lockMin)} bez ruchu, zostało ${clockLeft(left)}.`}
    </Txt>
  );
}

const styles = StyleSheet.create({
  first: { paddingTop: 16 },
  gap: { marginBottom: 14 },
  summary: { minHeight: 68 },
  nothing: { paddingTop: 8, paddingHorizontal: 4, paddingBottom: 12 },
  foot: { paddingTop: 8 },
  note: { paddingHorizontal: 16, paddingBottom: 24, lineHeight: 20, fontVariant: ["tabular-nums"] },
});

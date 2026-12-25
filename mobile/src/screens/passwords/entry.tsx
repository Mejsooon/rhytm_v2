import Eye from "lucide-react-native/icons/eye";
import EyeOff from "lucide-react-native/icons/eye-off";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";

import { accessTime, entryEvents } from "@/features/passwords/access-log";
import { type Entry, safeHref } from "@/features/passwords/model";

import { Button } from "~/components/button";
import { ModulePage } from "~/components/module-page";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { ButtonRow, Group, SettingRow, TextAction } from "~/screens/settings/rows";
import { colors } from "~/theme";
import { useVault } from "~/vault/vault";
import { useNow } from "~/utils/use-now";

import { BigCard, Dots, Plain, RoundIcon, Strength } from "./look";
import { charactersText, longDate, nameOf, STRENGTH, STRENGTH_COLORS, warningOf } from "./model";
import { usePasswords } from "./provider";

const EVENTS = { copied: "Skopiowano hasło", revealed: "Odszyfrowano", changed: "Zmieniono hasło" } as const;

export function EntryScreen() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const { data } = usePasswords();
  const entry = data.entries.find((one) => one.id === id);
  const back = from === "improve" ? ({ label: "Do poprawy", path: "/moduly/hasla/do-poprawy" } as const) : ({ label: "Hasła", path: "/moduly/hasla" } as const);
  if (!entry)
    return (
      <ModulePage title="Hasło" back={back}>
        <Txt color={colors.secondary}>Tego hasła już tu nie ma.</Txt>
      </ModulePage>
    );
  // A changed entry hides again what was shown
  return <EntryPage key={entry.version} entry={entry} back={back} />;
}

function EntryPage({ entry, back }: { entry: Entry; back: React.ComponentProps<typeof ModulePage>["back"] }) {
  const router = useRouter();
  const toast = useToast();
  const now = useNow();
  const { log } = useVault();
  const { data, checks, isOffline, copy, copyPassword, readPassword, readNote, openEdit, openFresh, openRemove } = usePasswords();
  const [password, setPassword] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const name = nameOf(entry);
  const warning = warningOf(entry, data, checks);
  const check = checks[entry.id];
  const href = safeHref(entry.url);
  const events = entryEvents(log, entry.id);
  const hasPassword = entry.password !== null && entry.password !== "broken";
  const visit = () => href && void Linking.openURL(href).catch(() => toast("Nie udało się otworzyć strony."));
  return (
    <ModulePage title={name} lead={entry.url || undefined} back={back} onEdit={isOffline ? undefined : () => openEdit(entry)}>
      {warning && (
        <BigCard title={warning.title} text={warning.text}>
          {!isOffline && (
            <View style={styles.action}>
              <Button kind={warning.isUrgent ? "primary" : "quiet"} label={warning.action} onPress={() => openFresh(entry)} />
            </View>
          )}
        </BigCard>
      )}
      {hasPassword && (
        <BigCard>
          <View style={styles.password}>
            <View style={styles.grow}>
              <Txt variant="secondary" color={colors.secondary} style={styles.label}>
                Hasło
              </Txt>
              {password === null ? <Dots /> : <Plain password={password} />}
            </View>
            <RoundIcon Icon={password === null ? Eye : EyeOff} label={password === null ? "Pokaż hasło" : "Ukryj hasło"} onPress={() => (password === null ? void readPassword(entry).then(setPassword) : setPassword(null))} />
          </View>
          <View style={styles.strength}>{password !== null ? <Strength password={password} /> : <CheckedStrength score={check?.score ?? 0} text={check ? `${STRENGTH[check.score]}, ${charactersText(check.length)}` : "sprawdzam"} />}</View>
          <Button label="Kopiuj hasło" onPress={() => void copyPassword(entry)} />
        </BigCard>
      )}
      <Group>
        {[
          <SettingRow key="login" title="Login" detail={entry.login || "brak"} trailing={entry.login ? <TextAction label="Kopiuj" about="Login" onPress={() => void copy(entry.login, "login")} /> : null} />,
          ...(entry.url ? [<SettingRow key="url" title="Strona" detail={entry.url} trailing={href ? <TextAction label="Otwórz" about="Strona" onPress={visit} /> : null} />] : []),
        ]}
      </Group>
      {entry.note !== null && (
        <Group title="Notatka">
          <SettingRow title={note ?? "•".repeat(12)} trailing={<TextAction label={note === null ? "Pokaż" : "Ukryj"} about="notatkę" onPress={() => (note === null ? void readNote(entry).then(setNote) : setNote(null))} />} />
        </Group>
      )}
      <Group>
        <SettingRow title="Kategoria" value={data.categories.find(({ id }) => id === entry.categoryId)?.name ?? ""} />
        <SettingRow title="Zmienione" value={entry.changed ? longDate(entry.changed) : "brak daty"} />
        <SettingRow title="Logowanie dwuetapowe" value={entry.tfa ? "włączone" : "wyłączone"} />
      </Group>
      {(events.length > 0 || (hasPassword && entry.changed)) && (
        <Group title="Historia" note="Historia zostaje na tym telefonie.">
          {[
            ...events.map(({ kind, at }) => <SettingRow key={`${kind}-${at}`} title={EVENTS[kind]} value={accessTime(at, now.getTime(), data.timezone)} />),
            // Changed on another device, or before this phone knew it
            ...(hasPassword && entry.changed && !events.some(({ kind }) => kind === "changed") ? [<SettingRow key="changed" title={EVENTS.changed} value={longDate(entry.changed)} />] : []),
          ]}
        </Group>
      )}
      {!isOffline && (
        <Group>
          <ButtonRow isDanger label="Usuń" onPress={() => openRemove(entry, () => (router.canGoBack() ? router.back() : router.dismissTo("/moduly/hasla")))} />
        </Group>
      )}
    </ModulePage>
  );
}

const CheckedStrength = ({ score, text }: { score: 0 | 1 | 2 | 3 | 4; text: string }) => (
  <View>
    <View style={styles.bars}>
      {[1, 2, 3, 4].map((bar) => (
        <View key={bar} style={[styles.bar, { backgroundColor: STRENGTH_COLORS[bar <= score ? score : 0] }]} />
      ))}
    </View>
    <Txt variant="secondary" color={colors.secondary} style={styles.barsText}>
      {text}
    </Txt>
  </View>
);

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  action: { paddingTop: 16 },
  password: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  label: { paddingBottom: 4 },
  strength: { paddingTop: 12, paddingBottom: 16, marginHorizontal: -4 },
  bars: { flexDirection: "row", gap: 4, paddingHorizontal: 4 },
  bar: { flex: 1, height: 5, borderRadius: 3 },
  barsText: { paddingTop: 6, paddingHorizontal: 4 },
});

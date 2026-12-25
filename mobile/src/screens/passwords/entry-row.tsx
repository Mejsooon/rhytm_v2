import Copy from "lucide-react-native/icons/copy";
import { StyleSheet, View } from "react-native";

import { type Entry, problemOf } from "@/features/passwords/model";

import { CardList } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors } from "~/theme";

import { EntryTile } from "./look";
import { BADGES, isSerious, nameOf } from "./model";
import { usePasswords } from "./provider";

function EntryRow({ entry, noBadge, onOpen }: { entry: Entry; noBadge?: boolean; onOpen: () => void }) {
  const { data, checks, copyPassword } = usePasswords();
  const problem = noBadge ? null : problemOf(entry, checks, data.today);
  const name = nameOf(entry);
  const canCopy = entry.password !== null && entry.password !== "broken";
  return (
    <View style={styles.row}>
      <Press accessibilityLabel={[name, entry.login, problem && BADGES[problem]].filter(Boolean).join(", ")} onPress={onOpen} containerStyle={styles.grow} style={[styles.open, !canCopy && styles.alone]}>
        <EntryTile entry={entry} categories={data.categories} />
        <View style={styles.grow}>
          <Txt numberOfLines={1}>{name}</Txt>
          <Txt variant="secondary" color={colors.secondary} numberOfLines={1}>
            {entry.login}
          </Txt>
        </View>
        {problem && (
          <Txt variant="secondary" color={isSerious(problem) ? colors.danger : "#9a5b00"}>
            {BADGES[problem]}
          </Txt>
        )}
      </Press>
      {canCopy && (
        <Press accessibilityLabel={`Kopiuj hasło: ${name}`} onPress={() => void copyPassword(entry)} containerStyle={styles.side} style={styles.copy}>
          <Copy size={20} color={colors.secondary} />
        </Press>
      )}
    </View>
  );
}

export const EntryList = ({ entries, noBadge, onOpen }: { entries: Entry[]; noBadge?: boolean; onOpen: (entry: Entry) => void }) => (
  <CardList inset={66}>
    {entries.map((entry) => (
      <EntryRow key={entry.id} entry={entry} noBadge={noBadge} onOpen={() => onOpen(entry)} />
    ))}
  </CardList>
);

const styles = StyleSheet.create({
  row: { flexDirection: "row" },
  grow: { flex: 1, minWidth: 0 },
  open: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9, paddingLeft: 16, paddingRight: 8 },
  alone: { paddingRight: 16 },
  side: { width: 52 },
  copy: { flex: 1, minHeight: 64, alignItems: "center", justifyContent: "center" },
});

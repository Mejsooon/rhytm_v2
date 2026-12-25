import ChevronLeft from "lucide-react-native/icons/chevron-left";
import Clock from "lucide-react-native/icons/clock";
import SquarePen from "lucide-react-native/icons/square-pen";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { type ChatClock, groupConversations } from "@/features/assistant/conversation-groups";
import type { ConversationSummary } from "@/features/assistant/load-conversations";
import { returnText } from "@/features/assistant/returns/return-dates";

import { CardList } from "~/components/card";
import { Glass } from "~/components/glass";
import { Press } from "~/components/press";
import { RoundButtons } from "~/components/round-buttons";
import { SearchField } from "~/components/search-field";
import { Txt } from "~/components/text";
import { bottomEdge, colors, fonts, GUTTER, topEdge } from "~/theme";

import { PLAIN_LOOK, SOURCE_LOOKS, Tile } from "./look";

export const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export function Conversations({ entries, clock, onOpen, onNew, onBack }: { entries: ConversationSummary[]; clock: ChatClock; onOpen: (id: string) => void; onNew: () => void; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const groups = groupConversations(entries, clock, query);
  return (
    <View style={styles.screen}>
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, { paddingTop: topEdge(insets.top) + 58, paddingBottom: bottomEdge(insets.bottom) + 40 }]}>
        <Txt variant="title" accessibilityRole="header" style={styles.title}>
          Rozmowy
        </Txt>
        <SearchField label="Szukaj w rozmowach" placeholder="Szukaj" value={query} onChange={setQuery} style={styles.search} />
        {groups.map(({ title, items }) => (
          <View key={title}>
            <Txt variant="heading" accessibilityRole="header" style={styles.group}>
              {title}
            </Txt>
            <CardList inset={66}>
              {items.map(({ entry, when }) => (
                <Entry key={entry.id} entry={entry} when={when} onPress={() => onOpen(entry.id)} />
              ))}
            </CardList>
          </View>
        ))}
        {groups.length === 0 && (
          <Txt color={colors.secondary} style={styles.empty}>
            {entries.length > 0 ? "Nic nie pasuje" : "Nie ma jeszcze rozmów"}
          </Txt>
        )}
      </ScrollView>
      <View style={[styles.header, { top: topEdge(insets.top) }]} pointerEvents="box-none">
        <RoundButtons actions={[{ Icon: ChevronLeft, label: "Wróć do rozmowy", onPress: onBack }]} />
        <Press onPress={onNew} accessibilityLabel="Nowa rozmowa">
          <Glass radius={22} style={styles.new}>
            <SquarePen size={18} color={colors.text} />
            <Txt variant="bodyStrong">Nowa</Txt>
          </Glass>
        </Press>
      </View>
    </View>
  );
}

function Entry({ entry: { title, preview, sources, isNew, returnsOn }, when, onPress }: { entry: ConversationSummary; when: string; onPress: () => void }) {
  const back = returnsOn && lower(returnText(returnsOn));
  return (
    <Press onPress={onPress} accessibilityLabel={[title, when, isNew && "nowa odpowiedź", back].filter(Boolean).join(", ")} style={styles.entry}>
      <Tile look={sources[0] ? SOURCE_LOOKS[sources[0]] : PLAIN_LOOK} />
      <View style={styles.grow}>
        <View style={[styles.line, styles.baseline]}>
          <Txt variant="bodyStrong" numberOfLines={1} style={styles.grow}>
            {title}
          </Txt>
          <Txt variant="secondary" color={colors.secondary}>
            {when}
          </Txt>
        </View>
        <View style={styles.line}>
          <Txt variant="secondary" color={colors.secondary} numberOfLines={1} style={styles.grow}>
            {preview}
          </Txt>
          {isNew && <View style={styles.dot} />}
        </View>
        {back && (
          <View style={styles.back}>
            <Clock size={14} color={colors.link} />
            <Txt variant="secondary" color={colors.link} style={styles.backText}>
              {back}
            </Txt>
          </View>
        )}
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, backgroundColor: colors.background },
  content: { paddingHorizontal: GUTTER },
  title: { paddingHorizontal: 4, paddingBottom: 12 },
  search: { borderRadius: 22 },
  group: { fontSize: 17, lineHeight: 22, paddingTop: 22, paddingHorizontal: 4, paddingBottom: 10 },
  empty: { textAlign: "center", paddingVertical: 60, paddingHorizontal: 20 },
  header: { position: "absolute", left: GUTTER, right: GUTTER, flexDirection: "row", justifyContent: "space-between" },
  new: { height: 44, flexDirection: "row", alignItems: "center", gap: 7, paddingLeft: 14, paddingRight: 18 },
  entry: { flexDirection: "row", gap: 12, paddingVertical: 13, paddingHorizontal: 16 },
  grow: { flex: 1, minWidth: 0 },
  line: { flexDirection: "row", alignItems: "center", gap: 10 },
  baseline: { alignItems: "baseline" },
  dot: { width: 9, height: 9, borderRadius: 4.5, backgroundColor: "#d0541f" },
  back: { flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 3 },
  backText: { fontFamily: fonts.medium },
});

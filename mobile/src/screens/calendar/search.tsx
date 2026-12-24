import SearchIcon from "lucide-react-native/icons/search";
import X from "lucide-react-native/icons/x";
import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MONTHS_GENITIVE } from "@/features/calendar/pl";
import { dm } from "@/features/travel/model";

import { Chip } from "~/components/choices";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import type { Clock } from "~/screens/today/words";
import { bottomEdge, colors, fonts, GUTTER, shadow, topEdge } from "~/theme";

import { GroupHead } from "./list";
import { dayTitle } from "./look";
import { type Calendar, search } from "./model";
import { DayRows, EmptyDay, type OnOpen } from "./rows";

const HINTS = ["siłownia", "kolokwium", "Netflix", "rhytm"];
const HINTS_WITHOUT_HEALTH = ["zakupy", ...HINTS.slice(1)];

type Props = OnOpen & { calendar: Calendar; clock: Clock; hasHealth: boolean; onAdd: (title: string) => void; onClose: () => void };

export function Search({ calendar, clock, hasHealth, onAdd, onClose, ...open }: Props) {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const days = useMemo(() => search(calendar, query), [calendar, query]);
  const wanted = query.trim();
  const { from, to } = calendar.range;
  return (
    <View style={[styles.screen, { paddingTop: topEdge(insets.top) }]} accessibilityViewIsModal>
      <View style={styles.bar}>
        <View style={styles.field}>
          <SearchIcon size={19} color={colors.secondary} />
          <TextInput
            autoFocus
            value={query}
            onChangeText={setQuery}
            accessibilityLabel="Szukaj w kalendarzu"
            placeholder={hasHealth ? "Blok, trening, odnowienie" : "Blok, termin, odnowienie"}
            placeholderTextColor="#75757c"
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            maxLength={100}
            style={styles.input}
          />
          {query !== "" && (
            <Press accessibilityLabel="Wyczyść" onPress={() => setQuery("")} style={styles.clear}>
              <X size={18} color="#6b6b73" />
            </Press>
          )}
        </View>
        <Press onPress={onClose} style={styles.cancel}>
          <Txt color={colors.link} style={styles.cancelText}>
            Anuluj
          </Txt>
        </Press>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: bottomEdge(insets.bottom) + 320 }}>
        {!wanted && (
          <>
            <GroupHead title="Spróbuj" />
            <View style={styles.hints}>
              {(hasHealth ? HINTS : HINTS_WITHOUT_HEALTH).map((hint) => (
                <Chip key={hint} label={hint} onPress={() => setQuery(hint)} />
              ))}
            </View>
          </>
        )}
        {days.map((day) => (
          <View key={day.date}>
            <GroupHead title={dayTitle(day.date, calendar.today)} count={dm(day.date)} />
            <DayRows day={day} clock={clock} {...open} />
          </View>
        ))}
        {wanted !== "" && days.length === 0 && (
          <View style={styles.none}>
            <EmptyDay text="Nic takiego nie ma" detail={`Szukamy od ${fullDate(from)} do ${fullDate(to)}.`} action={`Dodaj blok „${wanted}”`} onAction={() => onAdd(wanted)} />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const fullDate = (day: string) => `${Number(day.slice(8))} ${MONTHS_GENITIVE[Number(day.slice(5, 7)) - 1]}`;

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, backgroundColor: colors.background, zIndex: 2 },
  bar: { flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: GUTTER, paddingRight: 4 },
  field: { flex: 1, height: 48, borderRadius: 24, paddingLeft: 16, paddingRight: 4, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.card, boxShadow: shadow.card },
  input: { flex: 1, minWidth: 0, height: 48, padding: 0, fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
  clear: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  cancel: { minHeight: 44, paddingHorizontal: 12, justifyContent: "center" },
  cancelText: { fontFamily: fonts.medium },
  hints: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  none: { marginTop: 18 },
});

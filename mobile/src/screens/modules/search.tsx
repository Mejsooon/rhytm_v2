import ChevronRight from "lucide-react-native/icons/chevron-right";
import Plus from "lucide-react-native/icons/plus";
import SearchIcon from "lucide-react-native/icons/search";
import X from "lucide-react-native/icons/x";
import { useEffect, useState } from "react";
import { BackHandler, Keyboard, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { PhoneModules, PhoneSearchGroup } from "@/features/phone/contract";

import { run } from "~/auth/session";
import { storage } from "~/auth/storage";
import { Button } from "~/components/button";
import { CardList, Row } from "~/components/card";
import { Press } from "~/components/press";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { bottomEdge, colors, fonts, GUTTER, shadow, topEdge } from "~/theme";

import { type Found, missingFrom, type QuickAction, quickActions, stillOpen, withRecent } from "./model";

// Removed with the other copies of the account when it signs out
const RECENT = "screen-recent-search";
const WAIT_MS = 300;
const LEAST_CHARS = 2;

type Answer = { query: string; groups: PhoneSearchGroup[] | null };
type Props = { account: Pick<PhoneModules, "modules" | "hasHealth">; onAction: (action: QuickAction) => void; onOpen: (item: Found) => void; onClose: () => void };

export function SearchEverywhere({ account, onAction, onOpen, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [scope, setScope] = useState<string | null>(null);
  const [recent, setRecent] = useState<Found[]>([]);
  const query = text.trim();
  const isAsked = query.length >= LEAST_CHARS;

  useEffect(() => {
    storage
      .getItem(RECENT)
      .then((saved) => saved && setRecent(JSON.parse(saved) as Found[]))
      .catch(() => {});
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [onClose]);

  useEffect(() => {
    if (!isAsked) return;
    let isOld = false;
    const timer = setTimeout(async () => {
      const result = await run("search", query);
      // An answer to letters typed before the last ones
      if (!isOld) setAnswer({ query, groups: result.ok && "result" in result && result.result.ok ? result.result.groups : null });
    }, WAIT_MS);
    return () => {
      isOld = true;
      clearTimeout(timer);
    };
  }, [query, isAsked, attempt]);

  // The last results stay while the next ones are on their way
  const groups = (isAsked && answer?.groups) || [];
  const isCurrent = answer?.query === query;
  const hasFailed = isAsked && isCurrent && answer.groups === null;
  const chosen = groups.some(({ title }) => title === scope) ? scope : null;
  const shown = chosen ? groups.filter(({ title }) => title === chosen) : groups;
  const actions = quickActions(query, account);
  const opened = stillOpen(recent, account);
  const isNothing = isAsked && isCurrent && !hasFailed && groups.length === 0 && actions.length === 0;

  // A message shows at the bottom, where the keyboard is
  function act(action: QuickAction) {
    Keyboard.dismiss();
    onAction(action);
  }
  function open(item: Found) {
    Keyboard.dismiss();
    const next = withRecent(recent, item);
    setRecent(next);
    void storage.setItem(RECENT, JSON.stringify(next)).catch(() => {});
    onOpen(item);
  }

  return (
    <View style={[styles.screen, { paddingTop: topEdge(insets.top) }]} accessibilityViewIsModal>
      <View style={styles.bar}>
        <View style={styles.field}>
          <SearchIcon size={19} color={colors.secondary} />
          <TextInput autoFocus value={text} onChangeText={setText} accessibilityLabel="Szukaj wszędzie" placeholder="Blok, wydatek, książka" placeholderTextColor="#75757c" autoCorrect={false} autoCapitalize="none" returnKeyType="search" maxLength={80} style={styles.input} />
          {text !== "" && (
            <Press accessibilityLabel="Wyczyść" onPress={() => setText("")} style={styles.clear}>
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
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: bottomEdge(insets.bottom) + 320 }}>
        {groups.length > 1 && (
          <Strip label="Zakres szukania" isFirst>
            {[{ title: null, items: groups.flatMap(({ items }) => items) }, ...groups].map(({ title, items }) => {
              const isOn = title === chosen;
              return (
                <Press key={title ?? "all"} accessibilityRole="radio" accessibilityState={{ checked: isOn }} onPress={() => setScope(title)} style={[styles.chip, isOn && styles.chipOn]}>
                  <Txt color={isOn ? "#ffffff" : colors.text} style={styles.chipText}>
                    {title ?? "Wszystko"}
                  </Txt>
                  <Txt color={isOn ? "#c5c5c9" : colors.secondary} style={styles.chipText}>
                    {items.length}
                  </Txt>
                </Press>
              );
            })}
          </Strip>
        )}
        {actions.length > 0 && (
          <>
            <SectionHead title="Szybkie akcje" />
            <Strip>
              {actions.map((action) => (
                <Press key={action.label} onPress={() => act(action)} style={styles.chip}>
                  <Plus size={16} color={colors.text} strokeWidth={2.25} />
                  <Txt style={styles.chipText}>{action.label}</Txt>
                </Press>
              ))}
            </Strip>
          </>
        )}
        {!query && opened.length > 0 && <Results title="Ostatnio otwierane" items={opened} onOpen={open} />}
        {shown.map(({ title, items }) => (
          <Results key={title} title={title} count={items.length} items={items} onOpen={open} />
        ))}
        {hasFailed && (
          <View style={styles.message}>
            <Txt color={colors.secondary}>Nie udało się wyszukać. Sprawdź internet i spróbuj ponownie.</Txt>
            <Button kind="quiet" label="Spróbuj ponownie" onPress={() => setAttempt(attempt + 1)} />
          </View>
        )}
        {isAsked && !isCurrent && groups.length === 0 && (
          <Txt color={colors.secondary} style={styles.message}>
            Szukam…
          </Txt>
        )}
        {isNothing && (
          <Txt variant="bodyStrong" style={styles.message}>
            {`Nic nie pasuje do „${query}”`}
          </Txt>
        )}
        {(!query || isNothing) && (
          <Txt variant="secondary" color={colors.secondary} style={styles.hint}>
            {`${missingFrom(account.modules).length > 0 ? "Szukamy w modułach, które masz na koncie. " : ""}Hasła nigdy nie są przeszukiwane.`}
          </Txt>
        )}
      </ScrollView>
    </View>
  );
}

function Strip({ label, isFirst, children }: { label?: string; isFirst?: boolean; children: React.ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityRole={label ? "radiogroup" : undefined} accessibilityLabel={label} style={[styles.strip, isFirst && styles.stripFirst]} contentContainerStyle={styles.stripBody}>
      {children}
    </ScrollView>
  );
}

function Results({ title, count, items, onOpen }: { title: string; count?: number; items: Found[]; onOpen: (item: Found) => void }) {
  return (
    <>
      <SectionHead title={title} count={count === undefined ? undefined : String(count)} />
      <CardList>
        {items.map((item, i) => (
          <Row key={`${item.href}:${i}`} title={item.title} detail={item.meta.replaceAll(" · ", ", ")} trailing={<ChevronRight size={18} color={colors.chevron} />} onPress={() => onOpen(item)} />
        ))}
      </CardList>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, backgroundColor: colors.background, zIndex: 2 },
  bar: { flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: GUTTER, paddingRight: 4 },
  field: { flex: 1, height: 48, borderRadius: 24, paddingLeft: 16, paddingRight: 4, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.card, boxShadow: shadow.card },
  input: { flex: 1, minWidth: 0, height: 48, padding: 0, fontFamily: fonts.regular, fontSize: 17, color: colors.text, outlineWidth: 0 },
  clear: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  cancel: { minHeight: 44, paddingHorizontal: 12, justifyContent: "center" },
  cancelText: { fontFamily: fonts.medium },
  strip: { marginHorizontal: -GUTTER, flexGrow: 0 },
  stripFirst: { marginTop: 14 },
  stripBody: { paddingHorizontal: GUTTER, gap: 8 },
  chip: { minHeight: 44, borderRadius: 22, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(24,24,27,0.08)" },
  chipOn: { backgroundColor: colors.text },
  chipText: { fontFamily: fonts.medium, fontSize: 15 },
  message: { paddingTop: 24, paddingHorizontal: 4, gap: 14 },
  hint: { paddingTop: 14, paddingHorizontal: 4 },
});

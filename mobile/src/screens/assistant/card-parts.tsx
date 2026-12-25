// What the cards under an answer have in common
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { StyleSheet, View } from "react-native";

import type { ChangeView } from "@/features/assistant/changes/change-store";
import type { ChatClock } from "@/features/assistant/conversation-groups";

import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import type { Chat } from "./chat";
import { Tile } from "./look";
import type { Click } from "./use-change";

// `above`: the text over the card, which may have said the reason already. `isOld`: a newer plan of this kind is further
// down, so this one has to be opened again before it can be saved.
export type CardProps = { change: ChangeView; above: string; chat: Chat; clock: ChatClock; isOld?: boolean; onLink: (href: string) => void };

type Look = "gray" | "black" | "red";
const LOOKS: Record<Look, { background: string; color: string }> = {
  gray: { background: colors.quiet, color: colors.text },
  black: { background: colors.text, color: "#ffffff" },
  red: { background: "#fbe9e7", color: "#a3271b" },
};
// More of them do not fit side by side
const MOST_IN_ROW = 2;
const LONG_LABEL = 16;

export type CardButton = { label: string; look?: Look; disabled?: boolean; onPress: () => void };
// `isFitted`: two side by side, each as wide as its label needs
export function CardButtons({ buttons, disabled, isFitted }: { buttons: CardButton[]; disabled?: boolean; isFitted?: boolean }) {
  const isColumn = !isFitted && (buttons.length > MOST_IN_ROW || (buttons.length > 1 && buttons.some(({ label }) => label.length > LONG_LABEL)));
  return (
    <View style={[styles.buttons, isColumn && styles.column]}>
      {buttons.map(({ label, look = "gray", disabled: isOff, onPress }) => (
        <Press key={label} onPress={onPress} disabled={disabled || isOff} containerStyle={isFitted ? styles.fitted : !isColumn && styles.grow} style={[styles.button, { backgroundColor: LOOKS[look].background }]}>
          <Txt variant="bodyStrong" color={LOOKS[look].color} style={styles.center}>
            {label}
          </Txt>
        </Press>
      ))}
    </View>
  );
}

export const CardHead = ({ look, title, status }: { look: Parameters<typeof Tile>[0]["look"]; title: string; status?: string }) => (
  <View style={styles.head}>
    <Tile look={look} />
    <View style={styles.grow}>
      <Txt variant="bodyStrong" accessibilityRole="header">
        {title}
      </Txt>
      {status && (
        <Txt variant="secondary" color={colors.secondary} accessibilityLiveRegion="polite">
          {status}
        </Txt>
      )}
    </View>
  </View>
);

export const Note = ({ children, isError }: { children: string; isError?: boolean }) => (
  <Txt variant="secondary" color={isError ? colors.danger : colors.secondary} accessibilityRole={isError ? "alert" : undefined} style={styles.note}>
    {children}
  </Txt>
);

export const CardLink = ({ href, label, onLink }: { href: string; label: string; onLink: (href: string) => void }) => (
  <Press onPress={() => onLink(href)} style={styles.link}>
    <Txt color={colors.link} style={styles.linkText}>
      {label}
    </Txt>
    <ChevronRight size={18} color={colors.link} />
  </Press>
);

export const CONFLICT_BUTTONS = (click: (kind: Click) => unknown, leave: () => void): CardButton[] => [
  { label: "Cofnij mimo to", onPress: () => void click("force") },
  { label: "Zostaw", onPress: leave },
];

const PHONE_STATUS: Record<string, string> = { "czekam na wybór": "czeka na Ciebie", "czekam na Ciebie": "czeka na Ciebie", "nic jeszcze nie zmieniłem": "czeka na Ciebie", "nic nie zmieniłem": "bez zmian" };
export const phoneStatus = (status: string) => PHONE_STATUS[status] ?? status;

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  center: { textAlign: "center" },
  head: { flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 10 },
  note: { paddingTop: 8, paddingHorizontal: 16, paddingBottom: 4 },
  buttons: { flexDirection: "row", gap: 8, paddingTop: 8, paddingHorizontal: 12, paddingBottom: 12 },
  column: { flexDirection: "column" },
  button: { minHeight: 50, borderRadius: 25, paddingHorizontal: 12, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
  link: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  linkText: { flex: 1, fontFamily: fonts.medium },
  fitted: { flexGrow: 1, flexShrink: 1 },
});

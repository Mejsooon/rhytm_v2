// The cards under an answer
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { StyleSheet, View } from "react-native";

import { buttonsOf, isDeletion, isWorking, statusOf, titleOf, withoutNothingYet } from "@/features/assistant/changes/card-texts";
import type { ChangeView } from "@/features/assistant/changes/change-store";
import type { AnswerDetails } from "@/features/assistant/load-conversations";
import type { ReturnView } from "@/features/assistant/returns/return-store";
import type { SourceKey } from "@/features/assistant/sources";
import { shortDay } from "@/features/sport/week-model";

import { Card } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import type { Chat } from "./chat";
import { Bar, PLAIN_LOOK, SOURCE_LOOKS, Tile } from "./look";
import { useChange } from "./use-change";

type Look = "gray" | "black" | "red";
const LOOKS: Record<Look, { background: string; color: string }> = {
  gray: { background: colors.quiet, color: colors.text },
  black: { background: colors.text, color: "#ffffff" },
  red: { background: "#fbe9e7", color: "#a3271b" },
};
// More of them do not fit side by side
const MOST_IN_ROW = 2;
const LONG_LABEL = 16;

type CardButton = { label: string; look?: Look; onPress: () => void };
export function CardButtons({ buttons, disabled }: { buttons: CardButton[]; disabled?: boolean }) {
  const isColumn = buttons.length > MOST_IN_ROW || (buttons.length > 1 && buttons.some(({ label }) => label.length > LONG_LABEL));
  return (
    <View style={[styles.buttons, isColumn && styles.column]}>
      {buttons.map(({ label, look = "gray", onPress }) => (
        <Press key={label} onPress={onPress} disabled={disabled} containerStyle={!isColumn && styles.grow} style={[styles.button, { backgroundColor: LOOKS[look].background }]}>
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

const Note = ({ children, isError }: { children: string; isError?: boolean }) => (
  <Txt variant="secondary" color={isError ? colors.danger : colors.secondary} accessibilityRole={isError ? "alert" : undefined} style={styles.note}>
    {children}
  </Txt>
);

const PHONE_STATUS: Record<string, string> = { "czekam na wybór": "czeka na Ciebie", "czekam na Ciebie": "czeka na Ciebie", "nic jeszcze nie zmieniłem": "czeka na Ciebie", "nic nie zmieniłem": "bez zmian" };
const FILL_SOURCES = { due: "projects", blocks: "calendar", habits: "habits", nights: "sleep" } as const satisfies Record<string, SourceKey>;

// `above`: the text over it, which may have said the reason already
export function ChangeCard({ change, above, chat, onLink }: { change: ChangeView; above: string; chat: Chat; onLink: (href: string) => void }) {
  const { pending, problem, click, leave } = useChange(change, chat);
  const { card, state, canUndo } = change;
  const [status] = pending ? ["zapisuję…"] : statusOf(change);
  const isOff = state === "declined" || state === "undone" || (state === "failed" && !canUndo);
  const source = card.type === "fill" ? FILL_SOURCES[card.gap] : card.modules[0];
  // shortcut: made plans and the cards to fill in are only shown until the phone has them (package 29)
  const isForBrowser = change.menu !== undefined || change.plan !== undefined || card.type === "fill";
  const isDelete = isDeletion(change);
  const buttons: CardButton[] = problem?.isConflict
    ? [
        { label: "Cofnij mimo to", onPress: () => click("force") },
        { label: "Zostaw", onPress: leave },
      ]
    : isForBrowser
      ? []
      : buttonsOf(change).map(({ label, kind, look }) => ({ label: isDelete && kind === "apply" && state === "open" ? "Do Kosza" : label, look: isDelete && kind === "apply" ? "red" : look === "main" ? "black" : "gray", onPress: () => click(kind) }));
  const reason = change.note ?? (state === "open" ? withoutNothingYet(change.text) : null);
  const notes = [
    ...(isForBrowser && !isWorking(change) ? ["Tę kartę obsłużysz na razie w przeglądarce."] : []),
    ...(!problem && reason && !above.includes(reason) ? [reason] : []),
    ...(card.type === "choice" && state === "open" ? card.options.flatMap(({ label, note }) => (note ? [`${label}: ${note}`] : [])) : []),
  ];
  const link = card.type === "change" && state === "applied" && !problem ? card.link : null;

  return (
    <Card accessibilityLabel={titleOf(change)}>
      <CardHead look={card.type === "choice" ? PLAIN_LOOK : SOURCE_LOOKS[source]} title={titleOf(change)} status={card.type === "choice" && state === "open" && !pending ? undefined : (PHONE_STATUS[status] ?? status)} />
      {card.type === "change" && !isForBrowser && card.rows.length > 0 && (
        <View style={styles.rows}>
          {card.rows.map(([name, before, after], i) => (
            <View key={i} style={[styles.row, isOff && styles.off]}>
              <Txt style={styles.name}>{name}</Txt>
              <Txt style={styles.values}>
                {before !== "" && (
                  <Txt color={colors.done} style={styles.struck}>
                    {before}
                  </Txt>
                )}
                {before !== "" && after !== "" && "  "}
                <Txt variant="bodyStrong" style={[styles.after, isOff && styles.struck]}>
                  {after}
                </Txt>
              </Txt>
            </View>
          ))}
        </View>
      )}
      {problem && <Note isError>{problem.message}</Note>}
      {notes.map((note) => (
        <Note key={note}>{note}</Note>
      ))}
      {buttons.length > 0 ? <CardButtons buttons={buttons} disabled={pending} /> : <View style={styles.end} />}
      {link && (
        <Press onPress={() => onLink(link.href)} style={styles.link}>
          <Txt color={colors.link} style={styles.linkText}>
            {link.label}
          </Txt>
          <ChevronRight size={18} color={colors.link} />
        </Press>
      )}
    </Card>
  );
}

// A question of the assistant with answers to tap; another one can still be written
export const QuestionCard = ({ title, options, onAnswer }: { title: string; options: string[]; onAnswer: (text: string) => void }) => (
  <Card>
    <CardHead look={PLAIN_LOOK} title={title} />
    <CardButtons buttons={options.map((label) => ({ label, onPress: () => onAnswer(label) }))} />
  </Card>
);

const NEED_NAMES = { nights: "Noce", blocks: "Zrobione bloki" };
// Under an answer that had too little data. `state`: of the return that waits for it. `onWait`: null = the assistant may not come back
export function NeedCard({ need, state, onWait }: { need: NonNullable<AnswerDetails["need"]>; state: ReturnView["state"] | undefined; onWait: (() => void) | null }) {
  const isWaiting = state === "waiting" && onWait !== null;
  const isGathered = state === "ready" || state === "done";
  return (
    <Card>
      <CardHead look={SOURCE_LOOKS[need.rows.some(({ key }) => key === "blocks") ? "calendar" : "sleep"]} title="Czego mi brakuje" status={isWaiting ? "dam znać" : isGathered ? "uzbierało się" : "zbieram dane"} />
      <View style={styles.rows}>
        {need.rows.map(({ key, have, need: enough }) => (
          <View key={key} style={styles.need}>
            <View style={styles.needText}>
              <Txt>{NEED_NAMES[key]}</Txt>
              <Txt variant="bodyStrong">{`${have} z ${enough}`}</Txt>
            </View>
            <Bar part={have / enough} />
          </View>
        ))}
      </View>
      {!isGathered && <Note>{need.expectedOn ? `W tym tempie uzbiera się do ${shortDay(need.expectedOn)}.` : "W tym tempie jeszcze się nie uzbiera."}</Note>}
      {!isGathered && onWait && !isWaiting ? <CardButtons buttons={[{ label: "Daj znać, gdy się uzbiera", onPress: onWait }]} /> : <View style={styles.end} />}
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  center: { textAlign: "center" },
  head: { flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 10 },
  rows: { paddingBottom: 6 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", columnGap: 12, paddingVertical: 7, paddingHorizontal: 16 },
  off: { opacity: 0.6 },
  name: { flexShrink: 1 },
  values: { flexShrink: 1 },
  struck: { textDecorationLine: "line-through" },
  after: { lineHeight: 22 },
  note: { paddingTop: 8, paddingHorizontal: 16, paddingBottom: 4 },
  buttons: { flexDirection: "row", gap: 8, paddingTop: 8, paddingHorizontal: 12, paddingBottom: 12 },
  column: { flexDirection: "column" },
  button: { minHeight: 50, borderRadius: 25, paddingHorizontal: 12, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
  end: { height: 8 },
  link: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  linkText: { flex: 1, fontFamily: fonts.medium },
  need: { gap: 8, paddingVertical: 7, paddingHorizontal: 16 },
  needText: { flexDirection: "row", justifyContent: "space-between" },
});

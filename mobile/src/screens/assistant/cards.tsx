// The cards under an answer
import { StyleSheet, View } from "react-native";

import { buttonsOf, isDeletion, statusOf, titleOf, withoutNothingYet } from "@/features/assistant/changes/card-texts";
import type { ChangeView } from "@/features/assistant/changes/change-store";
import type { AnswerDetails } from "@/features/assistant/load-conversations";
import type { ReturnView } from "@/features/assistant/returns/return-store";
import { shortDay } from "@/features/sport/week-model";

import { Card } from "~/components/card";
import { Txt } from "~/components/text";
import { colors } from "~/theme";

import { type CardButton, CardButtons, CardHead, CardLink, type CardProps, CONFLICT_BUTTONS, Note, phoneStatus } from "./card-parts";
import { MadePlanCard, MenuChangeCard } from "./draft-cards";
import { FillGapCard } from "./fill-card";
import { Bar, PLAIN_LOOK, SOURCE_LOOKS } from "./look";
import { useChange } from "./use-change";

export function ChangeCard(props: CardProps) {
  const { menu, plan, card } = props.change;
  if (menu) return <MenuChangeCard {...props} menu={menu} />;
  if (plan) return <MadePlanCard {...props} plan={plan} />;
  return card.type === "fill" ? <FillGapCard {...props} card={card} /> : <PlainCard {...props} card={card} />;
}

function PlainCard({ change, card, above, chat, onLink }: CardProps & { card: Exclude<ChangeView["card"], { type: "fill" }> }) {
  const { pending, problem, click, leave } = useChange(change, chat);
  const { state, canUndo } = change;
  const [status] = pending ? ["zapisuję…"] : statusOf(change);
  const isOff = state === "declined" || state === "undone" || (state === "failed" && !canUndo);
  const isDelete = isDeletion(change);
  const buttons: CardButton[] = problem?.isConflict
    ? CONFLICT_BUTTONS(click, leave)
    : buttonsOf(change).map(({ label, kind, look }) => ({ label: isDelete && kind === "apply" && state === "open" ? "Do Kosza" : label, look: isDelete && kind === "apply" ? "red" : look === "main" ? "black" : "gray", onPress: () => void click(kind) }));
  const reason = change.note ?? (state === "open" ? withoutNothingYet(change.text) : null);
  const notes = [
    ...(!problem && reason && !above.includes(reason) ? [reason] : []),
    ...(card.type === "choice" && state === "open" ? card.options.flatMap(({ label, note }) => (note ? [`${label}: ${note}`] : [])) : []),
  ];
  const link = card.type === "change" && state === "applied" && !problem ? card.link : null;

  return (
    <Card accessibilityLabel={titleOf(change)}>
      <CardHead look={card.type === "choice" ? PLAIN_LOOK : SOURCE_LOOKS[card.modules[0]]} title={titleOf(change)} status={card.type === "choice" && state === "open" && !pending ? undefined : phoneStatus(status)} />
      {card.type === "change" && card.rows.length > 0 && (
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
      {link && <CardLink {...link} onLink={onLink} />}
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
  rows: { paddingBottom: 6 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", columnGap: 12, paddingVertical: 7, paddingHorizontal: 16 },
  off: { opacity: 0.6 },
  name: { flexShrink: 1 },
  values: { flexShrink: 1 },
  struck: { textDecorationLine: "line-through" },
  after: { lineHeight: 22 },
  end: { height: 8 },
  need: { gap: 8, paddingVertical: 7, paddingHorizontal: 16 },
  needText: { flexDirection: "row", justifyContent: "space-between" },
});

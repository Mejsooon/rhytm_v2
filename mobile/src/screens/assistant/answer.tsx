import Bookmark from "lucide-react-native/icons/bookmark";
import CalendarCheck from "lucide-react-native/icons/calendar-check";
import Check from "lucide-react-native/icons/check";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Copy from "lucide-react-native/icons/copy";
import Globe from "lucide-react-native/icons/globe";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import ThumbsDown from "lucide-react-native/icons/thumbs-down";
import ThumbsUp from "lucide-react-native/icons/thumbs-up";
import type { LucideIcon } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";

import { textOver } from "@/features/assistant/changes/card-texts";
import type { ChangeView } from "@/features/assistant/changes/change-store";
import type { ChatConversation, ChatMessage } from "@/features/assistant/chat-core";
import type { ChatClock } from "@/features/assistant/conversation-groups";
import type { AnswerDetails } from "@/features/assistant/load-conversations";
import { plainAnswer } from "@/features/assistant/plain-answer";
import { repeatsChange } from "@/features/assistant/repeats-change";
import { stepsLabel } from "@/features/assistant/step-lines";
import { citedPages } from "@/features/assistant/web-source";
import { plPlural } from "@/features/sport/model";

import { Press } from "~/components/press";
import { Chip } from "~/components/choices";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";
import { motion } from "~/utils/motion";

import { AnswerText } from "./answer-text";
import { ChangeCard, NeedCard, QuestionCard } from "./cards";
import type { Chat } from "./chat";

const WAITING = "Przygotowuję odpowiedź";

export const Bubble = ({ text, isEdited }: { text: string; isEdited?: boolean }) => (
  <View style={[styles.bubble, isEdited && styles.edited]}>
    <Txt color="#1d3527" style={styles.said}>
      {text}
    </Txt>
  </View>
);

// What is being done now, one line under another
export function LiveSteps({ message: { steps = [] } }: { message: ChatMessage }) {
  const reduced = useReducedMotion();
  const lines = steps.length > 0 ? steps : [{ id: "waiting", text: WAITING, isCurrent: true, now: undefined }];
  return (
    <View accessibilityLabel="Co robi asystent" style={styles.steps}>
      {lines.map(({ id, text, now, isCurrent }) => (
        <Animated.View key={id} style={[styles.step, !reduced && appear]}>
          {isCurrent ? <Animated.View style={[styles.square, !reduced && blink]} /> : <Check size={18} color={colors.secondary} strokeWidth={2.25} />}
          <Txt color={isCurrent ? colors.text : colors.secondary} style={[styles.stepText, isCurrent && styles.medium]}>
            {isCurrent ? (now ?? text) : text}
          </Txt>
        </Animated.View>
      ))}
    </View>
  );
}

// The pages that the text points to, or those that were found when it points to none
export function pagesOf(text: string, details: AnswerDetails | null) {
  const cited = citedPages(text, details?.citations ?? {});
  return { pages: cited.length > 0 ? cited : (details?.pages ?? []), isCited: cited.length > 0 };
}

function sourcesText(details: AnswerDetails | null, pages: number): string | null {
  const parts = [details?.counts.length && plPlural(details.counts.length, "źródło", "źródła", "źródeł"), pages && plPlural(pages, "strona", "strony", "stron")].filter(Boolean);
  if (parts.length > 0) return parts.join(" i ");
  return details?.steps?.length ? stepsLabel(details.steps) : null;
}

export function SourcesButton({ message, onPress }: { message: ChatMessage; onPress: () => void }) {
  const label = sourcesText(message.details, pagesOf(message.text, message.details).pages.length);
  if (!label) return null;
  return (
    <Press onPress={onPress} accessibilityLabel={`Skąd ta odpowiedź: ${label}`} style={styles.sources}>
      <Txt variant="secondary" color={colors.secondary} style={styles.medium}>
        {label}
      </Txt>
      <ChevronRight size={16} color={colors.secondary} />
    </Press>
  );
}

const Action = ({ Icon, label, isOn, onPress }: { Icon: LucideIcon; label: string; isOn?: boolean; onPress: () => void }) => (
  <Press onPress={onPress} accessibilityLabel={label} accessibilityState={{ selected: isOn }} style={styles.action}>
    <Icon size={18} color={isOn ? colors.link : colors.secondary} fill={isOn ? "#cfe3d4" : "none"} />
  </Press>
);

type Props = Pick<ChatConversation, "returns" | "memories"> & {
  message: ChatMessage;
  // The card of this answer, and after a choice also the change that the option made
  cards: ChangeView[];
  isOldDraft: boolean;
  chat: Chat;
  clock: ChatClock;
  isLast: boolean;
  // Something can be asked now
  canAsk: boolean;
  canReturn: boolean;
  onSources: () => void;
  onCopy: (text: string) => void;
  onLink: (href: string) => void;
};

export function Answer({ message, cards: [change, made], returns, memories, isOldDraft, chat, clock, isLast, canAsk, canReturn, onSources, onCopy, onLink }: Props) {
  const { id, details, rating } = message;
  if (message.status !== "done" && !message.text) return <LiveSteps message={message} />;
  if (message.status !== "done") return <View style={styles.answer}><AnswerText text={message.text} isOpen /></View>;
  const text = textOver(message.text, change);
  const picked = change?.card.type === "choice" && change.chosen !== null ? change.card.options[change.chosen] : null;
  const { pages, isCited } = pagesOf(text, details);
  const unverified = details?.unverified ?? [];
  const agreements = returns.filter((r) => r.kind === "agreement");
  return (
    <View style={styles.answer}>
      <AnswerText text={text} />
      {unverified.length > 0 && (
        <Txt variant="secondary" color={colors.secondary} style={styles.small}>
          {`${unverified.length === 1 ? "Tej liczby" : "Tych liczb"} nie ma w Twoich danych${pages.length > 0 ? " ani we wskazanym źródle" : ""}: ${unverified.join(", ")}.`}
        </Txt>
      )}
      {change && <ChangeCard change={change} above={text} chat={chat} clock={clock} isOld={isOldDraft} onLink={onLink} />}
      {picked && (
        <>
          <Bubble text={picked.label} />
          <AnswerText text={picked.text} />
          {made && <ChangeCard change={made} above={picked.text} chat={chat} clock={clock} onLink={onLink} />}
        </>
      )}
      {details?.ask && isLast && canAsk && <QuestionCard {...details.ask} onAnswer={(answer) => chat.send(answer)} />}
      {details?.need && <NeedCard need={details.need} state={returns.findLast((r) => r.kind === "data")?.state} onWait={canReturn ? () => void chat.waitForData(id) : null} />}
      {details?.link && (
        <Press onPress={() => onLink(details.link!.href)} style={styles.link}>
          <Txt color={colors.link} style={styles.medium}>
            {details.link.label}
          </Txt>
          <ChevronRight size={18} color={colors.link} />
        </Press>
      )}
      {pages.length > 0 && !isCited && (
        <Line Icon={Globe}>
          <Txt style={styles.lineText}>
            <Txt variant="bodyStrong" style={styles.lineText}>{"Znalezione strony "}</Txt>
            Asystent nie wskazał, co pochodzi z której strony. Warto to sprawdzić.
          </Txt>
        </Line>
      )}
      {agreements.map((agreement) => (
        <Line key={agreement.id} Icon={CalendarCheck} color={colors.link}>
          <Txt variant="bodyStrong" color={colors.link} style={styles.lineText}>
            Ustalenie
          </Txt>
          <Txt color={colors.link} style={styles.lineText}>
            {agreement.text}
          </Txt>
        </Line>
      ))}
      {memories.map((memory) =>
        memory.isForgotten ? (
          <Txt key={memory.id} variant="secondary" color={colors.secondary} accessibilityLiveRegion="polite" style={styles.small}>
            Zapomniane. Nie użyję tego w kolejnych rozmowach.
          </Txt>
        ) : (
          <Line key={memory.id} Icon={Bookmark} isMiddle end={<Chip isGray label="Zapomnij" accessibilityLabel={`Zapomnij: ${memory.text}`} onPress={() => void chat.forgetMemory(memory.id)} />}>
            <Txt variant="secondary" color={colors.secondary}>
              Zapamiętane
            </Txt>
            <Txt style={styles.lineText}>{memory.text}</Txt>
          </Line>
        ),
      )}
      <View style={styles.actions}>
        <SourcesButton message={message} onPress={onSources} />
        <View style={styles.grow} />
        {isLast && (
          <>
            <Action Icon={Copy} label="Skopiuj odpowiedź" onPress={() => onCopy([plainAnswer(text), ...(pages.length > 0 ? [`${isCited ? "Źródła" : "Znalezione strony"}:\n${pages.map(({ title, url }) => `${title}, ${url}`).join("\n")}`] : [])].join("\n\n"))} />
            <Action Icon={ThumbsUp} label="Dobra odpowiedź" isOn={rating === "up"} onPress={() => void chat.rate(id, rating === "up" ? null : "up")} />
            <Action Icon={ThumbsDown} label="Zła odpowiedź" isOn={rating === "down"} onPress={() => void chat.rate(id, rating === "down" ? null : "down")} />
            {canAsk && !details?.self && !repeatsChange([message], change && [change]) && <Action Icon={RotateCw} label="Odpowiedz jeszcze raz" onPress={chat.again} />}
          </>
        )}
      </View>
    </View>
  );
}

const Line = ({ Icon, color = colors.text, isMiddle, end, children }: { Icon: LucideIcon; color?: string; isMiddle?: boolean; end?: React.ReactNode; children: React.ReactNode }) => (
  <View style={[styles.line, isMiddle && styles.middle]}>
    <View style={!isMiddle && styles.lineIcon}>
      <Icon size={18} color={color} />
    </View>
    <View style={styles.grow}>{children}</View>
    {end}
  </View>
);

const appear = motion({ animationName: { from: { opacity: 0, transform: [{ translateY: 6 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } }, animationDuration: "300ms" });
const blink = motion({ animationName: { "0%": { opacity: 1 }, "49%": { opacity: 1 }, "50%": { opacity: 0.25 }, "100%": { opacity: 0.25 } }, animationDuration: "1100ms", animationIterationCount: "infinite", animationTimingFunction: "linear" });

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  medium: { fontFamily: fonts.medium },
  bubble: { alignSelf: "flex-end", maxWidth: 312, borderRadius: 22, borderBottomRightRadius: 7, backgroundColor: "#e2e9e3", paddingVertical: 11, paddingHorizontal: 16 },
  edited: { boxShadow: `0 0 0 2px ${colors.green}` },
  said: { fontSize: 17, lineHeight: 23 },
  answer: { gap: 12 },
  steps: { paddingHorizontal: 4 },
  step: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 28 },
  stepText: { flexShrink: 1 },
  square: { width: 10, height: 10, marginHorizontal: 4, backgroundColor: colors.green },
  small: { paddingHorizontal: 4 },
  link: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 4 },
  line: { flexDirection: "row", gap: 10, paddingHorizontal: 4 },
  middle: { alignItems: "center" },
  lineIcon: { paddingTop: 2 },
  lineText: { fontSize: 15, lineHeight: 21 },
  actions: { flexDirection: "row", alignItems: "center", marginTop: -4, marginLeft: 4 },
  sources: { height: 44, flexDirection: "row", alignItems: "center", gap: 2, paddingRight: 8 },
  action: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});

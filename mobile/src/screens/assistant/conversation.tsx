import CornerDownRight from "lucide-react-native/icons/corner-down-right";
import Mic from "lucide-react-native/icons/mic";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import type { LucideIcon } from "lucide-react-native";
import { useRef } from "react";
import { ScrollView, type ScrollViewInstance, StyleSheet, View, type ViewInstance } from "react-native";

import { isOldDraft } from "@/features/assistant/changes/draft-view";
import { answerProblem, type ChatConversation, type ChatMessage } from "@/features/assistant/chat-core";
import { dayTitle, localDate, minutesText } from "@/features/assistant/chat-texts";
import type { ChatClock } from "@/features/assistant/conversation-groups";

import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, GUTTER } from "~/theme";

import { Answer, Bubble, SourcesButton } from "./answer";
import type { Chat } from "./chat";

const GAP = 14;

export type Held = { message: ChatMessage; index: number; box: { x: number; y: number; width: number; height: number } };

type Props = {
  conversation: ChatConversation;
  chat: Chat;
  clock: ChatClock;
  consented: boolean;
  canAsk: boolean;
  canReturn: boolean;
  // Of the message that is being corrected
  editing: string | null;
  // The room between the header and the field
  top: number;
  bottom: number;
  height: number;
  onHold: (held: Held) => void;
  onSources: (message: ChatMessage) => void;
  onCopy: (text: string) => void;
  onLink: (href: string) => void;
};

// A question with everything up to the next one
function turnsOf(messages: ChatMessage[]): { message: ChatMessage; index: number }[][] {
  const turns: { message: ChatMessage; index: number }[][] = [];
  messages.forEach((message, index) => {
    if (message.role === "user" || turns.length === 0) turns.push([]);
    turns.at(-1)!.push({ message, index });
  });
  return turns;
}

// The last question stands under the header and its answer grows below it, so the text does not move while one reads
export function Conversation({ conversation: { messages, changes, returns, memories }, chat, clock, consented, canAsk, canReturn, editing, top, bottom, height, onHold, onSources, onCopy, onLink }: Props) {
  const list = useRef<ScrollViewInstance>(null);
  const shownTurns = useRef(0);
  const turns = turnsOf(messages);
  const editedAt = editing ? messages.findIndex(({ id }) => id === editing) : -1;

  const drawMessage = ({ message, index }: { message: ChatMessage; index: number }) => {
    const isLast = index === messages.length - 1;
    const isNewDay = index === 0 || localDate(messages[index - 1].createdAt, clock.timezone) !== localDate(message.createdAt, clock.timezone);
    const problem = answerProblem(message);
    return (
      <View key={index} style={[styles.message, editedAt >= 0 && index > editedAt && styles.faded]}>
        {isNewDay && (
          <Txt variant="secondary" color={colors.secondary} style={styles.day}>
            {dayTitle(message.createdAt, clock)}
          </Txt>
        )}
        {message.role === "user" ? (
          <Question message={message} isEdited={index === editedAt} onHold={(box) => onHold({ message, index, box })} />
        ) : problem ? (
          <View>
            <Card style={styles.problem}>
              <Txt accessibilityRole="alert">{problem}</Txt>
              {consented && isLast && <Button kind="quiet" Icon={RotateCw} label="Spróbuj ponownie" disabled={!canAsk} onPress={chat.retry} />}
            </Card>
            <SourcesButton message={message} onPress={() => onSources(message)} />
          </View>
        ) : (
          <Answer
            message={message}
            cards={changes.filter((change) => change.messageId === message.id)}
            isOldDraft={changes.some((change) => change.messageId === message.id && isOldDraft(change, changes))}
            clock={clock}
            returns={returns.filter((r) => r.messageId === message.id)}
            memories={memories.filter((memory) => memory.messageId === message.id)}
            chat={chat}
            isLast={isLast}
            canAsk={consented && canAsk}
            canReturn={canReturn}
            onSources={() => onSources(message)}
            onCopy={onCopy}
            onLink={onLink}
          />
        )}
      </View>
    );
  };

  return (
    <ScrollView
      ref={list}
      accessibilityLabel="Wiadomości"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[styles.content, { paddingTop: top, paddingBottom: bottom }]}
    >
      {turns.map((turn, i) => (
        <View
          key={i}
          style={[styles.turn, i === turns.length - 1 && { minHeight: height - top - bottom }]}
          onLayout={({ nativeEvent }) => {
            if (i !== turns.length - 1 || shownTurns.current === turns.length) return;
            const isFirst = shownTurns.current === 0;
            shownTurns.current = turns.length;
            const y = Math.max(0, nativeEvent.layout.y - top);
            // The list learns its new height after this
            requestAnimationFrame(() => list.current?.scrollTo({ y, animated: !isFirst }));
          }}
        >
          {turn.map(drawMessage)}
        </View>
      ))}
    </ScrollView>
  );
}

function Question({ message, isEdited, onHold }: { message: ChatMessage; isEdited: boolean; onHold: (box: Held["box"]) => void }) {
  const box = useRef<ViewInstance>(null);
  const hold = () => box.current?.measureInWindow((x, y, width, height) => onHold({ x, y, width, height }));
  return (
    <View style={styles.question}>
      {message.about && <Label Icon={CornerDownRight}>{message.about.label}</Label>}
      <Press onPress={hold} onLongPress={hold} accessibilityHint="Otwiera menu wiadomości">
        <View ref={box} collapsable={false}>
          <Bubble text={message.text} isEdited={isEdited} />
        </View>
      </Press>
      {message.voice !== undefined && <Label Icon={Mic}>{`Głosówka, ${minutesText(message.voice)}`}</Label>}
    </View>
  );
}

const Label = ({ Icon, children }: { Icon: LucideIcon; children: string }) => (
  <View style={styles.label}>
    <Icon size={14} color={colors.secondary} />
    <Txt variant="secondary" color={colors.secondary} numberOfLines={1} style={styles.labelText}>
      {children}
    </Txt>
  </View>
);

const styles = StyleSheet.create({
  content: { paddingHorizontal: GUTTER, gap: GAP },
  turn: { gap: GAP },
  message: { gap: GAP },
  faded: { opacity: 0.38 },
  day: { textAlign: "center", paddingVertical: 4, fontSize: 13, lineHeight: 18 },
  problem: { padding: 16, gap: 12 },
  question: { alignSelf: "flex-end", alignItems: "flex-end", maxWidth: 312, gap: 6 },
  label: { flexDirection: "row", alignItems: "center", gap: 6, maxWidth: 312 },
  labelText: { flexShrink: 1, fontSize: 13, lineHeight: 18 },
});

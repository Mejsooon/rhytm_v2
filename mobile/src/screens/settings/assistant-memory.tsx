import { useEffect, useRef, useState } from "react";
import { StyleSheet, TextInput } from "react-native";

import { hasConsent } from "@/features/assistant/access";
import { localDate } from "@/features/assistant/chat-texts";
import { MAX_MEMORY_CHARS, type MemoryView } from "@/features/assistant/memory/memory-store";
import { longDate } from "@/features/habits/text";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useSend } from "~/data/use-send";
import { colors, fonts } from "~/theme";

import { type BodyProps, withAssistant } from "./assistant";
import { Page } from "./provider";
import { ButtonRow, Group, SettingRow } from "./rows";
import { useSheet } from "./sheets";

// The new text is saved when the keyboard or the sheet closes
function Item({ text, onSave, onForget }: { text: string; onSave: (text: string) => void; onForget: () => void }) {
  const [draft, setDraft] = useState(text);
  const latest = useRef({ draft: text, saved: text, onSave });
  const save = () => {
    const { draft: typed, saved, onSave: send } = latest.current;
    const next = typed.trim();
    if (!next || next === saved) return;
    latest.current.saved = next;
    send(next);
  };
  const leave = useRef(save);
  useEffect(() => {
    const onLeave = leave.current;
    return () => onLeave();
  }, []);
  return (
    <>
      <Card style={styles.card}>
        <TextInput
          accessibilityLabel="Treść"
          placeholder="Co ma pamiętać"
          placeholderTextColor="#75757c"
          multiline
          maxLength={MAX_MEMORY_CHARS}
          value={draft}
          onChangeText={(next) => {
            latest.current.draft = next;
            setDraft(next);
          }}
          onBlur={save}
          style={styles.input}
        />
      </Card>
      <Button
        kind="quiet"
        isDanger
        label="Zapomnij"
        onPress={() => {
          latest.current.draft = latest.current.saved;
          onForget();
        }}
      />
    </>
  );
}

function Memory({ data: { access, memories, clock, hasHealth }, refresh }: BodyProps) {
  const toast = useToast();
  const { send, undoing } = useSend(refresh, "Nie wiadomo, czy się zapisało. Sprawdź, gdy wróci internet.");
  const { show, close, sheet } = useSheet();
  const isAllowed = hasConsent(access);
  const why = !isAllowed ? " Najpierw potrzebuje Twojej zgody." : hasHealth ? "" : " Działa tylko ze zgodą na dane o zdrowiu, w zakładce Konto.";
  const lead = access.memoryOn ? "Krótkie rzeczy z rozmów, które bierze pod uwagę." : `Pamięć jest wyłączona.${memories.length > 0 ? " Te rzeczy zostają zapisane, ale asystent z nich nie korzysta." : ""}${why}`;
  const forget = (rows: MemoryView[]) => {
    close();
    void send(
      () => (rows.length === 1 ? run("forgetMemory", rows[0].id) : run("forgetMemories", rows.map(({ id }) => id))),
      () => toast("Zapomniane", () => undoing(() => run("restoreMemories", rows))),
      { waits: true },
    );
  };
  const open = (memory: MemoryView) =>
    show({
      title: "Popraw",
      subtitle: "Asystent weźmie pod uwagę nową wersję.",
      body: <Item text={memory.text} onSave={(text) => void send(() => run("editMemory", memory.id, text), undefined, { waits: true })} onForget={() => forget([memory])} />,
    });
  const sourceOf = ({ conversationTitle, createdAt }: MemoryView) => {
    const date = localDate(createdAt, clock.timezone);
    return `${conversationTitle === null ? "z usuniętej rozmowy" : `z rozmowy „${conversationTitle}”`}, ${date >= clock.today ? "dziś" : longDate(date, clock.today)}`;
  };
  return (
    <>
      <Page title="Pamięć" back="assistant" lead={lead}>
        {memories.length > 0 ? (
          <>
            <Group note="O zdrowiu i śnie zapamiętuje tylko to, co powiesz wprost.">
              {memories.map((memory) => (
                <SettingRow key={memory.id} title={memory.text} detail={sourceOf(memory)} onPress={() => open(memory)} />
              ))}
            </Group>
            <Group>
              <ButtonRow isDanger label="Zapomnij wszystko" onPress={() => forget(memories)} />
            </Group>
          </>
        ) : (
          <Txt color={colors.secondary} style={styles.none}>Nic o Tobie nie pamięta.</Txt>
        )}
      </Page>
      {sheet}
    </>
  );
}
export const MemoryScreen = withAssistant("Pamięć", "assistant", Memory);

const styles = StyleSheet.create({
  none: { paddingHorizontal: 4 },
  card: { paddingHorizontal: 18 },
  input: { minHeight: 92, paddingVertical: 14, paddingHorizontal: 0, fontFamily: fonts.regular, fontSize: 17, lineHeight: 23, color: colors.text, textAlignVertical: "top", outlineWidth: 0 },
});

import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";

import type { ChangeView } from "@/features/assistant/changes/change-store";
import { buttonOf, detailParts, titleParts } from "@/features/assistant/changes/recent-texts";
import type { PhoneAssistantSettings } from "@/features/phone/contract";

import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { markChanged } from "~/data/freshness";
import { type CardHost, useChange } from "~/screens/assistant/use-change";
import { colors } from "~/theme";

import { type BodyProps, withAssistant } from "./assistant";
import { Page } from "./provider";
import { Group, SettingRow, TextAction } from "./rows";

function ChangeRow({ change, clock, host }: { change: ChangeView; clock: PhoneAssistantSettings["clock"]; host: CardHost }) {
  const { pending, problem, click, leave } = useChange(change, host);
  const title = titleParts(change, clock).join(", ");
  const button = problem?.isConflict ? null : buttonOf(change);
  const message = problem?.message ?? change.note;
  return (
    <View>
      <SettingRow
        title={title}
        titleColor={change.state === "undone" ? colors.secondary : undefined}
        detail={detailParts(change, clock).join(", ")}
        error={problem?.message}
        trailing={button ? <TextAction label={button.label} about={title} disabled={pending} onPress={() => void click(button.kind)} /> : null}
      />
      {!problem && message && (
        <Txt variant="secondary" color={colors.secondary} style={styles.note}>
          {message}
        </Txt>
      )}
      {problem?.isConflict && (
        <View style={styles.conflict}>
          <TextAction label="Zostaw" about={title} onPress={leave} />
          <TextAction label="Cofnij mimo to" about={title} disabled={pending} onPress={() => void click("force")} />
        </View>
      )}
    </View>
  );
}

function Changes({ data, loadedAt, refresh }: BodyProps) {
  const toast = useToast();
  // The reply to a tap wins over a list read before it
  const [replies, setReplies] = useState<Record<string, { change: ChangeView; at: number }>>({});
  const host = useMemo<CardHost>(
    () => ({
      putChanges: (change) => {
        setReplies((all) => ({ ...all, [change.id]: { change, at: Date.now() } }));
        markChanged();
      },
      reloadChanges: refresh,
      say: (text) => toast(text),
    }),
    [refresh, toast],
  );
  const shown = data.recent.map((change) => {
    const reply = replies[change.id];
    return reply && reply.at >= loadedAt ? reply.change : change;
  });
  return (
    <Page title="Ostatnie zmiany" back="assistant" lead="Zmiany asystenta z ostatnich 30 dni.">
      {shown.length > 0 ? (
        <Group>
          {shown.map((change) => (
            <ChangeRow key={change.id} change={change} clock={data.clock} host={host} />
          ))}
        </Group>
      ) : (
        <Txt color={colors.secondary} style={styles.none}>Asystent nic jeszcze nie zmienił.</Txt>
      )}
    </Page>
  );
}
export const RecentChangesScreen = withAssistant("Ostatnie zmiany", "assistant", Changes);

const styles = StyleSheet.create({
  none: { paddingHorizontal: 4 },
  note: { paddingHorizontal: 18, paddingBottom: 12 },
  conflict: { flexDirection: "row", justifyContent: "flex-end", gap: 8, paddingHorizontal: 18, paddingBottom: 6 },
});

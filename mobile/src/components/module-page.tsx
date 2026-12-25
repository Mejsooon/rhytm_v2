import type { LucideIcon } from "lucide-react-native";
import { type Href, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet } from "react-native";

import { Glass } from "./glass";
import { Place } from "./place";
import { Press } from "./press";
import { BackPill, RoundButtons } from "./round-buttons";
import { Txt } from "./text";

// A page inside a module: a way back to the list it was opened from, and one action
export function ModulePage({ title, lead, back, add, onEdit, editLabel = "Edytuj", isHeld, children }: { title: string; lead?: string; back: { label: string; name?: string; path: Href }; add?: { Icon: LucideIcon; label: string; onPress: () => void }; onEdit?: () => void; editLabel?: string; isHeld?: boolean; children: ReactNode }) {
  const router = useRouter();
  return (
    <Place
      title={title}
      lead={lead}
      isHeld={isHeld}
      left={<BackPill label={back.label} accessibilityLabel={`Wróć: ${back.name ?? back.label}`} onPress={() => router.dismissTo(back.path)} />}
      right={
        add ? (
          <RoundButtons actions={[add]} />
        ) : (
          onEdit && (
            <Press accessibilityLabel={editLabel} onPress={onEdit}>
              <Glass radius={22} style={styles.edit}>
                <Txt variant="bodyStrong">{editLabel}</Txt>
              </Glass>
            </Press>
          )
        )
      }
    >
      {children}
    </Place>
  );
}

const styles = StyleSheet.create({ edit: { height: 44, paddingHorizontal: 18, justifyContent: "center" } });

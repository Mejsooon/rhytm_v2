import type { LucideIcon } from "lucide-react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet } from "react-native";

import { Glass } from "~/components/glass";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { Txt } from "~/components/text";

const PLACES = {
  home: { label: "Nauka", path: "/moduly/nauka" },
  courses: { label: "Kursy", path: "/moduly/nauka/kursy" },
  books: { label: "Książki", path: "/moduly/nauka/ksiazki" },
} as const;

// `from` in the address says which list it was opened from
export function LearnPage({ title, lead, add, onEdit, children }: { title: string; lead?: string; add?: { Icon: LucideIcon; label: string; onPress: () => void }; onEdit?: () => void; children: ReactNode }) {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const { label, path } = PLACES[from === "courses" || from === "books" ? from : "home"];
  return (
    <Place
      title={title}
      lead={lead}
      left={<BackPill label={label} accessibilityLabel={`Wróć: ${label}`} onPress={() => router.dismissTo(path)} />}
      right={
        add ? (
          <RoundButtons actions={[add]} />
        ) : (
          onEdit && (
            <Press accessibilityLabel="Edytuj" onPress={onEdit}>
              <Glass radius={22} style={styles.edit}>
                <Txt variant="bodyStrong">Edytuj</Txt>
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

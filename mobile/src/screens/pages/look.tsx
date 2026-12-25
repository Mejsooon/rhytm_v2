import type { LucideIcon } from "lucide-react-native";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { StyleSheet, View } from "react-native";

import { Card, CardList } from "~/components/card";
import { Press } from "~/components/press";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

export const Go = () => <ChevronRight size={18} color={colors.chevron} />;

// A row of a sheet that does something at once
export const ActionRow = ({ label, isDanger, onPress }: { label: string; isDanger?: boolean; onPress: () => void }) => (
  <Press onPress={onPress} style={styles.row}>
    <Txt color={isDanger ? colors.danger : colors.link} style={styles.action}>
      {label}
    </Txt>
  </Press>
);
// A row that opens something more
export const NavRow = ({ label, value, Icon, onPress }: { label: string; value?: string; Icon?: LucideIcon; onPress: () => void }) => (
  <Press onPress={onPress} accessibilityLabel={value ? `${label}: ${value}` : label} style={styles.row}>
    {Icon && <Icon size={20} color={colors.secondary} />}
    <Txt style={styles.grow}>{label}</Txt>
    {value && <Txt color={colors.secondary}>{value}</Txt>}
    <Go />
  </Press>
);

// The small gray title over a group of a sheet
export const GroupTitle = ({ children }: { children: string }) => (
  <Txt variant="secondary" color={colors.secondary} accessibilityRole="header" style={styles.groupTitle}>
    {children}
  </Txt>
);
// `isTight`: a line of a form, which has its own gaps
export const Note = ({ children, isError, isTight }: { children: string; isError?: boolean; isTight?: boolean }) => (
  <Txt variant="secondary" color={isError ? colors.danger : colors.secondary} accessibilityRole={isError ? "alert" : undefined} style={[styles.note, isTight && styles.tight]}>
    {children}
  </Txt>
);

// Cards of rows, some of which may be missing
export function Group({ title, note, children }: { title?: string; note?: string; children: React.ReactNode }) {
  return (
    <View>
      {title && (
        <View style={styles.head}>
          <SectionHead isSmall title={title} />
        </View>
      )}
      <CardList>{children}</CardList>
      {note && <Note>{note}</Note>}
    </View>
  );
}

export const TextCard = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <Card style={styles.textCard}>
    <Txt variant="bodyStrong">{title}</Txt>
    {children}
  </Card>
);

const styles = StyleSheet.create({
  // The sheet already leaves a gap above
  head: { marginTop: -20 },
  row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  grow: { flex: 1, minWidth: 0 },
  action: { flex: 1, fontFamily: fonts.medium },
  groupTitle: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, paddingTop: 4, paddingHorizontal: 4, marginBottom: -6 },
  note: { paddingTop: 8, paddingHorizontal: 16 },
  tight: { paddingTop: 0 },
  textCard: { padding: 16, paddingBottom: 14 },
});

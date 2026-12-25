import type { LucideIcon } from "lucide-react-native";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { StyleSheet, View } from "react-native";

import { CardList } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

export type Look = { Icon: LucideIcon; background: string; color: string };

export function HelpGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.group}>
      <Txt variant="heading" accessibilityRole="header" style={styles.groupTitle}>
        {title}
      </Txt>
      <CardList inset={66}>{children}</CardList>
    </View>
  );
}

export function HelpRow({ title, detail, value, isNew, look: { Icon, background, color }, onPress }: { title: string; detail?: string; value?: string; isNew?: boolean; look: Look; onPress?: () => void }) {
  const content = (
    <>
      <View style={[styles.tile, { backgroundColor: background }]}>
        <Icon size={20} color={color} />
      </View>
      <View style={styles.text}>
        <Txt style={styles.title}>{title}</Txt>
        {detail && (
          <Txt variant="secondary" color={colors.secondary}>
            {detail}
          </Txt>
        )}
      </View>
      {isNew && <NewBadge />}
      {value && (
        <Txt variant="secondary" color={colors.secondary}>
          {value}
        </Txt>
      )}
      {onPress && <ChevronRight size={18} color={colors.chevron} />}
    </>
  );
  if (!onPress) {
    return (
      <View accessible style={styles.row}>
        {content}
      </View>
    );
  }
  return (
    <Press onPress={onPress} accessibilityLabel={[title, isNew && "nowe", value, detail].filter(Boolean).join(", ")} style={styles.row}>
      {content}
    </Press>
  );
}

export const NewBadge = ({ isSmall }: { isSmall?: boolean }) => (
  <View style={[styles.badge, isSmall && styles.smallBadge]}>
    <Txt color="#3d3206" style={[styles.badgeText, isSmall && styles.smallText]}>
      Nowe
    </Txt>
  </View>
);

const styles = StyleSheet.create({
  group: { paddingBottom: 24 },
  groupTitle: { fontSize: 17, lineHeight: 26, letterSpacing: -0.34, paddingHorizontal: 4, paddingBottom: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 9 },
  tile: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.medium, lineHeight: 21 },
  badge: { height: 26, borderRadius: 8, paddingHorizontal: 9, backgroundColor: "#f6e7a6", justifyContent: "center" },
  badgeText: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18 },
  smallBadge: { height: 22, borderRadius: 7, paddingHorizontal: 7 },
  smallText: { fontSize: 12, lineHeight: 16 },
});

import { useState } from "react";
import { Image, StyleSheet, View } from "react-native";

import { Txt } from "~/components/text";
import { colors } from "~/theme";

// The address of the photo works for an hour, so an old copy of the settings shows the letter
export function Avatar({ name, url, size }: { name: string; url: string | null; size: 60 | 96 }) {
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const round = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[styles.circle, round]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {url && url !== brokenUrl ? (
        <Image source={{ uri: url }} onError={() => setBrokenUrl(url)} style={round} />
      ) : (
        <Txt variant="title" color={colors.greenDark} style={{ fontSize: size * 0.4, lineHeight: size * 0.5 }}>
          {(Array.from(name.trim())[0] ?? "?").toLocaleUpperCase("pl")}
        </Txt>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: "center", justifyContent: "center", backgroundColor: "#dfeae2", overflow: "hidden" },
});

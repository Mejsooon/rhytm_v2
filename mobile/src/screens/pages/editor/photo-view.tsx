import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Download from "lucide-react-native/icons/download";
import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import X from "lucide-react-native/icons/x";
import type { LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { Image, Modal, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { type DocBlock, eachBlock, IMG } from "@/features/pages/doc-model";
import type { PhoneFiles } from "@/features/phone/contract";

import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { bottomEdge, topEdge } from "~/theme";
import { sharePhoto } from "~/utils/share-photo";

const ZOOMS = [1, 1.5, 2, 3];

// All photos of the text, one at a time. `at`: the block of the one shown.
export function PhotoView({ doc, files, at, onMove, onClose }: { doc: DocBlock[]; files: PhoneFiles; at: string; onMove: (blockId: string) => void; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const toast = useToast();
  const [zoom, setZoom] = useState(0);
  const [ratio, setRatio] = useState(1.5);
  const photos = [...eachBlock(doc)].flatMap(({ id, type, props }) => {
    const path = type === "image" ? String(props?.url ?? "").slice(IMG.length) : "";
    return files[path] ? [{ id, url: files[path], caption: String(props?.caption ?? ""), name: String(props?.name ?? "") }] : [];
  });
  const i = photos.findIndex(({ id }) => id === at);
  const photo = photos[i];
  if (!photo) return null;
  const go = (by: number) => () => {
    setZoom(0);
    onMove(photos[i + by].id);
  };
  const wide = width * ZOOMS[zoom];
  const tall = wide / ratio;
  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View style={styles.back} accessibilityViewIsModal>
        <ScrollView contentContainerStyle={{ minHeight: height, justifyContent: "center" }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Press accessibilityLabel={photo.caption || "Zdjęcie"} onPress={() => setZoom(zoom ? 0 : 1)}>
              <Image source={{ uri: photo.url }} onLoad={({ nativeEvent }) => nativeEvent.source?.height > 0 && setRatio(nativeEvent.source.width / nativeEvent.source.height)} style={{ width: wide, height: tall }} />
            </Press>
          </ScrollView>
        </ScrollView>
        <View pointerEvents="box-none" style={[styles.top, { top: topEdge(insets.top) }]}>
          <Round Icon={X} label="Zamknij podgląd" onPress={onClose} />
          <Round Icon={Download} label="Pobierz zdjęcie" onPress={() => void sharePhoto(photo.url, photo.name).then((isDone) => !isDone && toast("Nie udało się pobrać zdjęcia. Spróbuj ponownie."))} />
        </View>
        <View pointerEvents="box-none" style={[styles.bottom, { bottom: bottomEdge(insets.bottom) + 8 }]}>
          {photo.caption !== "" && (
            <Txt color="#ffffff" style={styles.caption}>
              {photo.caption}
            </Txt>
          )}
          <View style={styles.buttons}>
            {photos.length > 1 && <Round Icon={ChevronLeft} label="Poprzednie zdjęcie" disabled={i === 0} onPress={go(-1)} />}
            <Round Icon={Minus} label="Pomniejsz" disabled={zoom === 0} onPress={() => setZoom(zoom - 1)} />
            <Txt variant="bodyStrong" color="#ffffff" accessibilityLiveRegion="polite" style={styles.percent}>
              {`${ZOOMS[zoom] * 100}%`}
            </Txt>
            <Round Icon={Plus} label="Powiększ" disabled={zoom === ZOOMS.length - 1} onPress={() => setZoom(zoom + 1)} />
            {photos.length > 1 && <Round Icon={ChevronRight} label="Następne zdjęcie" disabled={i === photos.length - 1} onPress={go(1)} />}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const Round = ({ Icon, label, disabled, onPress }: { Icon: LucideIcon; label: string; disabled?: boolean; onPress: () => void }) => (
  <Press accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.round, disabled && styles.off]}>
    <Icon size={21} color="#ffffff" />
  </Press>
);

const styles = StyleSheet.create({
  back: { flex: 1, backgroundColor: "#111113" },
  top: { position: "absolute", left: 16, right: 16, flexDirection: "row", justifyContent: "space-between" },
  bottom: { position: "absolute", left: 16, right: 16, gap: 12 },
  caption: { fontSize: 16, lineHeight: 22, textAlign: "center" },
  buttons: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  percent: { width: 64, textAlign: "center", fontVariant: ["tabular-nums"] },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(60,60,64,0.8)" },
  off: { opacity: 0.35 },
});

import { useState, useSyncExternalStore } from "react";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";

import type { MapMessage, MapScene } from "@/features/phone/map-scene";
import type { LatLon } from "@/features/travel/model";

import { isOnline, onNetwork } from "~/data/network";
import { colors } from "~/theme";

import { MapFrame } from "./map-frame";
import { Txt } from "./text";

type Props = {
  scene: MapScene;
  height: number;
  style?: StyleProp<ViewStyle>;
  onMark?: (id: string) => void;
  onPick?: (at: LatLon) => void;
  // A finger moves the map, so the screen under it must not scroll
  onHold?: (isHeld: boolean) => void;
};

// The map itself is a page of the rhytm server; places go there in a message
export function MapView({ scene, height, style, onMark, onPick, onHold }: Props) {
  const hasNetwork = useSyncExternalStore(onNetwork, isOnline, isOnline);
  // Offline from the start; one that was drawn stays
  const [isReady, setReady] = useState(false);
  const [hasFailed, setFailed] = useState(false);
  const isStill = scene.use === "still";
  const hear = (text: string) => {
    const message = JSON.parse(text) as MapMessage;
    if (message.type === "ready") setReady(true);
    else if (message.type === "mark") onMark?.(message.id);
    else if (message.type === "pick") onPick?.(message.at);
  };
  const note = hasFailed ? "Mapa się nie wczytała." : !hasNetwork && !isReady ? "Do mapy potrzebujesz internetu." : "";
  return (
    <View
      style={[styles.box, { height, backgroundColor: scene.look === "trips" ? "#f4f4f2" : "#ebe8e1" }, style]}
      pointerEvents={isStill ? "none" : "auto"}
      importantForAccessibility={isStill ? "no-hide-descendants" : "auto"}
      accessibilityElementsHidden={isStill}
      onTouchStart={onHold && (() => onHold(true))}
      onTouchEnd={onHold && (() => onHold(false))}
      onTouchCancel={onHold && (() => onHold(false))}
    >
      {note === "" ? (
        <MapFrame text={JSON.stringify(scene)} onMessage={hear} onFail={() => setFailed(true)} />
      ) : (
        <Txt variant="secondary" color={colors.secondary} style={styles.note}>
          {note}
        </Txt>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: "hidden", justifyContent: "center" },
  note: { textAlign: "center", paddingHorizontal: 24 },
});

import { StyleSheet, View } from "react-native";

import type { TileKey } from "@/features/modules/model";

import { OrderList } from "~/components/order-list";
import { Press } from "~/components/press";
import { RemoveMark } from "~/components/remove-mark";
import { Txt } from "~/components/text";

import { labelOf } from "./model";
import { ModuleIcon } from "./tile";

const ROW = 60;

type Props = { keys: TileKey[]; refusals: number; onMove: (key: TileKey, to: number) => void; onRemove: (key: TileKey) => void };

export function ModuleOrder({ onRemove, ...list }: Props) {
  return (
    <OrderList
      {...list}
      rowHeight={ROW}
      inset={58}
      labelOf={labelOf}
      row={(key) => (
        <>
          {key === "sport" ? (
            <View style={styles.remove} />
          ) : (
            <Press accessibilityLabel={`Usuń z konta: ${labelOf(key)}`} onPress={() => onRemove(key)} style={styles.remove}>
              <RemoveMark />
            </Press>
          )}
          <ModuleIcon tileKey={key} />
          <Txt variant="bodyStrong" style={styles.name}>
            {labelOf(key)}
          </Txt>
        </>
      )}
    />
  );
}

const styles = StyleSheet.create({
  remove: { width: 58, height: ROW, alignItems: "center", justifyContent: "center" },
  name: { flex: 1, minWidth: 0, paddingLeft: 12 },
});

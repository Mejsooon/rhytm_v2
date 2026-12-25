import { StyleSheet, View } from "react-native";

import { colors } from "~/theme";

import { Button } from "./button";
import { CardList, Row } from "./card";
import type { SheetParts } from "./sheet";
import { Txt } from "./text";

// `amount`: "3 szablony", `advice`: how to free a place
export const limitParts = ({ title, amount, advice, onPlans, onClose }: { title: string; amount: string; advice: string; onPlans: () => void; onClose: () => void }): SheetParts => ({
  title,
  subtitle: "Tyle mieści plan Free.",
  body: (
    <>
      <CardList>
        <Row isPlain title="Free" trailing={<Txt variant="bodyStrong">{amount}</Txt>} />
        <Row isPlain title="Pro" trailing={<Txt variant="bodyStrong">bez limitu</Txt>} />
      </CardList>
      <Txt variant="secondary" color={colors.secondary} style={styles.text}>
        {advice}
      </Txt>
      <View style={styles.buttons}>
        <Button label="Porównaj plany" onPress={onPlans} />
        <Button kind="quiet" label="Wróć" onPress={onClose} />
      </View>
    </>
  ),
});

const styles = StyleSheet.create({ text: { paddingHorizontal: 4 }, buttons: { gap: 10 } });

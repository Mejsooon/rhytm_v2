import Minus from "lucide-react-native/icons/minus";
import { StyleSheet, View } from "react-native";

import { colors } from "~/theme";

// White on red, at the start of a row that can be taken away
export const RemoveMark = () => (
  <View style={styles.mark}>
    <Minus size={16} color="#ffffff" strokeWidth={3.25} />
  </View>
);

const styles = StyleSheet.create({ mark: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: colors.danger } });

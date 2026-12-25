import { Stack } from "expo-router";

import { FoodProvider } from "~/screens/food/provider";
import { colors } from "~/theme";

export default function FoodLayout() {
  return (
    <FoodProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </FoodProvider>
  );
}

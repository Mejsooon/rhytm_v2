import { useLocalSearchParams } from "expo-router";

import { HabitScreen } from "~/screens/habits/details";

export default function HabitRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <HabitScreen id={id} key={id} />;
}

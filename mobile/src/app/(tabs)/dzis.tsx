import { useRouter } from "expo-router";

import { Place } from "~/components/place";

export default function TodayScreen() {
  const router = useRouter();
  return <Place large title="Dziś" onTitleLongPress={__DEV__ ? () => router.push("/podglad") : undefined} />;
}

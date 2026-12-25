import { useLocalSearchParams } from "expo-router";
import type { ComponentProps } from "react";

import { ModulePage } from "~/components/module-page";

const PLACES = {
  home: { label: "Nauka", path: "/moduly/nauka" },
  courses: { label: "Kursy", path: "/moduly/nauka/kursy" },
  books: { label: "Książki", path: "/moduly/nauka/ksiazki" },
} as const;

// `from` in the address says which list it was opened from
export function LearnPage(props: Omit<ComponentProps<typeof ModulePage>, "back">) {
  const { from } = useLocalSearchParams<{ from?: string }>();
  return <ModulePage {...props} back={PLACES[from === "courses" || from === "books" ? from : "home"]} />;
}

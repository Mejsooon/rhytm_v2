import { useLocalSearchParams } from "expo-router";
import type { ComponentProps } from "react";

import { ModulePage } from "~/components/module-page";

const PLACES = {
  home: { label: "Projekty", path: "/moduly/projekty" },
  all: { label: "Projekty", name: "Wszystkie projekty", path: "/moduly/projekty/wszystkie" },
  axis: { label: "Oś czasu", path: "/moduly/projekty/os" },
} as const;

// `from` in the address says which list it was opened from
export function ProjectsPage(props: Omit<ComponentProps<typeof ModulePage>, "back">) {
  const { from } = useLocalSearchParams<{ from?: string }>();
  return <ModulePage {...props} back={PLACES[from === "all" || from === "axis" ? from : "home"]} />;
}

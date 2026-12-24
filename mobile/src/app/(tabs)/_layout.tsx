import { Tabs, useIsFocused, useRouter } from "expo-router";

import { TabBar, TABS } from "~/components/tab-bar";
import { ConflictSheet } from "~/screens/changes/conflict-sheet";

export default function TabsLayout() {
  const router = useRouter();
  const isInFront = useIsFocused();
  return (
    <>
    <Tabs
      backBehavior="firstRoute"
      screenOptions={{ headerShown: false, animation: "none" }}
      tabBar={({ state, navigateToTab }) => (
        <TabBar
          active={state.routes[state.index].name}
          onSelect={(name) => {
            // The open tab again: back to its first screen
            if ((name === "nawyki" || name === "dzis" || name === "moduly") && state.routes[state.index].name === name) return router.dismissTo(`/${name}`);
            const route = state.routes.find((r) => r.name === name);
            if (route) navigateToTab(route.key);
          }}
          onAssistant={() => router.navigate("/asystent")}
        />
      )}
    >
      {TABS.map(({ name, label }) => (
        <Tabs.Screen key={name} name={name} options={{ title: label }} />
      ))}
    </Tabs>
    <ConflictSheet isAllowed={isInFront} />
    </>
  );
}

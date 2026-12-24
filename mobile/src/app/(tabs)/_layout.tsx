import { Tabs, useRouter } from "expo-router";

import { TabBar, TABS } from "~/components/tab-bar";

export default function TabsLayout() {
  const router = useRouter();
  return (
    <Tabs
      backBehavior="firstRoute"
      screenOptions={{ headerShown: false, animation: "none" }}
      tabBar={({ state, navigateToTab }) => (
        <TabBar
          active={state.routes[state.index].name}
          onSelect={(name) => {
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
  );
}

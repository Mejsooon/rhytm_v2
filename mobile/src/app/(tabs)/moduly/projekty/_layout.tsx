import { Stack } from "expo-router";

import { ProjectsProvider } from "~/screens/projects/provider";
import { colors } from "~/theme";

export default function ProjectsLayout() {
  return (
    <ProjectsProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </ProjectsProvider>
  );
}

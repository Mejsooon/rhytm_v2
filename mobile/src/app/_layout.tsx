import { GeistMono_400Regular } from "@expo-google-fonts/geist-mono/400Regular";
import { GeistMono_600SemiBold } from "@expo-google-fonts/geist-mono/600SemiBold";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_400Regular_Italic } from "@expo-google-fonts/inter/400Regular_Italic";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { Inter_700Bold_Italic } from "@expo-google-fonts/inter/700Bold_Italic";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { useTooOld } from "~/api/call";
import { startSession, useAccount, watchApp } from "~/auth/session";
import { NetworkBar } from "~/components/network-bar";
import { ToastProvider } from "~/components/toast";
import { watchChanges } from "~/data/changes";
import { watchNetwork } from "~/data/network";
import { watchStartView } from "~/data/start-view";
import { removeOldScreens } from "~/data/screens";
import { watchWorkouts } from "~/data/workouts";
import { InAppNotifications } from "~/push/in-app";
import { watchPush } from "~/push/register";
import { Losses } from "~/screens/changes/losses";
import { ErrorScreen } from "~/screens/help/error";
import { Update } from "~/screens/update";
import { colors } from "~/theme";
import { watchVault } from "~/vault/vault";

SplashScreen.preventAutoHideAsync();

// The bar at the bottom stays, so one can go to another tab
export const unstable_settings = { anchor: "(tabs)", screenErrorBoundary: ErrorScreen };

export default function RootLayout() {
  const [loaded, error] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_400Regular_Italic, Inter_700Bold_Italic, GeistMono_400Regular, GeistMono_600SemiBold });
  // Without the fonts the app still works, with the system ones
  const isDrawable = loaded || error !== null;

  const tooOld = useTooOld();
  const account = useAccount();
  const isOpen = account.status === "in" && account.stage === "active" && account.greeting === null;

  const isReady = isDrawable && account.status !== "loading";

  useEffect(() => {
    void startSession();
    void removeOldScreens();
    const stops = [watchNetwork(), watchChanges(), watchWorkouts(), watchApp(), watchPush(), watchStartView(), watchVault()];
    return () => stops.forEach((stop) => stop());
  }, []);

  useEffect(() => {
    if (isReady) SplashScreen.hide();
  }, [isReady]);

  if (!isReady) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <StatusBar style="dark" />
          <ToastProvider>
            {tooOld ? (
              <Update />
            ) : (
              <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
                <Stack.Protected guard={isOpen}>
                  <Stack.Screen name="(tabs)" />
                  <Stack.Screen name="asystent" options={{ presentation: "transparentModal", animation: "none", contentStyle: { backgroundColor: "transparent" } }} />
                </Stack.Protected>
                <Stack.Protected guard={!isOpen}>
                  <Stack.Screen name="konto" options={{ animation: "fade" }} />
                </Stack.Protected>
                <Stack.Protected guard={__DEV__}>
                  <Stack.Screen name="podglad" />
                </Stack.Protected>
              </Stack>
            )}
            {isOpen && !tooOld && <NetworkBar />}
            {isOpen && !tooOld && <InAppNotifications />}
            <Losses />
          </ToastProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

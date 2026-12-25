import { allowScreenCaptureAsync, disableAppSwitcherProtectionAsync, enableAppSwitcherProtectionAsync, preventScreenCaptureAsync } from "expo-screen-capture";
import { useEffect } from "react";
import { Platform } from "react-native";

const show = (isHidden: boolean) => {
  if (Platform.OS === "ios") return isHidden ? enableAppSwitcherProtectionAsync(1) : disableAppSwitcherProtectionAsync();
  if (Platform.OS === "android") return isHidden ? preventScreenCaptureAsync("vault") : allowScreenCaptureAsync("vault");
};
let screens = 0;

// While a screen of the vault is open, the list of open apps shows no picture of it. Android can only refuse every
// picture, screenshots too.
export function useScreenPrivacy() {
  useEffect(() => {
    if (++screens === 1) show(true)?.catch(() => {});
    return () => {
      if (--screens === 0) show(false)?.catch(() => {});
    };
  }, []);
}

import Constants from "expo-constants";
import * as Device from "expo-device";

export const APP_VERSION = Constants.expoConfig?.version ?? "";
// "iPhone 17 Pro, iOS 26.1"
export const phoneModel = () => [Device.modelName, [Device.osName, Device.osVersion].filter(Boolean).join(" ")].filter(Boolean).join(", ").slice(0, 100);

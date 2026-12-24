require("react-native-reanimated").setUpTests();
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("react-native-keyboard-controller", () => require("react-native-keyboard-controller/jest"));
// It asks for the UI thread, which tests do not have
jest.mock("react-native-gesture-handler/lib/module/handlers/gestures/installUIRuntimeBindings", () => ({ __esModule: true, installUIRuntimeBindings: () => {}, default: () => {} }));
jest.mock("expo-network", () => ({ getNetworkStateAsync: jest.fn(async () => ({ isInternetReachable: true })), addNetworkStateListener: jest.fn(() => ({ remove: () => {} })) }));
jest.mock("expo-notifications", () => ({
  DEFAULT_ACTION_IDENTIFIER: "tap",
  AndroidImportance: { HIGH: 6 },
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: false })),
  setNotificationChannelAsync: jest.fn(async () => null),
  useLastNotificationResponse: jest.fn(() => null),
  clearLastNotificationResponse: jest.fn(),
  dismissNotificationAsync: jest.fn(async () => {}),
}));

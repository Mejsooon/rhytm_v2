require("react-native-reanimated").setUpTests();
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("react-native-keyboard-controller", () => require("react-native-keyboard-controller/jest"));
// It asks for the UI thread, which tests do not have
jest.mock("react-native-gesture-handler/lib/module/handlers/gestures/installUIRuntimeBindings", () => ({ __esModule: true, installUIRuntimeBindings: () => {}, default: () => {} }));
jest.mock("expo-network", () => ({ getNetworkStateAsync: jest.fn(async () => ({ isInternetReachable: true })), addNetworkStateListener: jest.fn(() => ({ remove: () => {} })) }));

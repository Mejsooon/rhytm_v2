require("react-native-reanimated").setUpTests();
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
// It asks for the UI thread, which tests do not have
jest.mock("react-native-gesture-handler/lib/module/handlers/gestures/installUIRuntimeBindings", () => ({ __esModule: true, installUIRuntimeBindings: () => {}, default: () => {} }));

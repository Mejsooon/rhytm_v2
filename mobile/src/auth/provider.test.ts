import { finishWithCode, signInWith } from "./provider";

const mockOpen = jest.fn();
const mockOn = jest.fn(async (_: string) => true);
const mockWithCode = jest.fn(async (_: string): Promise<boolean | null> => true);
const mockWithApple = jest.fn(async (..._: string[]) => true);
const mockApple = jest.fn();
let mockEnvironment = "standalone";
jest.mock("./session", () => ({
  isProviderOn: (provider: string) => mockOn(provider),
  providerPage: async () => "https://auth.test/authorize",
  openWithCode: (code: string) => mockWithCode(code),
  openWithAppleToken: (...args: string[]) => mockWithApple(...args),
}));
jest.mock("expo-web-browser", () => ({ openAuthSessionAsync: (...args: unknown[]) => mockOpen(...args) }));
jest.mock("expo-apple-authentication", () => ({ AppleAuthenticationScope: { EMAIL: 1 }, signInAsync: (input: object) => mockApple(input) }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "nonce", CryptoDigestAlgorithm: {}, digestStringAsync: async (_: string, text: string) => `hash of ${text}` }));
jest.mock("expo-constants", () => ({ __esModule: true, ExecutionEnvironment: { StoreClient: "storeClient" }, default: { get executionEnvironment() { return mockEnvironment; } } }));

beforeEach(() => {
  jest.clearAllMocks();
  mockEnvironment = "standalone";
});

test("the code from the browser is used once, also when Android opens the app with it too", async () => {
  mockOpen.mockResolvedValue({ type: "success", url: "pl.rhytm.app://konto?code=c1" });
  expect(await signInWith("google")).toBeNull();
  expect(await finishWithCode("c1")).toBeNull();
  expect(mockWithCode.mock.calls).toEqual([["c1"]]);
});

test("changing one's mind says nothing, a refusal does", async () => {
  mockOpen.mockResolvedValueOnce({ type: "cancel" });
  expect(await signInWith("google")).toBeNull();
  mockOpen.mockResolvedValueOnce({ type: "success", url: "pl.rhytm.app://konto?error=access_denied" });
  expect(await signInWith("google")).toBeNull();
  mockOpen.mockResolvedValueOnce({ type: "success", url: "pl.rhytm.app://konto?error=server_error" });
  expect(await signInWith("google")).toMatch(/^Nie udało się/);
  mockOpen.mockResolvedValueOnce({ type: "success", url: "pl.rhytm.app://konto?code=c2" });
  mockWithCode.mockResolvedValueOnce(false);
  expect(await signInWith("google")).toMatch(/^Nie udało się/);
});

test("Apple on an iPhone asks the system, and its token is bound to this request", async () => {
  mockApple.mockResolvedValueOnce({ identityToken: "t1" });
  expect(await signInWith("apple")).toBeNull();
  expect(mockApple).toHaveBeenCalledWith(expect.objectContaining({ nonce: "hash of nonce" }));
  expect(mockWithApple).toHaveBeenCalledWith("t1", "nonce");
  expect(mockOpen).not.toHaveBeenCalled();
  mockApple.mockRejectedValueOnce(Object.assign(new Error(), { code: "ERR_REQUEST_CANCELED" }));
  expect(await signInWith("apple")).toBeNull();
});

test("nothing opens where it could not come back, or while the provider is off", async () => {
  mockOn.mockResolvedValueOnce(false);
  expect(await signInWith("apple")).toMatch(/jeszcze nie działa/);
  mockEnvironment = "storeClient";
  expect(await signInWith("google")).toMatch(/tylko w pełnej wersji/);
  expect(mockOpen).not.toHaveBeenCalled();
});

test("a refusal with a reason is not taken for a change of mind, and a second tap waits for the first", async () => {
  mockOpen.mockResolvedValue({ type: "success", url: "pl.rhytm.app://konto?error=access_denied&error_code=user_banned" });
  const [first, second] = await Promise.all([signInWith("google"), signInWith("google")]);
  expect(first).toMatch(/^Nie udało się/);
  expect(second).toBeNull();
  expect(mockOpen).toHaveBeenCalledTimes(1);
});

import { act, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { useScreen } from "./screens";

const mockFiles = new Map<string, string>();
const mockRun = jest.fn();
let mockOwner = "u1";

jest.mock("expo-crypto", () => ({ CryptoDigestAlgorithm: { SHA256: "SHA-256" }, digestStringAsync: async (_: string, text: string) => text }));
jest.mock("expo-router", () => ({ useFocusEffect: (effect: () => void) => jest.requireActual("react").useEffect(effect, [effect]) }));
jest.mock("~/auth/storage", () => ({ storage: { getItem: async (name: string) => mockFiles.get(name) ?? null, setItem: async (name: string, value: string) => void mockFiles.set(name, value) } }));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args), useAccount: () => mockOwner, currentAccount: () => mockOwner, accountOwner: (owner: string) => owner }));
jest.mock("./changes", () => ({ onStale: () => () => {} }));

function Screen() {
  const { data, hasFailed } = useScreen("accountState");
  return <Text>{data ? data.stage : hasFailed ? "failed" : "loading"}</Text>;
}
const reply = (stage: string) => ({ ok: true, result: { stage } });

beforeEach(() => {
  mockFiles.clear();
  mockOwner = "u1";
  mockRun.mockReset();
});

test("opens without the internet with the last copy", async () => {
  mockRun.mockResolvedValueOnce(reply("active"));
  await render(<Screen />);
  expect(await screen.findByText("active")).toBeOnTheScreen();
  await screen.unmount();

  mockRun.mockResolvedValue({ ok: false, code: "offline" });
  await render(<Screen />);
  expect(await screen.findByText("active")).toBeOnTheScreen();
});

test("says that it failed when there is no copy", async () => {
  mockRun.mockResolvedValue({ ok: false, code: "offline" });
  await render(<Screen />);
  expect(await screen.findByText("failed")).toBeOnTheScreen();
});

test("a late answer for the previous account is not shown to the next one, nor saved", async () => {
  let finish!: (value: unknown) => void;
  mockRun.mockReturnValueOnce(new Promise((resolve) => (finish = resolve))).mockReturnValue(new Promise(() => {}));
  await render(<Screen />);
  mockOwner = "u2";
  await screen.rerender(<Screen />);
  await act(async () => finish(reply("active")));
  expect(screen.getByText("loading")).toBeOnTheScreen();
  expect(mockFiles.size).toBe(0);
});

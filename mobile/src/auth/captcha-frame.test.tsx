import { render } from "@testing-library/react-native";

import { CaptchaFrame } from "./captcha-frame";

type Page = { onMessage: (event: object) => void; onShouldStartLoadWithRequest: (request: object) => boolean };
let mockPage: Page;
jest.mock("react-native-webview", () => ({
  WebView: (props: Page) => {
    mockPage = props;
    return null;
  },
}));

test("hears the page of rhytm on both systems, and no one else", async () => {
  const hear = jest.fn();
  await render(<CaptchaFrame uri="https://rhytm-v2.vercel.app/telefon/sprawdzenie" onMessage={hear} onFail={jest.fn()} />);
  const send = (url: string) => mockPage.onMessage({ nativeEvent: { url, data: url } });
  send("https://rhytm-v2.vercel.app");
  send("https://rhytm-v2.vercel.app/telefon/sprawdzenie");
  expect(hear).toHaveBeenCalledTimes(2);
  send("https://challenges.cloudflare.com");
  send("https://rhytm-v2.vercel.app.evil.com/");
  expect(hear).toHaveBeenCalledTimes(2);
  expect(mockPage.onShouldStartLoadWithRequest({ url: "https://evil.com/" })).toBe(false);
});

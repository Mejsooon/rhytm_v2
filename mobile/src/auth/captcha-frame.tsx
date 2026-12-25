import { WebView } from "react-native-webview";

import { ORIGIN } from "~/api/call";

type Props = { uri: string; onMessage: (text: string) => void; onFail: () => void };

// Android names the sender of a message by the origin alone, iOS by the whole address
const isOurs = (url: string) => url === ORIGIN || url.startsWith(`${ORIGIN}/`);

// Only the page of rhytm and Cloudflare's frames in it open here, and only the page is heard
export function CaptchaFrame({ uri, onMessage, onFail }: Props) {
  return (
    <WebView
      source={{ uri }}
      originWhitelist={["*"]}
      onShouldStartLoadWithRequest={({ url }) => isOurs(url) || url.startsWith("https://challenges.cloudflare.com/") || url.startsWith("about:")}
      onMessage={({ nativeEvent }) => {
        if (isOurs(nativeEvent.url)) onMessage(nativeEvent.data);
      }}
      onError={onFail}
      onHttpError={({ nativeEvent }) => {
        if (isOurs(nativeEvent.url)) onFail();
      }}
      setSupportMultipleWindows={false}
      scrollEnabled={false}
      style={{ backgroundColor: "transparent" }}
    />
  );
}

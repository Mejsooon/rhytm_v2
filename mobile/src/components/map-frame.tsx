import { useEffect, useRef } from "react";
import { Linking } from "react-native";
import { WebView } from "react-native-webview";

import { MAP_PATH } from "@/features/phone/map-scene";

import { ORIGIN } from "~/api/call";

// `text`: the scene; `onMessage`: what the page says, "ready" included
export type MapFrameProps = { text: string; onMessage: (text: string) => void; onFail: () => void };

const PAGE = `${ORIGIN}${MAP_PATH}`;
// Android names the sender of a message by the origin alone, iOS by the whole address
const isOurs = (url: string) => url === ORIGIN || url.startsWith(`${ORIGIN}/`);
// Who the map comes from; they open in the browser
const SOURCES = ["https://openfreemap.org/", "https://www.openmaptiles.org/", "https://www.openstreetmap.org/copyright"];

export function MapFrame({ text, onMessage, onFail }: MapFrameProps) {
  const view = useRef<WebView<object>>(null);
  const isReady = useRef(false);
  const draw = () => view.current?.injectJavaScript(`window.dispatchEvent(new MessageEvent("message", { data: ${JSON.stringify(text)} })); true;`);
  useEffect(() => {
    if (isReady.current) draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new scene is sent again
  }, [text]);
  return (
    <WebView
      ref={view}
      source={{ uri: PAGE }}
      originWhitelist={["*"]}
      onShouldStartLoadWithRequest={({ url }) => {
        if (url === PAGE || url.startsWith("about:")) return true;
        if (SOURCES.some((source) => source === url || source === `${url}/`)) void Linking.openURL(url);
        return false;
      }}
      onMessage={({ nativeEvent }) => {
        if (!isOurs(nativeEvent.url)) return;
        // Also after the page was loaded again
        if (nativeEvent.data === '{"type":"ready"}') {
          isReady.current = true;
          draw();
        }
        onMessage(nativeEvent.data);
      }}
      onError={onFail}
      onHttpError={({ nativeEvent }) => {
        if (nativeEvent.url === PAGE) onFail();
      }}
      // The system can close the page to save memory
      onContentProcessDidTerminate={() => view.current?.reload()}
      onRenderProcessGone={onFail}
      setSupportMultipleWindows={false}
      scrollEnabled={false}
      nestedScrollEnabled
      overScrollMode="never"
      style={{ backgroundColor: "transparent" }}
    />
  );
}

import { useImperativeHandle, useRef } from "react";
import { WebView } from "react-native-webview";

import { ORIGIN } from "~/api/call";

// `send` before the page says it is ready goes nowhere
export type PageFrameHandle = { send: (text: string) => void; focus: () => void };
export type PageFrameProps = {
  ref: React.Ref<PageFrameHandle>;
  // A public page of the rhytm server
  path: string;
  // What the page says, "ready" included
  onMessage: (text: string) => void;
  onFail: () => void;
  // Another address the page wants to open
  onLink?: (url: string) => void;
  scrolls?: boolean;
};

// Android names the sender of a message by the origin alone, iOS by the whole address
const isOurs = (url: string) => url === ORIGIN || url.startsWith(`${ORIGIN}/`);

export function PageFrame({ ref, path, onMessage, onFail, onLink, scrolls = false }: PageFrameProps) {
  const view = useRef<WebView<object>>(null);
  const page = `${ORIGIN}${path}`;
  useImperativeHandle(ref, () => ({
    send: (text) => view.current?.injectJavaScript(`window.dispatchEvent(new MessageEvent("message", { data: ${JSON.stringify(text)} })); true;`),
    focus: () => view.current?.requestFocus(),
  }));
  return (
    <WebView
      ref={view}
      source={{ uri: page }}
      originWhitelist={["*"]}
      onShouldStartLoadWithRequest={({ url }) => {
        if (url === page || url.startsWith("about:")) return true;
        onLink?.(url);
        return false;
      }}
      onMessage={({ nativeEvent }) => isOurs(nativeEvent.url) && onMessage(nativeEvent.data)}
      onError={onFail}
      onHttpError={({ nativeEvent }) => {
        if (nativeEvent.url === page) onFail();
      }}
      // The system can close the page to save memory
      onContentProcessDidTerminate={() => view.current?.reload()}
      onRenderProcessGone={onFail}
      setSupportMultipleWindows={false}
      scrollEnabled={scrolls}
      nestedScrollEnabled
      overScrollMode="never"
      // The app draws its own bar over the keyboard and makes the room for it
      hideKeyboardAccessoryView
      keyboardDisplayRequiresUserAction={false}
      automaticallyAdjustContentInsets={false}
      contentInsetAdjustmentBehavior="never"
      style={{ backgroundColor: "transparent" }}
    />
  );
}

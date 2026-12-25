declare global {
  interface Window {
    // Added by the web view of the phone app
    ReactNativeWebView?: { postMessage(message: string): void };
  }
}

export const tellPhone = (message: object) => window.ReactNativeWebView?.postMessage(JSON.stringify(message));

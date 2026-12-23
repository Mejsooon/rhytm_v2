import { isAppUrl } from "./navigation.js";

// `media` lists what is asked for: "audio" is the microphone, "video" the camera
export function mayUse(permission: string, url: string | undefined, media: readonly string[], appOrigin: string): boolean {
  if (!url || !isAppUrl(url, appOrigin)) return false;
  if (permission === "media") return media.length > 0 && media.every((kind) => kind === "audio");
  return permission === "clipboard-sanitized-write";
}

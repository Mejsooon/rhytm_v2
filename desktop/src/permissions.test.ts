import { describe, expect, it } from "vitest";

import { mayUse } from "./permissions";

const APP = "https://rhytm.example";

describe("mayUse", () => {
  it("allows the microphone and writing to the clipboard on the app's pages", () => {
    expect(mayUse("media", `${APP}/rozmowy`, ["audio"], APP)).toBe(true);
    expect(mayUse("clipboard-sanitized-write", `${APP}/hasla`, [], APP)).toBe(true);
  });

  it.each([[["video"]], [["audio", "video"]], [["unknown"]], [[]]])("refuses media of the kinds %j", (media) => {
    expect(mayUse("media", APP, media, APP)).toBe(false);
  });

  it.each(["geolocation", "clipboard-read", "usb", "notifications", "display-capture", "openExternal"])("refuses %s", (permission) => {
    expect(mayUse(permission, APP, [], APP)).toBe(false);
  });

  it("refuses frames of other sites and requests without an address", () => {
    expect(mayUse("media", "https://challenges.cloudflare.com/", ["audio"], APP)).toBe(false);
    expect(mayUse("media", undefined, ["audio"], APP)).toBe(false);
  });
});

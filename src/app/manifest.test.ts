import { describe, expect, it } from "vitest";

import manifest from "./manifest";

describe("PWA manifest", () => {
  const data = manifest();

  it("has the basic app fields", () => {
    expect(data.name).toBe("rhytm");
    expect(data.short_name).toBe("rhytm");
    expect(data.lang).toBe("pl");
    expect(data.start_url).toBe("/dzis");
    expect(data.display).toBe("standalone");
    expect(data.background_color).toBe("#ffffff");
    expect(data.theme_color).toBe("#ffffff");
  });

  it("has three icons, and the maskable one has purpose 'maskable'", () => {
    expect(data.icons).toHaveLength(3);
    expect(data.icons).toEqual([
      { src: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png?v=2", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/maskable-512.png?v=2",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ]);
  });
});

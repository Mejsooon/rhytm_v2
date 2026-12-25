import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MapPage } from "./map-page";
import type { MapScene } from "./map-scene";

const ALFAMA = { lat: 38.711, lon: -9.13 };
const scene: MapScene = {
  type: "map",
  look: "route",
  label: "Mapa trasy",
  fit: [ALFAMA],
  padding: { x: 40, top: 40, bottom: 40 },
  lines: [],
  marks: [{ id: "fado", at: ALFAMA, color: "#c2410c", kind: "place", text: "1", label: "Museu do Fado" }],
  use: "route",
};
const told = vi.fn();
const send = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent("message", { data })));

beforeEach(() => {
  window.ReactNativeWebView = { postMessage: (text) => told(JSON.parse(text)) };
});
afterEach(() => {
  delete window.ReactNativeWebView;
  told.mockClear();
});

describe("the map page of the phone app", () => {
  it("says it is ready, draws what the app sends and tells about a tapped mark", () => {
    render(<MapPage />);
    expect(told).toHaveBeenCalledWith({ type: "ready" });
    send("not a map");
    send(JSON.stringify({ type: "other" }));
    expect(screen.queryByRole("group")).toBeNull();
    send(JSON.stringify(scene));
    fireEvent.click(screen.getByRole("button", { name: "Museu do Fado" }));
    expect(told).toHaveBeenLastCalledWith({ type: "mark", id: "fado" });
  });

  it("tells about a place chosen by a tap only when the app asks for one", () => {
    render(<MapPage />);
    const tap = () => {
      const map = screen.getByRole("group", { name: "Mapa trasy" });
      fireEvent.pointerDown(map, { clientX: 300, clientY: 200 });
      fireEvent.click(map, { clientX: 300, clientY: 200 });
    };
    send(JSON.stringify(scene));
    told.mockClear();
    tap();
    expect(told).not.toHaveBeenCalled();
    send(JSON.stringify({ ...scene, use: "pick" }));
    tap();
    expect(told.mock.calls[0][0]).toMatchObject({ type: "pick" });
    expect(told.mock.calls[0][0].at.lat).toBeCloseTo(ALFAMA.lat, 3);
  });
});

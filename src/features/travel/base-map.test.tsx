import { fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { BaseMap, MapMarker } from "./base-map";
import { KeepPicker } from "./keep-picker";
import { skipPreview } from "./model";
import { schedule, TODAY } from "./test-data";

const ALFAMA = { lat: 38.711, lon: -9.13 };
const mapWith = (onClick: (p: { lat: number; lon: number }) => void, onMarkerClick = () => {}) => (
  <BaseMap style="streets" interactive label="Mapa miejsca" bounds={[[-9.15, 38.7], [-9.11, 38.722]]} onClick={onClick}>
    <MapMarker at={ALFAMA}>
      <button type="button" onClick={onMarkerClick}>Museu do Fado</button>
    </MapMarker>
  </BaseMap>
);

describe("BaseMap without the base layer", () => {
  it("renders on the server and shows markers in the browser", () => {
    expect(renderToString(mapWith(() => {}))).toContain("Mapa miejsca");
    render(mapWith(() => {}));
    expect(screen.getByRole("button", { name: "Museu do Fado" })).toBeVisible();
  });

  it("a click on the map gives the position, a click on a marker and the end of a drag do not", () => {
    const onPick = vi.fn();
    const marker = vi.fn();
    render(mapWith(onPick, marker));
    fireEvent.click(screen.getByRole("button", { name: "Museu do Fado" }));
    expect(marker).toHaveBeenCalledOnce();
    const m = screen.getByRole("group", { name: "Mapa miejsca" });
    fireEvent.pointerDown(m, { clientX: 100, clientY: 100 });
    fireEvent.click(m, { clientX: 160, clientY: 100 });
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.pointerDown(m, { clientX: 300, clientY: 200 });
    fireEvent.click(m, { clientX: 300, clientY: 200 });
    expect(onPick.mock.calls[0][0].lon).toBeCloseTo(-9.13, 3);
    expect(onPick.mock.calls[0][0].lat).toBeCloseTo(38.711, 3);
  });
});

describe("KeepPicker", () => {
  it("adds and removes an activity and keeps names from outside these days", () => {
    const onChange = vi.fn();
    const keep = ["czytanie ", "Basen"];
    render(<KeepPicker preview={skipPreview(schedule(), { from: "2027-04-23", to: "2027-04-27", today: TODAY, keep })} value={keep} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /Zabierz na wyjazd/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /^Czytanie/ }));
    expect(onChange).toHaveBeenLastCalledWith(["Basen"]);
    fireEvent.click(screen.getByRole("checkbox", { name: /^Zakupy/ }));
    expect(onChange).toHaveBeenLastCalledWith([...keep, "Zakupy"]);
  });
});

it("the map attribution lists every author, each with a link", () => {
  render(mapWith(() => {}));
  expect(["OpenFreeMap", "© OpenMapTiles", "© OpenStreetMap"].map((name) => screen.getByRole("link", { name }).getAttribute("href"))).toEqual(["https://openfreemap.org", "https://www.openmaptiles.org/", "https://www.openstreetmap.org/copyright"]);
});

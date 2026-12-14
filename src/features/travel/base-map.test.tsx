import { fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { BaseMap, MapMarker } from "./base-map";
import { KeepPicker } from "./keep-picker";
import { skipPreview } from "./model";
import { schedule, TODAY } from "./test-data";

const ALFAMA = { lat: 38.711, lon: -9.13 };
const mapa = (onClick: (p: { lat: number; lon: number }) => void, klikZnacznika = () => {}) => (
  <BaseMap style="streets" interactive label="Mapa miejsca" bounds={[[-9.15, 38.7], [-9.11, 38.722]]} onClick={onClick}>
    <MapMarker at={ALFAMA}>
      <button type="button" onClick={klikZnacznika}>Museu do Fado</button>
    </MapMarker>
  </BaseMap>
);

describe("BaseMap bez podkładu", () => {
  it("renderuje się na serwerze, a w przeglądarce pokazuje znaczniki", () => {
    expect(renderToString(mapa(() => {}))).toContain("Mapa miejsca");
    render(mapa(() => {}));
    expect(screen.getByRole("button", { name: "Museu do Fado" })).toBeVisible();
  });

  it("klik w mapę podaje położenie, a klik w znacznik i koniec przeciągania nie", () => {
    const wybor = vi.fn();
    const znacznik = vi.fn();
    render(mapa(wybor, znacznik));
    fireEvent.click(screen.getByRole("button", { name: "Museu do Fado" }));
    expect(znacznik).toHaveBeenCalledOnce();
    const m = screen.getByRole("group", { name: "Mapa miejsca" });
    fireEvent.pointerDown(m, { clientX: 100, clientY: 100 });
    fireEvent.click(m, { clientX: 160, clientY: 100 });
    expect(wybor).not.toHaveBeenCalled();
    fireEvent.pointerDown(m, { clientX: 300, clientY: 200 });
    fireEvent.click(m, { clientX: 300, clientY: 200 });
    expect(wybor.mock.calls[0][0].lon).toBeCloseTo(-9.13, 3);
    expect(wybor.mock.calls[0][0].lat).toBeCloseTo(38.711, 3);
  });
});

describe("KeepPicker", () => {
  it("dodaje i zdejmuje zajęcie, a nazwy spoza tych dni zostawia", () => {
    const zmiana = vi.fn();
    const keep = ["czytanie ", "Basen"];
    render(<KeepPicker preview={skipPreview(schedule(), { from: "2027-04-23", to: "2027-04-27", today: TODAY, keep })} value={keep} onChange={zmiana} />);
    fireEvent.click(screen.getByRole("button", { name: /Zabierz na wyjazd/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /^Czytanie/ }));
    expect(zmiana).toHaveBeenLastCalledWith(["Basen"]);
    fireEvent.click(screen.getByRole("checkbox", { name: /^Zakupy/ }));
    expect(zmiana).toHaveBeenLastCalledWith([...keep, "Zakupy"]);
  });
});

it("podpis mapy wymienia wszystkich autorów, każdego z linkiem", () => {
  render(mapa(() => {}));
  expect(["OpenFreeMap", "© OpenMapTiles", "© OpenStreetMap"].map((name) => screen.getByRole("link", { name }).getAttribute("href"))).toEqual(["https://openfreemap.org", "https://www.openmaptiles.org/", "https://www.openstreetmap.org/copyright"]);
});

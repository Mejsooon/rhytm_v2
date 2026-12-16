"use client";

// Własna ikona (`own:<ścieżka>`) z prywatnego bucketu. Wszystkie ikony na ekranie proszą o adresy naraz,
// więc na serwer idzie jedna paczka; adres jest pamiętany przez godzinę, tyle ile żyje podpis.
import { useCallback, useEffect, useSyncExternalStore } from "react";

import { signIcons } from "./icon-actions";

const GODZINA = 3_600_000;
const adresy = new Map<string, { url: string; od: number }>();
const kolejka = new Set<string>();
const wDrodze = new Set<string>();
const sluchacze = new Set<() => void>();

function popros(path: string) {
  const adres = adresy.get(path);
  // 5 minut zapasu: adres nie wygaśnie w trakcie wczytywania
  if (wDrodze.has(path) || (adres && Date.now() - adres.od < GODZINA - 300_000)) return;
  if (!kolejka.size) setTimeout(wyslij, 0);
  kolejka.add(path);
}

async function wyslij() {
  const wszystkie = [...kolejka];
  kolejka.clear();
  for (const path of wszystkie) wDrodze.add(path);
  for (let i = 0; i < wszystkie.length; i += 200) {
    const wynik = await signIcons(wszystkie.slice(i, i + 200)).catch(() => null);
    const od = Date.now();
    if (wynik?.ok) for (const [path, url] of Object.entries(wynik.urls)) adresy.set(path, { url, od });
  }
  for (const path of wszystkie) wDrodze.delete(path);
  for (const odswiez of sluchacze) odswiez();
}

function sluchaj(odswiez: () => void) {
  sluchacze.add(odswiez);
  return () => void sluchacze.delete(odswiez);
}

export function OwnIcon({ path, size }: { path: string; size: number }) {
  const url = useSyncExternalStore(sluchaj, useCallback(() => adresy.get(path)?.url, [path]), () => undefined);
  useEffect(() => popros(path), [path]);

  // Do czasu adresu puste miejsce: rozmiar trzyma ramka w PageIcon
  if (!url) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- podpisany adres z prywatnego bucketu
    <img
      src={url}
      alt=""
      width={size}
      height={size}
      draggable={false}
      className="block object-contain"
      style={{ width: size, height: size, borderRadius: size / 6 }}
      onError={() => {
        const adres = adresy.get(path);
        // Wygasły podpis: nowy adres. Świeży adres z błędem to brak pliku albo sieci, więc bez pętli
        if (adres?.url !== url || Date.now() - adres.od < 10_000) return;
        adresy.delete(path);
        popros(path);
      }}
    />
  );
}

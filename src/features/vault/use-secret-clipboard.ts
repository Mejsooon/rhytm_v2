"use client";

// Kopiowanie sekretu do schowka z czyszczeniem po 30 s, przy blokadzie sejfu i przy wyjściu z ekranu
import { useLayoutEffect, useRef } from "react";
import { toast } from "sonner";

import { SCHOWEK_MS } from "./clipboard-timeout";
import { useVault } from "./vault-provider";

const NIE_SKOPIOWANO = "Nie udało się skopiować.";

// `read` daje tekst dopiero na żądanie: null = porzucono po cichu, wyjątek = nie da się odczytać.
// `done` to dopełnienie „Skopiowano …”. Wynik true = tekst jest w schowku.
// `komunikat` pokazuje ekran, bo tekst może mieć nazwę wpisu, która po blokadzie musi zniknąć.
export function useSecretClipboard(komunikat: (tekst: string) => void): (read: () => Promise<string | null>, done: string) => Promise<boolean> {
  const { status, settings } = useVault();
  // Sejf odblokowany i ekran widoczny; czytane po await
  const otwarty = useRef(false);
  // Plan czyszczenia nie trzyma skopiowanego tekstu
  const schowekRef = useRef<{ timer: ReturnType<typeof setTimeout>; wyczysc: (poCzasie?: boolean) => void } | null>(null);
  const ostatnie = useRef(0);

  // Sprzątanie działa przy blokadzie, odmontowaniu i schowaniu ekranu w <Activity>. Nowy numer porzuca też kopiowanie
  // w toku, żeby nie skończyło się po powrocie na ekran.
  useLayoutEffect(() => {
    if (status !== "odblokowany") return;
    otwarty.current = true;
    return () => {
      otwarty.current = false;
      ostatnie.current += 1;
      schowekRef.current?.wyczysc();
    };
  }, [status]);

  // Schowek da się zapisać tylko z fokusem, więc bez fokusu czekamy jednorazowo na powrót do karty.
  // Nie sprawdzamy, co w nim jest (readText wymaga uprawnienia), więc czyszczenie nadpisuje go bezwarunkowo.
  // false = sejf zablokował się albo ekran zniknął w trakcie zapisu do schowka (czyścimy od razu).
  function zaplanujSchowek(): boolean {
    if (schowekRef.current) clearTimeout(schowekRef.current.timer);
    // „Czyść schowek” wyłączone: nic nie planujemy (po blokadzie w trakcie kopiowania czyścimy mimo to)
    if (!settings.clearClipboard && otwarty.current) {
      schowekRef.current = null;
      return true;
    }
    const plan = {
      timer: setTimeout(() => plan.wyczysc(true), SCHOWEK_MS),
      wyczysc: (poCzasie = false) => {
        clearTimeout(plan.timer);
        if (schowekRef.current === plan) schowekRef.current = null;
        const pusty = async () => {
          try {
            await navigator.clipboard.writeText("");
            if (poCzasie) toast("Schowek wyczyszczony");
          } catch {
            // Schowek niedostępny: nic więcej nie zrobimy
          }
        };
        if (document.hasFocus()) void pusty();
        else window.addEventListener("focus", () => void pusty(), { once: true });
      },
    };
    schowekRef.current = plan;
    if (!otwarty.current) plan.wyczysc();
    return otwarty.current;
  }

  return async (read, done) => {
    const nr = ++ostatnie.current;
    // Nowsze kopiowanie wygrywa, także gdy starsze odszyfrowuje się dłużej
    const aktualne = () => nr === ostatnie.current && otwarty.current;
    try {
      const tekst = await read();
      if (tekst === null || !aktualne()) return false;
      await navigator.clipboard.writeText(tekst);
    } catch {
      if (aktualne()) toast.error(NIE_SKOPIOWANO);
      return false;
    }
    if (!zaplanujSchowek()) return false;
    komunikat(`Skopiowano ${done}${settings.clearClipboard ? " · schowek wyczyścimy za 30 s" : ""}`);
    return true;
  };
}

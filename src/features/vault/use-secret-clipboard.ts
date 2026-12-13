"use client";

// Kopiowanie sekretu do schowka z czyszczeniem po 30 s, przy blokadzie sejfu i przy wyjściu z ekranu
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { SCHOWEK_MS } from "./clipboard-timeout";
import { useVault } from "./vault-provider";

const NIE_SKOPIOWANO = "Nie udało się skopiować.";

// `read` daje tekst dopiero na żądanie: null = porzucono po cichu, wyjątek = nie da się odczytać.
// `done` to dopełnienie „Skopiowano …”. Wynik true = tekst jest w schowku.
export function useSecretClipboard(): (read: () => Promise<string | null>, done: string) => Promise<boolean> {
  const { status, settings } = useVault();
  // Status widziany po await
  const statusRef = useRef(status);
  // Plan czyszczenia nie trzyma skopiowanego tekstu
  const schowekRef = useRef<{ timer: ReturnType<typeof setTimeout>; wyczysc: (poCzasie?: boolean) => void } | null>(null);
  const zamontowany = useRef(true);
  const ostatnie = useRef(0);

  useEffect(() => {
    statusRef.current = status;
    if (status !== "odblokowany") schowekRef.current?.wyczysc();
  }, [status]);
  useEffect(() => {
    const plan = schowekRef;
    zamontowany.current = true;
    return () => {
      zamontowany.current = false;
      plan.current?.wyczysc();
    };
  }, []);

  // Schowek da się zapisać tylko z fokusem, więc bez fokusu czekamy jednorazowo na powrót do karty.
  // Nie sprawdzamy, co w nim jest (readText wymaga uprawnienia), więc czyszczenie nadpisuje go bezwarunkowo.
  // false = sejf zablokował się albo ekran zniknął w trakcie zapisu do schowka (czyścimy od razu).
  function zaplanujSchowek(): boolean {
    if (schowekRef.current) clearTimeout(schowekRef.current.timer);
    const otwarty = statusRef.current === "odblokowany" && zamontowany.current;
    // „Czyść schowek” wyłączone: nic nie planujemy (po blokadzie w trakcie kopiowania czyścimy mimo to)
    if (!settings.clearClipboard && otwarty) {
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
    if (!otwarty) plan.wyczysc();
    return otwarty;
  }

  return async (read, done) => {
    const nr = ++ostatnie.current;
    // Nowsze kopiowanie wygrywa, także gdy starsze odszyfrowuje się dłużej
    const aktualne = () => nr === ostatnie.current && statusRef.current === "odblokowany" && zamontowany.current;
    try {
      const tekst = await read();
      if (tekst === null || !aktualne()) return false;
      await navigator.clipboard.writeText(tekst);
    } catch {
      if (aktualne()) toast.error(NIE_SKOPIOWANO);
      return false;
    }
    if (!zaplanujSchowek()) return false;
    toast(`Skopiowano ${done}${settings.clearClipboard ? " · schowek wyczyścimy za 30 s" : ""}`);
    return true;
  };
}

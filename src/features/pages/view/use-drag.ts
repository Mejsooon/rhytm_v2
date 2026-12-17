// Przeciąganie wskaźnikiem w bazie danych: kolejność i szerokość kolumn, karty Tablicy. Zdarzenia `drag` przeglądarki odpadają,
// bo baza stoi w edytorze, który przeciąga nimi całe bloki.
import { useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";

type Ruch = {
  cursor: string;
  // Krótszy ruch to zwykły klik
  threshold: number;
  // Przy krawędzi ten element jedzie dalej, także gdy mysz stoi
  scroll?: HTMLElement | null;
  onMove: (x: number, y: number) => void;
  // Tylko po ruchu dłuższym niż próg; cancelled: Esc albo wyjście z ekranu
  onEnd: (cancelled: boolean) => void;
};

export function useDrag() {
  const przerwij = useRef<(() => void) | null>(null);
  const upuszczono = useRef(0);
  useLayoutEffect(() => () => przerwij.current?.(), []);

  // Klik zaraz po upuszczeniu kończy ruch, a nie wybiera
  const justDropped = () => Date.now() - upuszczono.current < 250;

  function start(e: ReactPointerEvent, { cursor, threshold, scroll, onMove, onEnd }: Ruch) {
    if (e.button !== 0) return;
    const { clientX: x0, clientY: y0 } = e;
    let x = x0;
    let y = y0;
    let ruszyl = false;
    let klatka = 0;
    const nasluch = new AbortController();
    const { signal } = nasluch;
    const zakoncz = (anulowane: boolean) => {
      nasluch.abort();
      cancelAnimationFrame(klatka);
      przerwij.current = null;
      if (!ruszyl) return;
      document.body.style.cursor = "";
      upuszczono.current = Date.now();
      onEnd(anulowane);
    };
    const przewijaj = () => {
      if (!scroll) return;
      const ramka = scroll.getBoundingClientRect();
      const bylo = scroll.scrollLeft;
      if (x > ramka.right - 40) scroll.scrollLeft += 12;
      if (x < ramka.left + 40) scroll.scrollLeft -= 12;
      if (scroll.scrollLeft !== bylo) onMove(x, y);
      klatka = requestAnimationFrame(przewijaj);
    };
    window.addEventListener(
      "pointermove",
      (m) => {
        x = m.clientX;
        y = m.clientY;
        if (!ruszyl) {
          if (Math.hypot(x - x0, y - y0) < threshold) return;
          ruszyl = true;
          document.body.style.cursor = cursor;
          przewijaj();
        }
        onMove(x, y);
      },
      { signal },
    );
    window.addEventListener("pointerup", () => zakoncz(false), { signal });
    window.addEventListener("pointercancel", () => zakoncz(true), { signal });
    // Esc przerywa sam ruch: nie zamyka panelu ani nie odznacza wierszy
    window.addEventListener(
      "keydown",
      (k) => {
        if (k.key !== "Escape") return;
        k.preventDefault();
        k.stopPropagation();
        zakoncz(true);
        // Puszczenie przycisku myszy da jeszcze klik
        upuszczono.current = Infinity;
        window.addEventListener("pointerup", () => (upuszczono.current = Date.now()), { once: true });
      },
      { signal, capture: true },
    );
    przerwij.current = () => zakoncz(true);
  }
  return { start, justDropped };
}

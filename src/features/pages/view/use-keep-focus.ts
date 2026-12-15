"use client";

// Fokus nie ginie na stronie (jedna zasada dla całego ekranu). Gdy element z fokusem znika, fokus przechodzi na to, co stoi
// na jego miejscu: następnego sąsiada, a bez niego poprzedniego. W sąsiedzie pierwszeństwo ma kontrolka z [data-fokus].
// Okienko nie ma sąsiadów, więc liczy się element, z którego je otwarto, a panel wiersza ([data-panel]) zastępuje swój wiersz
// ([data-wiersz]). Gdy nic nie zostało, fokus bierze `zapas`.
import { useEffect, type RefObject } from "react";

type Miejsce = { rodzic: Node; przed: Node | null };
const KONTROLKA = "a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex='0']";
// Obszar, który sam przyjmuje fokus: panel tabeli, okienko
const OBSZAR = "[tabindex='-1']:not(a, button, input, textarea, [aria-hidden=true])";

const wskazana = (e: Element) => (e.matches(OBSZAR) ? e : e.querySelector("[data-fokus]"));
const kontrolki = (e: Element) => [...(e.matches(KONTROLKA) ? [e] : []), ...e.querySelectorAll(KONTROLKA)];
const pierwszy = (elementy: Element[], f: (e: Element) => Element | null | undefined) => {
  for (const e of elementy) {
    const cel = f(e);
    if (cel) return cel as HTMLElement;
  }
  return null;
};

export function useKeepFocus(ekran: RefObject<HTMLElement | null>, zapas: RefObject<HTMLElement | null>) {
  useEffect(() => {
    // Ostatnie elementy z fokusem, najnowszy na końcu
    let historia: HTMLElement[] = [];
    // Gdzie stało to, co zniknęło
    const miejsca = new WeakMap<Node, Miejsce>();
    let usuniete: Node[] = [];
    let klik = false;
    let zegar: ReturnType<typeof setTimeout> | undefined;

    const wszedl = (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      const nasz = ekran.current?.contains(el) || el.closest("[role=dialog], [role=alertdialog], [role=menu], [role=listbox]");
      historia = nasz ? [...historia.filter((x) => x !== el).slice(-9), el] : [];
    };
    // Klik w puste miejsce sam zdejmuje fokus: tak ma być
    const wyszedl = (e: FocusEvent) => {
      if (klik && !e.relatedTarget) historia = [];
    };
    const wcisniety = () => {
      klik = true;
      setTimeout(puszczony);
    };
    const puszczony = () => {
      klik = false;
    };

    function sasiad(el: Node): HTMLElement | null {
      let m = miejsca.get(el.getRootNode());
      while (m) {
        const { rodzic } = m;
        if (!rodzic.isConnected) {
          m = miejsca.get(rodzic.getRootNode());
          continue;
        }
        if (rodzic === ekran.current || rodzic === document.body) return null;
        let { przed } = m;
        while (przed && przed.parentNode !== rodzic) przed = miejsca.get(przed)?.przed ?? null;
        const wezly = [...rodzic.childNodes];
        const od = przed ? wezly.indexOf(przed as ChildNode) + 1 : 0;
        const elementy = (lista: Node[]) => lista.filter((x) => x instanceof Element);
        const dalej = elementy(wezly.slice(od));
        const wczesniej = elementy(wezly.slice(0, od)).reverse();
        const cel = pierwszy(dalej, wskazana) ?? pierwszy(wczesniej, wskazana) ?? pierwszy(dalej, (e) => kontrolki(e)[0]) ?? pierwszy(wczesniej, (e) => kontrolki(e).at(-1));
        if (cel) return cel;
        if ((rodzic as Element).matches(OBSZAR)) return rodzic as HTMLElement;
        m = rodzic.parentNode ? { rodzic: rodzic.parentNode, przed: rodzic.previousSibling } : undefined;
      }
      return null;
    }

    function oddaj() {
      for (const el of [...historia].reverse()) {
        if (document.activeElement !== document.body) return;
        const id = el.closest<HTMLElement>("[data-panel]")?.dataset.panel;
        const wiersz = id && (ekran.current?.querySelector(`[data-wiersz="${id}"]`) ?? usuniete.find((x) => x instanceof HTMLElement && x.dataset.wiersz === id));
        const cel = el.isConnected ? el : !wiersz ? sasiad(el) : wiersz.isConnected ? (wskazana(wiersz as Element) as HTMLElement | null) : sasiad(wiersz);
        cel?.focus({ preventScroll: true });
      }
      if (document.activeElement === document.body) zapas.current?.focus({ preventScroll: true });
    }

    const straz = new MutationObserver((zmiany) => {
      const znikly: Node[] = [];
      for (const z of zmiany) {
        for (const n of z.removedNodes) {
          miejsca.set(n, { rodzic: z.target, przed: z.previousSibling });
          znikly.push(n);
        }
      }
      const ostatni = historia.at(-1);
      // Przesunięty element też traci fokus, choć dalej jest na ekranie
      if (!ostatni || document.activeElement !== document.body || !znikly.some((n) => n.contains(ostatni))) return;
      if (klik) {
        historia = [];
        return;
      }
      usuniete = znikly;
      // Po Radiksie, który przy zamknięciu okienka sam oddaje fokus przyciskowi
      clearTimeout(zegar);
      zegar = setTimeout(oddaj);
    });

    straz.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("focusin", wszedl);
    document.addEventListener("focusout", wyszedl);
    document.addEventListener("pointerdown", wcisniety, true);
    document.addEventListener("pointerup", puszczony, true);
    return () => {
      straz.disconnect();
      clearTimeout(zegar);
      document.removeEventListener("focusin", wszedl);
      document.removeEventListener("focusout", wyszedl);
      document.removeEventListener("pointerdown", wcisniety, true);
      document.removeEventListener("pointerup", puszczony, true);
    };
  }, [ekran, zapas]);
}

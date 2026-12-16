// Miejsce okienek edytora jak w makiecie CMEditor. `fn` to funkcja pozycji z Floating UI, którego używa BlockNote.
import type { ComponentProps } from "react";
import type { SideMenuController, SuggestionMenuController } from "@blocknote/react";

type Options = NonNullable<ComponentProps<typeof SideMenuController>["floatingUIOptions"]>;

// Okienka znikają od razu, bez wygaszania
const OD_RAZU: Options = { useTransitionStatusProps: { duration: 0 }, useTransitionStylesProps: { duration: 0 } };

// Menu „/” pod kursorem, a gdy na dole ciasno, to nad nim; pasek formatowania odwrotnie. Zawsze w oknie.
const przyTekscie = (nad: boolean): Options => ({
  ...OD_RAZU,
  useFloatingOptions: {
    middleware: [
      {
        name: "strony",
        fn({ rects: { reference: r, floating: f }, elements }) {
          const okno = elements.reference.getBoundingClientRect();
          const podSpodem = innerHeight - okno.bottom;
          const wyzej = nad ? okno.top - f.height - 6 > 8 : podSpodem < 350 && okno.top > podSpodem;
          // Nie wystaje w lewo poza treść
          const tresc = elements.floating.closest(".dx")?.getBoundingClientRect().left ?? 8;
          const lewo = Math.min(Math.max(tresc, okno.left - (nad ? 0 : 8)), innerWidth - f.width - 8);
          return { x: r.x + lewo - okno.left, y: wyzej ? r.y - f.height - 6 : r.y + r.height + 6 };
        },
      },
    ],
  },
});
export const TOOLBAR_OPTIONS = przyTekscie(true);
export const SLASH_OPTIONS = przyTekscie(false);

// Uchwyt na lewym marginesie, równo z pierwszą linią bloku
const ODSTEP: Record<string, number> = { "1": 8, "2": 6, "3": 3 };
export const HANDLE_OPTIONS: Options = {
  ...OD_RAZU,
  useFloatingOptions: {
    middleware: [
      {
        name: "strony",
        fn({ x, rects, elements: { reference } }) {
          const blok = reference instanceof Element ? reference : reference.contextElement;
          const tresc = blok?.querySelector<HTMLElement>(".bn-block-content");
          const gora = blok && tresc ? tresc.getBoundingClientRect().top - blok.getBoundingClientRect().top : 0;
          const { contentType, level = "1" } = tresc?.dataset ?? {};
          return { x: x - 6, y: rects.reference.y + gora + (contentType === "database" ? 4 : contentType === "heading" ? ODSTEP[level] : 3) };
        },
      },
    ],
  },
};

// Menu „/” otwiera się na początku linii albo po odstępie
export const afterSpace: NonNullable<ComponentProps<typeof SuggestionMenuController>["shouldOpen"]> = ({ selection: { $from } }) =>
  $from.parentOffset === 0 || /\s/.test($from.parent.textBetween($from.parentOffset - 1, $from.parentOffset, " ", " "));

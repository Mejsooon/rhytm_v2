// `fn` is a positioning function of Floating UI, which BlockNote uses.
import type { ComponentProps } from "react";
import type { SideMenuController, SuggestionMenuController } from "@blocknote/react";

type Options = NonNullable<ComponentProps<typeof SideMenuController>["floatingUIOptions"]>;

// Popovers disappear at once, without fading
const INSTANT: Options = { useTransitionStatusProps: { duration: 0 }, useTransitionStylesProps: { duration: 0 } };

// The slash menu opens below the cursor, or above it when there is little room; the toolbar the other way round. Always
// inside the window.
const nearText = (above: boolean): Options => ({
  ...INSTANT,
  useFloatingOptions: {
    middleware: [
      {
        name: "pages",
        fn({ rects: { reference: r, floating: f }, elements }) {
          const rect = elements.reference.getBoundingClientRect();
          const spaceBelow = innerHeight - rect.bottom;
          const placeAbove = above ? rect.top - f.height - 6 > 8 : spaceBelow < 350 && rect.top > spaceBelow;
          // Does not reach left beyond the content
          const contentLeft = elements.floating.closest(".dx")?.getBoundingClientRect().left ?? 8;
          const left = Math.min(Math.max(contentLeft, rect.left - (above ? 0 : 8)), innerWidth - f.width - 8);
          return { x: r.x + left - rect.left, y: placeAbove ? r.y - f.height - 6 : r.y + r.height + 6 };
        },
      },
    ],
  },
});
export const TOOLBAR_OPTIONS = nearText(true);
export const SLASH_OPTIONS = nearText(false);

// The handle sits on the left margin, level with the first line of the block
const HANDLE_OFFSET: Record<string, number> = { "1": 8, "2": 6, "3": 3 };
export const HANDLE_OPTIONS: Options = {
  ...INSTANT,
  useFloatingOptions: {
    middleware: [
      {
        name: "pages",
        fn({ x, rects, elements: { reference } }) {
          const block = reference instanceof Element ? reference : reference.contextElement;
          const content = block?.querySelector<HTMLElement>(".bn-block-content");
          const top = block && content ? content.getBoundingClientRect().top - block.getBoundingClientRect().top : 0;
          const { contentType, level = "1" } = content?.dataset ?? {};
          return { x: x - 6, y: rects.reference.y + top + (contentType === "database" ? 4 : contentType === "heading" ? HANDLE_OFFSET[level] : 3) };
        },
      },
    ],
  },
};

// The slash menu opens at the start of a line or after a space
export const afterSpace: NonNullable<ComponentProps<typeof SuggestionMenuController>["shouldOpen"]> = ({ selection: { $from } }) =>
  $from.parentOffset === 0 || /\s/.test($from.parent.textBetween($from.parentOffset - 1, $from.parentOffset, " ", " "));

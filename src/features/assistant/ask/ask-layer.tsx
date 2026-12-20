"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AskBubble, AskSession, type AskData, type Box, type Opened } from "./ask-bubble";
import { describePlace, isAskable, pickPlace } from "./pick-place";

type Hover = { el: Element; box: Box; label: string };

const LATE_MS = 700;
const boxOf = (el: Element): Box => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};
// The switch of the screen on view; <Activity> hides the others with display: none
const focusSwitch = () =>
  Array.from(document.querySelectorAll<HTMLElement>("[data-ask-switch]"))
    .find((el) => !el.closest('[style*="display: none"]'))
    ?.focus();
// Their own Esc closes them
const OTHER_LAYER = "[role=menu], [role=listbox], [role=alertdialog], [role=dialog]:not([data-ask-ui])";
const isShown = (el: Element) => el.isConnected && el.getBoundingClientRect().height > 8;
const keyOf = (el: Element) => {
  const { module, label, ref } = describePlace(el);
  return `${module}|${ref ?? label}`;
};
// After a refresh the place can be another element with the same name
const findAgain = ({ el, key }: Opened) =>
  isShown(el) ? el : (Array.from(document.querySelectorAll("main [data-ask], main tbody tr, main li")).find((x) => isShown(x) && keyOf(x) === key) ?? null);

async function fetchData(): Promise<AskData | "failed"> {
  try {
    const response = await fetch("/api/rozmowy");
    return response.ok ? ((await response.json()) as AskData) : "failed";
  } catch {
    return "failed";
  }
}

function Outline({ box, label, pinned, row }: { box: Box; label?: string; pinned?: boolean; row: boolean }) {
  return (
    <div
      aria-hidden="true"
      style={{ left: Math.round(box.x), top: Math.round(box.y), width: Math.round(box.w), height: Math.round(box.h) }}
      className={cn(
        "pointer-events-none fixed z-[70] transition-[top,left,width,height] duration-[120ms] motion-reduce:transition-none",
        row ? "rounded-md" : "rounded-xl",
        pinned ? "shadow-[0_0_0_2px_rgba(63,115,80,.55)]" : "shadow-[0_0_0_2px_#3f7350,0_0_0_6px_rgba(63,115,80,.14)]",
      )}
    >
      {label && (
        <span
          className={cn(
            "absolute -left-0.5 inline-flex h-[22px] items-center gap-1.5 bg-brand px-2 text-xs font-medium whitespace-nowrap text-white",
            // Near the top edge the label goes below
            box.y < 40 ? "-bottom-[26px] rounded-[0_5px_5px_5px]" : "-top-[26px] rounded-[5px_5px_5px_0]",
          )}
        >
          {`Zapytaj o: ${label}`}
        </span>
      )}
    </div>
  );
}

// While the mode is on: the outline under the pointer, the bar and the bubble at the clicked place. Clicks inside
// main open the bubble instead of doing their own thing.
export function AskLayer({ onEnd }: { onEnd: () => void }) {
  const [hover, setHover] = useState<Hover | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [data, setData] = useState<AskData | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const isOpen = opened !== null;

  useEffect(() => {
    let live = true;
    void fetchData().then((loaded) => live && setData(loaded));
    return () => {
      live = false;
    };
  }, [attempt]);

  // Also when <Activity> hides the screen, so nothing of the mode stays behind
  useLayoutEffect(() => {
    document.body.classList.add("ak-on");
    // The browser's own tooltips too
    for (const el of document.querySelectorAll("main [title]")) {
      if (el.closest("[data-ask-keep]")) continue;
      el.setAttribute("data-ask-title", el.getAttribute("title")!);
      el.removeAttribute("title");
    }
    return () => {
      document.body.classList.remove("ak-on");
      for (const el of document.querySelectorAll("main [data-ask-title]")) {
        el.setAttribute("title", el.getAttribute("data-ask-title")!);
        el.removeAttribute("data-ask-title");
      }
    };
  }, []);

  // anchor: where the bubble stands; after a change on the screen only the outline follows, so the bubble does not jump
  const follow = useCallback((withBubble: boolean) => {
    setOpened((current) => {
      if (!current) return current;
      const el = findAgain(current);
      if (!el) return { ...current, pin: null };
      const box = boxOf(el);
      return { ...current, el, pin: box, anchor: withBubble ? box : current.anchor };
    });
  }, []);
  const lateFollow = useRef<ReturnType<typeof setTimeout>>(undefined);
  const afterChange = useCallback(() => {
    clearTimeout(lateFollow.current);
    lateFollow.current = setTimeout(() => follow(false), LATE_MS);
  }, [follow]);
  useEffect(() => () => clearTimeout(lateFollow.current), []);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const el = e.target instanceof Element ? pickPlace(e.target) : null;
      setHover((current) => (current?.el === el ? current : el ? { el, box: boxOf(el), label: describePlace(el).label } : null));
    };
    const onClick = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || !isAskable(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      const el = pickPlace(e.target);
      if (!el) return;
      const { kind, ...about } = describePlace(el);
      const box = boxOf(el);
      setHover(null);
      setOpened({ el, kind, about, key: keyOf(el), pin: box, anchor: box });
    };
    // Presses and drags (the calendar grid) must not start either
    const onPress = (e: Event) => {
      if (!(e.target instanceof Element) || !isAskable(e.target)) return;
      if (e.type !== "pointermove") e.preventDefault();
      e.stopPropagation();
    };
    const onScroll = () => {
      setHover(null);
      follow(true);
    };
    const pressEvents = ["pointerdown", "mousedown", "pointerup", "mouseup", "dblclick", "pointermove"];
    document.addEventListener("mousemove", onMove, true);
    document.addEventListener("click", onClick, true);
    for (const type of pressEvents) document.addEventListener(type, onPress, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("mousemove", onMove, true);
      document.removeEventListener("click", onClick, true);
      for (const type of pressEvents) document.removeEventListener(type, onPress, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [follow]);

  // Esc closes the bubble first, then the mode
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || (e.target instanceof Element && e.target.closest(OTHER_LAYER))) return;
      e.preventDefault();
      e.stopPropagation();
      if (isOpen) setOpened(null);
      else onEnd();
      focusSwitch();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [isOpen, onEnd]);

  const close = () => {
    setOpened(null);
    focusSwitch();
  };
  const shownHover = hover && hover.el !== opened?.el ? hover : null;
  const isRow = (kind: string) => kind !== "section";
  return (
    <>
      {opened?.pin && <Outline box={opened.pin} pinned row={isRow(opened.kind)} />}
      {shownHover && <Outline box={shownHover.box} label={shownHover.label} row={!shownHover.el.matches("section")} />}
      {data && data !== "failed" && <AskSession data={data} opened={opened} onClose={close} onChange={afterChange} />}
      {opened ? (
        data && data !== "failed" ? null : (
          <AskBubble opened={opened} conversationId={null} onClose={close}>
            <div className="flex flex-col items-start gap-3 p-3.5 text-sm text-muted-foreground">
              {data === "failed" ? (
                <>
                  <p role="alert" className="m-0">
                    Nie udało się wczytać asystenta.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setData(null);
                      setAttempt((n) => n + 1);
                    }}
                  >
                    Spróbuj ponownie
                  </Button>
                </>
              ) : (
                <p role="status" className="m-0">
                  Wczytuję…
                </p>
              )}
            </div>
          </AskBubble>
        )
      ) : (
        <div
          role="status"
          data-ask-ui=""
          className="fixed bottom-5 left-1/2 z-[71] flex h-10 -translate-x-1/2 animate-[ask-bar-up_.25s_cubic-bezier(.16,1,.3,1)_both] items-center gap-2.5 rounded-lg bg-[#18181b] py-0 pr-1.5 pl-3.5 text-[13px] whitespace-nowrap text-[#fafafa] shadow-[0_12px_30px_rgba(0,0,0,.25)] motion-reduce:animate-none"
        >
          <i aria-hidden="true" className="size-2 rounded-[2px] bg-[#7fbf94]" />
          Kliknij to, o co chcesz zapytać
          <span className="font-mono text-[11px] text-[#a1a1aa]">Esc kończy</span>
          <button
            type="button"
            onClick={() => {
              onEnd();
              focusSwitch();
            }}
            className="h-7 cursor-pointer rounded-md border-0 bg-white/12 px-2.5 text-[#fafafa] outline-none hover:bg-white/20 focus-visible:shadow-focus"
          >
            Zakończ
          </button>
        </div>
      )}
    </>
  );
}

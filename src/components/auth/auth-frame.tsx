"use client";

// The frame lives in layout.tsx, so the canvas survives moving between screens and the blocks animate from one scene to
// the next.
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";

import { RhytmLogo } from "@/components/brand/rhytm-logo";
import { Button } from "@/components/ui/button";
import { SignOutForm } from "@/features/auth/sign-out-form";
import { defaultScene, type AuthScene } from "./scenes";
import { WeekScene } from "./week-scene";

const SetScene = React.createContext<(scene: AuthScene | null) => void>(() => {});

// Next may only hide the route instead of unmounting it, so leaving resets the scene as well
export function useAuthScene(scene: AuthScene) {
  const set = React.useContext(SetScene);
  const key = JSON.stringify(scene);
  React.useLayoutEffect(() => {
    set(JSON.parse(key) as AuthScene);
    return () => set(null);
  }, [set, key]);
}

// Empty on the server so that the HTML matches
const noChanges = () => () => {};
function localZone() {
  const now = new Date();
  const city = Intl.DateTimeFormat().resolvedOptions().timeZone?.split("/").pop()?.replace(/_/g, " ");
  const minutes = -now.getTimezoneOffset();
  const h = Math.trunc(Math.abs(minutes) / 60);
  const m = Math.abs(minutes) % 60;
  const utc = `UTC${minutes < 0 ? "−" : "+"}${h}${m ? `:${String(m).padStart(2, "0")}` : ""}`;
  return [city === "Warsaw" ? "Warszawa" : city, utc].filter(Boolean).join(" · ");
}

// Hard-coded: the current date is not allowed in a prerendered frame (cacheComponents)
const YEAR = 2026;

const ACTION = "h-8 px-3 text-[13.5px] hover:bg-black/[.04]";

export function AuthFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [ownScene, setOwnScene] = React.useState<AuthScene | null>(null);
  const scene = ownScene ?? defaultScene(pathname);
  const here = React.useSyncExternalStore(noChanges, localZone, () => "");

  return (
    <SetScene.Provider value={setOwnScene}>
      <div
        data-account=""
        className="grid h-dvh min-h-[760px] w-full flex-none grid-cols-[600px_minmax(0,1fr)] overflow-hidden bg-white text-sm leading-5 text-foreground max-[1100px]:grid-cols-1"
      >
        <div className="flex min-h-0 min-w-0 flex-col border-r border-black/[.07] px-10 pt-6 pb-5">
          <header className="flex h-9 flex-none items-center justify-between">
            <RhytmLogo size={26} withWordmark />
            {pathname === "/konto-usuniete" ? (
              <SignOutForm>
                <Button type="submit" variant="ghost" className={ACTION}>
                  Wyloguj się
                </Button>
              </SignOutForm>
            ) : (
              <Button asChild variant="ghost" className={ACTION}>
                {pathname === "/logowanie" ? <Link href="/rejestracja">Załóż konto</Link> : <Link href="/logowanie">Zaloguj się</Link>}
              </Button>
            )}
          </header>
          {/* m-auto instead of alignment: a tall form scrolls from the top and keeps its heading */}
          <main id="tresc" className="flex min-h-0 flex-1 overflow-auto py-4">
            <div className="m-auto w-full max-w-[400px]">{children}</div>
          </main>
          <footer className="kk flex flex-none gap-2">
            <span>© {YEAR} rhytm</span>
            <span aria-hidden="true">·</span>
            <Link href="/prywatnosc" className="text-inherit no-underline hover:text-foreground hover:underline">
              Prywatność
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/regulamin" className="text-inherit no-underline hover:text-foreground hover:underline">
              Regulamin
            </Link>
            {here && (
              <>
                <span aria-hidden="true">·</span>
                <span>{here}</span>
              </>
            )}
          </footer>
        </div>

        <aside aria-label="Panel obok formularza" className="relative min-w-0 overflow-hidden bg-[#0b0b0c] px-14 pt-16 pb-10 max-[1100px]:hidden">
          <WeekScene target={scene.week} className="absolute inset-0 block size-full" />
          <div key={scene.title} className="relative flex max-w-[560px] animate-[rh-rise_.45s_cubic-bezier(.16,1,.3,1)_both] flex-col gap-3.5 motion-reduce:animate-none">
            <h2 className="m-0 font-[family-name:var(--font-dm-sans)] text-[50px] leading-[52px] font-medium tracking-[-.045em] text-[#fafaf8]">
              {scene.title}
              {scene.accent && <em className="text-[#f3a06f] not-italic">{scene.accent}</em>}
            </h2>
            <p className="m-0 max-w-[520px] text-base leading-6 text-[#fafaf8]/70">{scene.text}</p>
            {scene.note && <p className="m-0 mt-1.5 text-[13px] leading-5 text-[#fafaf8]/60">{scene.note}</p>}
          </div>
        </aside>
      </div>
    </SetScene.Provider>
  );
}

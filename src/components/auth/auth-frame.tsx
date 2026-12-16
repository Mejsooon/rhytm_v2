"use client";

// Wspólny układ ekranów konta (CMLoginBoard): formularz w kolumnie 600 px, obok tydzień 3D. Ramka stoi w layout.tsx,
// więc płótno nie znika przy przechodzeniu między ekranami, a klocki przechodzą z jednej sceny w drugą.
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";

import { RhytmLogo } from "@/components/brand/rhytm-logo";
import { Button } from "@/components/ui/button";
import { SignOutForm } from "@/features/auth/sign-out-form";
import { defaultScene, type AuthScene } from "./scenes";
import { WeekScene } from "./week-scene";

const SetScene = React.createContext<(scene: AuthScene | null) => void>(() => {});

// Ekran podaje scenę ze stanu swojego formularza; przy wyjściu (także gdy Next tylko chowa trasę) scena wraca do domyślnej
export function useAuthScene(scene: AuthScene) {
  const set = React.useContext(SetScene);
  const key = JSON.stringify(scene);
  React.useLayoutEffect(() => {
    set(JSON.parse(key) as AuthScene);
    return () => set(null);
  }, [set, key]);
}

// Miasto i przesunięcie strefy przeglądarki; na serwerze puste, żeby HTML się zgadzał
const bezZmian = () => () => {};
function strefa() {
  const teraz = new Date();
  const miasto = Intl.DateTimeFormat().resolvedOptions().timeZone?.split("/").pop()?.replace(/_/g, " ");
  const minuty = -teraz.getTimezoneOffset();
  const h = Math.trunc(Math.abs(minuty) / 60);
  const m = Math.abs(minuty) % 60;
  const utc = `UTC${minuty < 0 ? "−" : "+"}${h}${m ? `:${String(m).padStart(2, "0")}` : ""}`;
  return [miasto === "Warsaw" ? "Warszawa" : miasto, utc].filter(Boolean).join(" · ");
}

// Na stałe: bieżąca data w ramce renderowanej z góry byłaby niedozwolona (cacheComponents)
const ROK = 2026;

const AKCJA = "h-8 px-3 text-[13.5px] hover:bg-black/[.04]";

export function AuthFrame({ children }: { children: React.ReactNode }) {
  const sciezka = usePathname();
  const [wlasna, setWlasna] = React.useState<AuthScene | null>(null);
  const scena = wlasna ?? defaultScene(sciezka);
  const tuTeraz = React.useSyncExternalStore(bezZmian, strefa, () => "");

  return (
    <SetScene.Provider value={setWlasna}>
      <div
        data-konto=""
        className="grid h-dvh min-h-[760px] w-full flex-none grid-cols-[600px_minmax(0,1fr)] overflow-hidden bg-white text-sm leading-5 text-foreground max-[1100px]:grid-cols-1"
      >
        <div className="flex min-h-0 min-w-0 flex-col border-r border-black/[.07] px-10 pt-6 pb-5">
          <header className="flex h-9 flex-none items-center justify-between">
            <RhytmLogo size={26} withWordmark />
            {sciezka === "/konto-usuniete" ? (
              <SignOutForm>
                <Button type="submit" variant="ghost" className={AKCJA}>
                  Wyloguj się
                </Button>
              </SignOutForm>
            ) : (
              <Button asChild variant="ghost" className={AKCJA}>
                {sciezka === "/logowanie" ? <Link href="/rejestracja">Załóż konto</Link> : <Link href="/logowanie">Zaloguj się</Link>}
              </Button>
            )}
          </header>
          {/* m-auto zamiast wyrównania: wysoki formularz przewija się od góry, nie ucina nagłówka */}
          <main id="tresc" className="flex min-h-0 flex-1 overflow-auto py-4">
            <div className="m-auto w-full max-w-[400px]">{children}</div>
          </main>
          <footer className="kk flex flex-none gap-2">
            <span>© {ROK} rhytm</span>
            <span aria-hidden="true">·</span>
            <Link href="/prywatnosc" className="text-inherit no-underline hover:text-foreground hover:underline">
              Prywatność
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/regulamin" className="text-inherit no-underline hover:text-foreground hover:underline">
              Regulamin
            </Link>
            {tuTeraz && (
              <>
                <span aria-hidden="true">·</span>
                <span>{tuTeraz}</span>
              </>
            )}
          </footer>
        </div>

        <aside aria-label="Panel obok formularza" className="relative min-w-0 overflow-hidden bg-[#0b0b0c] px-14 pt-16 pb-10 max-[1100px]:hidden">
          <WeekScene target={scena.week} className="absolute inset-0 block size-full" />
          <div key={scena.title} className="relative flex max-w-[560px] animate-[rh-rise_.45s_cubic-bezier(.16,1,.3,1)_both] flex-col gap-3.5 motion-reduce:animate-none">
            <h2 className="m-0 font-[family-name:var(--font-dm-sans)] text-[50px] leading-[52px] font-medium tracking-[-.045em] text-[#fafaf8]">
              {scena.title}
              {scena.accent && <em className="text-[#f3a06f] not-italic">{scena.accent}</em>}
            </h2>
            <p className="m-0 max-w-[520px] text-base leading-6 text-[#fafaf8]/70">{scena.text}</p>
            {scena.note && <p className="m-0 mt-1.5 text-[13px] leading-5 text-[#fafaf8]/60">{scena.note}</p>}
          </div>
        </aside>
      </div>
    </SetScene.Provider>
  );
}

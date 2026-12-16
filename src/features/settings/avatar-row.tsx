"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  uploadAvatar,
  validateAvatarFile,
} from "@/features/onboarding/avatar-upload";
import { removeAvatar, saveAvatar } from "./actions";
import { BTN_S } from "./section";

// Wiersz „Zdjęcie profilowe” u góry karty Profil (CMSettings.dc.html), zapis od razu po wyborze pliku.
export function AvatarRow({
  userId,
  avatarUrl,
  displayName,
}: {
  userId: string;
  avatarUrl: string | null;
  displayName: string;
}) {
  const wejscie = React.useRef<HTMLInputElement>(null);
  // Lokalny podgląd tuż po wgraniu; "usunieto" = zdjęcie z serwera już nieaktualne
  const [podglad, setPodglad] = React.useState<string | null>(null);
  const [usunieto, setUsunieto] = React.useState(false);
  const [pracuje, setPracuje] = React.useState(false);
  const [blad, setBlad] = React.useState("");
  const [zapisano, setZapisano] = React.useState(false);

  // Zwolnienie adresu podglądu przy zamianie na nowy i przy odmontowaniu
  React.useEffect(() => {
    return () => {
      if (podglad) URL.revokeObjectURL(podglad);
    };
  }, [podglad]);

  const zrodlo = usunieto ? podglad : (podglad ?? avatarUrl);
  const maZdjecie = Boolean(zrodlo);
  const inicjal = (Array.from(displayName.trim())[0] ?? "?").toLocaleUpperCase(
    "pl",
  );

  async function wybierzPlik(e: React.ChangeEvent<HTMLInputElement>) {
    const plik = e.target.files?.[0];
    // Pozwala wybrać ten sam plik drugi raz
    e.target.value = "";
    if (!plik || pracuje) return;

    setZapisano(false);
    const komunikat = validateAvatarFile(plik);
    if (komunikat) {
      setBlad(komunikat);
      return;
    }

    setPracuje(true);
    setBlad("");
    try {
      const wgrane = await uploadAvatar(plik, userId);
      if ("error" in wgrane) {
        setBlad(wgrane.error);
        return;
      }
      const wynik = await saveAvatar(wgrane.path);
      if (!wynik.ok) {
        setBlad(wynik.error);
        return;
      }
      setPodglad(URL.createObjectURL(plik));
      setUsunieto(false);
      setZapisano(true);
    } catch {
      setBlad("Nie udało się wgrać zdjęcia.");
    } finally {
      setPracuje(false);
    }
  }

  async function usun() {
    if (pracuje) return;
    setPracuje(true);
    setBlad("");
    setZapisano(false);
    try {
      const wynik = await removeAvatar();
      if (!wynik.ok) {
        setBlad(wynik.error);
        return;
      }
      setPodglad(null);
      setUsunieto(true);
    } catch {
      setBlad("Nie udało się usunąć zdjęcia.");
    } finally {
      setPracuje(false);
    }
  }

  return (
    <div className="box-border flex min-h-[72px] items-center gap-4 border-t border-black/[.07] px-6 py-3">
      {zrodlo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={zrodlo}
          alt=""
          className="size-12 flex-none rounded-lg object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          className="mono flex size-12 flex-none items-center justify-center rounded-lg bg-[#71717a] text-[15px] font-medium text-white"
        >
          {inicjal}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-sm leading-5 font-medium">
          Zdjęcie profilowe
        </span>
        {blad ? (
          <span role="alert" className="block text-[13px] leading-5 text-[#b42318]">
            {blad}
          </span>
        ) : (
          <span role="status" className="block text-[13px] leading-5 text-[#6b6b6b]">
            {zapisano
              ? "Zapisano zdjęcie"
              : maZdjecie
                ? "JPG albo PNG, do 2 MB"
                : "JPG albo PNG, do 2 MB. Bez zdjęcia pokażemy inicjał."}
          </span>
        )}
      </span>
      {maZdjecie && (
        <Button
          variant="ghost"
          disabled={pracuje}
          onClick={usun}
          className={`${BTN_S} text-[#b42318] hover:text-[#b42318]`}
        >
          Usuń
        </Button>
      )}
      <Button
        variant="outline"
        disabled={pracuje}
        onClick={() => wejscie.current?.click()}
        className={BTN_S}
      >
        {maZdjecie ? "Zmień" : "Wgraj zdjęcie"}
      </Button>
      <input
        ref={wejscie}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        aria-label="Wybierz zdjęcie profilowe"
        onChange={wybierzPlik}
      />
    </div>
  );
}

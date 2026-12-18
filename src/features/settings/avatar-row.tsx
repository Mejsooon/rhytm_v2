"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  uploadAvatar,
  validateAvatarFile,
} from "@/features/onboarding/avatar-upload";
import { removeAvatar, saveAvatar } from "./actions";
import { BTN_S } from "./section";

// The profile photo row at the top of the profile card, saved right after a file is chosen.
export function AvatarRow({
  userId,
  avatarUrl,
  displayName,
}: {
  userId: string;
  avatarUrl: string | null;
  displayName: string;
}) {
  const fileInput = React.useRef<HTMLInputElement>(null);
  // A local preview right after the upload; `removed` = the photo from the server is out of date
  const [preview, setPreview] = React.useState<string | null>(null);
  const [removed, setRemoved] = React.useState(false);
  const [working, setWorking] = React.useState(false);
  const [error, setError] = React.useState("");
  const [saved, setSaved] = React.useState(false);

  // Releases the preview address when it is replaced and on unmount
  React.useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const source = removed ? preview : (preview ?? avatarUrl);
  const hasPhoto = Boolean(source);
  const initial = (Array.from(displayName.trim())[0] ?? "?").toLocaleUpperCase(
    "pl",
  );

  async function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Allows choosing the same file a second time
    e.target.value = "";
    if (!file || working) return;

    setSaved(false);
    const notice = validateAvatarFile(file);
    if (notice) {
      setError(notice);
      return;
    }

    setWorking(true);
    setError("");
    try {
      const uploaded = await uploadAvatar(file, userId);
      if ("error" in uploaded) {
        setError(uploaded.error);
        return;
      }
      const result = await saveAvatar(uploaded.path);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPreview(URL.createObjectURL(file));
      setRemoved(false);
      setSaved(true);
    } catch {
      setError("Nie udało się wgrać zdjęcia.");
    } finally {
      setWorking(false);
    }
  }

  async function remove() {
    if (working) return;
    setWorking(true);
    setError("");
    setSaved(false);
    try {
      const result = await removeAvatar();
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPreview(null);
      setRemoved(true);
    } catch {
      setError("Nie udało się usunąć zdjęcia.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="box-border flex min-h-[72px] items-center gap-4 border-t border-black/[.07] px-6 py-3">
      {source ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={source}
          alt=""
          className="size-12 flex-none rounded-lg object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          className="mono flex size-12 flex-none items-center justify-center rounded-lg bg-[#71717a] text-[15px] font-medium text-white"
        >
          {initial}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-sm leading-5 font-medium">
          Zdjęcie profilowe
        </span>
        {error ? (
          <span role="alert" className="block text-[13px] leading-5 text-[#b42318]">
            {error}
          </span>
        ) : (
          <span role="status" className="block text-[13px] leading-5 text-[#6b6b6b]">
            {saved
              ? "Zapisano zdjęcie"
              : hasPhoto
                ? "JPG albo PNG, do 2 MB"
                : "JPG albo PNG, do 2 MB. Bez zdjęcia pokażemy inicjał."}
          </span>
        )}
      </span>
      {hasPhoto && (
        <Button
          variant="ghost"
          disabled={working}
          onClick={remove}
          className={`${BTN_S} text-[#b42318] hover:text-[#b42318]`}
        >
          Usuń
        </Button>
      )}
      <Button
        variant="outline"
        disabled={working}
        onClick={() => fileInput.current?.click()}
        className={BTN_S}
      >
        {hasPhoto ? "Zmień" : "Wgraj zdjęcie"}
      </Button>
      <input
        ref={fileInput}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        aria-label="Wybierz zdjęcie profilowe"
        onChange={pickFile}
      />
    </div>
  );
}

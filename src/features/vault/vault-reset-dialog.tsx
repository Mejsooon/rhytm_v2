"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { matchesWord } from "@/components/controls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { clearAccessLog } from "@/features/passwords/access-log";
import { plPlural } from "@/features/sport/model";
import { LABEL, FERR, FLD, INPUT, SportDialog, useSave } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { countSecrets } from "./actions";
import { useVault } from "./vault-provider";

const TILE = "flex flex-col gap-0.5 rounded-[6px] px-3 py-2.5 text-[13px] leading-[18px]";
const TILE_LABEL = "font-mono text-xs leading-4 font-medium tracking-[.06em] uppercase";

export function VaultResetDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return open ? <ResetDialog onClose={() => onOpenChange(false)} /> : null;
}

function ResetDialog({ onClose }: { onClose: () => void }) {
  const { reset, userId } = useVault();
  const router = useRouter();
  const { pending, save } = useSave();
  // null = not known yet or cannot be read
  const [counts, setCounts] = useState<{ passwords: number; notes: number } | null>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const matches = matchesWord(typed, "RESETUJ");

  useEffect(() => {
    let current = true;
    countSecrets().then(
      (result) => current && result.ok && setCounts(result),
      () => {},
    );
    return () => {
      current = false;
      // A left route stays in <Activity> with its state: the confirmation must be typed again
      setTyped("");
    };
  }, []);

  async function confirmReset() {
    if (!matches) return;
    setError("");
    const result = await save(reset);
    if (!result) return;
    if (!result.ok) return setError(result.message);
    if (userId) clearAccessLog(userId);
    toast("Sejf zresetowany · ustaw nowe hasło główne");
    onClose();
    // Entries from the server still have the old ciphertexts
    router.refresh();
  }

  return (
    <SportDialog
      alert
      closable
      kkClass="kk-12"
      kk=":: sejf · reset"
      title="Zresetować sejf?"
      description="Tej operacji nie da się cofnąć."
      pending={pending}
      onClose={onClose}
      actions={
        <Button
          className="bg-[#b42318] px-4 text-white hover:bg-[#9b1d14] aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-disabled:hover:bg-[#b42318]"
          aria-disabled={!matches}
          disabled={pending}
          onClick={() => void confirmReset()}
        >
          Zresetuj sejf
        </Button>
      }
    >
      <div className="-mb-3 flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          <div className={cn(TILE, "bg-[#fdecec] text-[#7a271a]")}>
            <b className={TILE_LABEL}>zostanie usunięte</b>
            <span>{counts ? `${plPlural(counts.passwords, "hasło", "hasła", "haseł")} i ${plPlural(counts.notes, "notatka", "notatki", "notatek")}` : "—"}</span>
          </div>
          <div className={cn(TILE, "bg-[#f4f4f5]")}>
            <b className={TILE_LABEL}>zostaje</b>
            <span>serwisy, loginy, adresy i kategorie</span>
          </div>
        </div>
        <label className={FLD}>
          <span className={cn(LABEL, "text-xs")}>
            Wpisz <b className="font-semibold">RESETUJ</b>, żeby potwierdzić
          </span>
          <Input value={typed} autoComplete="off" spellCheck={false} onChange={(e) => setTyped(e.target.value)} className={INPUT} />
        </label>
        {error && (
          <p role="alert" className={FERR}>
            {error}
          </p>
        )}
      </div>
    </SportDialog>
  );
}

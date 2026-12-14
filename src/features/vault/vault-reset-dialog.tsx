"use client";

// Okno resetu sejfu (CMVaultReset), w Hasłach i w Ustawieniach: co zniknie, co zostaje i słowo RESETUJ
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { matchesWord } from "@/components/controls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { clearAccessLog } from "@/features/passwords/access-log";
import { plPlural } from "@/features/sport/model";
import { ETYKIETA, FERR, FLD, POLE, SportDialog, useSave } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { countSecrets } from "./actions";
import { useVault } from "./vault-provider";

const KAFEL = "flex flex-col gap-0.5 rounded-[6px] px-3 py-2.5 text-[13px] leading-[18px]";
const KAFEL_B = "font-mono text-[10.5px] leading-4 font-medium tracking-[.06em] uppercase";

export function VaultResetDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return open ? <Okno onClose={() => onOpenChange(false)} /> : null;
}

function Okno({ onClose }: { onClose: () => void }) {
  const { reset, userId } = useVault();
  const router = useRouter();
  const { pending, zapisz } = useSave();
  // null = jeszcze nieznane albo nie da się odczytać
  const [ile, setIle] = useState<{ passwords: number; notes: number } | null>(null);
  const [wpisane, setWpisane] = useState("");
  const [blad, setBlad] = useState("");
  const zgodne = matchesWord(wpisane, "RESETUJ");

  useEffect(() => {
    let aktualne = true;
    countSecrets().then(
      (w) => aktualne && w.ok && setIle(w),
      () => {},
    );
    return () => {
      aktualne = false;
      // Opuszczona trasa zostaje w <Activity> ze stanem: potwierdzenie trzeba wpisać od nowa
      setWpisane("");
    };
  }, []);

  async function zresetuj() {
    if (!zgodne) return;
    setBlad("");
    const w = await zapisz(reset);
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    if (userId) clearAccessLog(userId);
    toast("Sejf zresetowany · ustaw nowe hasło główne");
    onClose();
    // Wpisy z serwera mają jeszcze stare szyfrogramy
    router.refresh();
  }

  return (
    <SportDialog
      alert
      closable
      kk=":: sejf · reset"
      title="Zresetować sejf?"
      description="Tej operacji nie da się cofnąć."
      pending={pending}
      onClose={onClose}
      actions={
        <Button
          className="bg-[#b42318] px-4 text-white hover:bg-[#9b1d14] aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-disabled:hover:bg-[#b42318]"
          aria-disabled={!zgodne}
          disabled={pending}
          onClick={() => void zresetuj()}
        >
          Zresetuj sejf
        </Button>
      }
    >
      <div className="-mb-3 flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          <div className={cn(KAFEL, "bg-[#fdecec] text-[#7a271a]")}>
            <b className={KAFEL_B}>zostanie usunięte</b>
            <span>{ile ? `${plPlural(ile.passwords, "hasło", "hasła", "haseł")} i ${plPlural(ile.notes, "notatka", "notatki", "notatek")}` : "—"}</span>
          </div>
          <div className={cn(KAFEL, "bg-[#f4f4f5]")}>
            <b className={KAFEL_B}>zostaje</b>
            <span>serwisy, loginy, adresy i kategorie</span>
          </div>
        </div>
        <label className={FLD}>
          <span className={ETYKIETA}>
            Wpisz <b className="font-semibold">RESETUJ</b>, żeby potwierdzić
          </span>
          <Input value={wpisane} autoComplete="off" spellCheck={false} onChange={(e) => setWpisane(e.target.value)} className={POLE} />
        </label>
        {blad && (
          <p role="alert" className={FERR}>
            {blad}
          </p>
        )}
      </div>
    </SportDialog>
  );
}

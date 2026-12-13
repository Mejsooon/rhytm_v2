"use client";

// Pasek stanu otwartego sejfu (CMPasswords .pw-vb): odliczanie do automatycznej blokady i „Zablokuj teraz”
import { Lock, LockOpen } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useVault } from "@/features/vault/vault-provider";
import { cn } from "@/lib/utils";

export function VaultBar({ className }: { className: string }) {
  const { remainingMs, settings, lock } = useVault();
  const sekundy = Math.ceil(remainingMs / 1000);
  return (
    <section aria-label="Stan sejfu" className={cn("flex min-h-14 items-center gap-4 rounded-[12px] border border-black/[.07] bg-white py-2.5 pr-4 pl-3 shadow-xs", className)}>
      <span aria-hidden="true" className="grid size-8 flex-none place-items-center rounded-md bg-[#ecf5ee] text-[#2f5239]">
        <LockOpen className="size-4" />
      </span>
      <div
        title="AES-256 zostaje bezpieczny także wobec komputerów kwantowych: najlepszy znany atak kwantowy (algorytm Grovera) obniża go najwyżej do ok. 128 bitów. Klucz powstaje z hasła głównego (PBKDF2) w tej przeglądarce, a serwer nigdy go nie widzi."
        className="flex min-w-0 flex-1 flex-col gap-0.5"
      >
        <b className="text-[13.5px] leading-5 font-semibold">Sejf odblokowany · szyfrowanie odporne na komputery kwantowe · tylko Ty znasz klucz</b>
        <span className="kk truncate tracking-[.05em]">AES-256-GCM · PBKDF2 · serwer nie widzi haseł</span>
      </div>
      <div aria-live="off" className="flex h-8 items-center gap-2.5 border-x border-black/[.07] px-4 whitespace-nowrap">
        <span className="kk">auto-blokada za</span>
        <b className="min-w-9 font-mono text-sm font-medium tabular-nums">{`${Math.floor(sekundy / 60)}:${String(sekundy % 60).padStart(2, "0")}`}</b>
        <Progress
          aria-hidden="true"
          value={(remainingMs / (settings.lockMin * 60_000)) * 100}
          className={cn(
            "w-24 bg-black/[.06] *:data-[slot=progress-indicator]:rounded-full *:data-[slot=progress-indicator]:bg-[#3f7350] *:data-[slot=progress-indicator]:duration-1000 *:data-[slot=progress-indicator]:ease-linear",
            sekundy <= 30 && "*:data-[slot=progress-indicator]:bg-[#c2410c]",
          )}
        />
      </div>
      <Button
        size="sm"
        variant="outline"
        className="border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6] has-[>svg]:px-3"
        onClick={() => {
          lock();
          toast("Sejf zablokowany");
        }}
      >
        <Lock aria-hidden="true" className="size-3.5" />
        Zablokuj teraz
      </Button>
    </section>
  );
}

"use client";

// "Pytaj o hasło przy podglądzie": the master password before a secret is shown or copied. It is a gate on the screen
// (someone at an unlocked computer), not extra encryption.
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LABEL, FERR, FLD, INPUT, SportDialog } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import type { VaultResult } from "./vault-provider";

export function VaultConfirmDialog({ verify, onDone }: { verify: (password: string) => Promise<VaultResult>; onDone: (ok: boolean) => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const id = useId();

  return (
    <SportDialog
      narrow
      kkClass="kk-12"
      kk=":: sejf · potwierdzenie"
      title="Potwierdź hasłem głównym"
      description="To hasło główne sejfu, nie hasło do konta."
      // It can be cancelled during the check too
      pending={false}
      onClose={() => onDone(false)}
      actions={
        <Button type="submit" form={id} className="px-4" disabled={password === "" || pending}>
          Potwierdź
        </Button>
      }
    >
      <form
        id={id}
        className={FLD}
        onSubmit={(e) => {
          e.preventDefault();
          if (password === "" || pending) return;
          const typed = password;
          setPassword("");
          setError(null);
          setPending(true);
          void verify(typed).then((result) => {
            setPending(false);
            if (result.ok) onDone(true);
            else setError(result.message);
          });
        }}
      >
        <input type="text" autoComplete="username" value="Sejf rhytm (hasło główne)" readOnly hidden aria-hidden="true" tabIndex={-1} />
        <label htmlFor={`${id}-password`} className={cn(LABEL, "text-xs")}>
          Hasło główne
        </label>
        <Input
          id={`${id}-password`}
          type="password"
          autoComplete="current-password"
          value={password}
          aria-invalid={error !== null}
          aria-describedby={`${id}-error`}
          onChange={(e) => setPassword(e.target.value)}
          className={cn(INPUT, "font-sans")}
        />
        {error && (
          <span id={`${id}-error`} role="alert" className={FERR}>
            {error}
          </span>
        )}
      </form>
    </SportDialog>
  );
}

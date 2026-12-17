"use client";

// The text does not advise reloading the page, because that would erase the encrypted draft of the password dialog.
import { useTransition } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";

export function LoadFailed() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="px-7 pt-6">
      <div role="alert" className="flex items-center justify-between gap-3 rounded-[12px] border border-black/[.07] bg-white px-6 py-4 text-sm shadow-xs">
        Nie udało się wczytać haseł.
        <Button
          size="sm"
          variant="outline"
          className="border-black/10 bg-white text-[13.5px] hover:bg-[#f6f6f6]"
          disabled={pending}
          onClick={() => startTransition(() => router.refresh())}
        >
          {pending ? "Wczytywanie…" : "Spróbuj ponownie"}
        </Button>
      </div>
    </div>
  );
}

"use client";

// In the shell, outside the screens kept in <Activity>. Creates an empty page right away on rhytm:new-page; `?nowa=1`
// puts the cursor in the title.
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { createBlankPage } from "@/features/pages/doc-actions";
import { BLAD_ZAPISU } from "@/features/pages/messages";

export function NewPageHost() {
  const router = useRouter();
  // A second click before the server answers does not create a second page
  const pending = useRef(false);
  useEffect(() => {
    async function createPage() {
      if (pending.current) return;
      pending.current = true;
      const result = await createBlankPage().catch(() => ({ ok: false as const, message: BLAD_ZAPISU }));
      pending.current = false;
      if (result.ok) router.push(`/strony/${result.id}?nowa=1`);
      else toast.error(result.message);
    }
    window.addEventListener("rhytm:new-page", createPage);
    return () => window.removeEventListener("rhytm:new-page", createPage);
  }, [router]);
  return null;
}

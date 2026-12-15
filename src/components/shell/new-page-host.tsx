"use client";

// Okno „Nowa strona” w powłoce, poza trzymanymi ekranami (<Activity>): otwiera je zdarzenie rhytm:nowa-strona z „+” paska i z ⌘K
import { useEffect, useState } from "react";

import { NewPageDialog } from "@/features/pages/view/new-page-dialog";

export function NewPageHost() {
  const [otwarte, setOtwarte] = useState(false);
  useEffect(() => {
    const otworz = () => setOtwarte(true);
    window.addEventListener("rhytm:nowa-strona", otworz);
    return () => window.removeEventListener("rhytm:nowa-strona", otworz);
  }, []);
  return <NewPageDialog open={otwarte} onOpenChange={setOtwarte} />;
}

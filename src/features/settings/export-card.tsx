"use client";

// The data export card: GET /api/eksport → a .json file downloaded through a temporary <a download>. The browser
// remembers the last export (localStorage, decision C9).
import * as React from "react";
import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";
import { BTN_S, Row, RowError, Section } from "./section";

type Status =
  | { kind: "idle" }
  | { kind: "working" }
  | { kind: "done"; name: string; size: string }
  | { kind: "limit" }
  | { kind: "error" };

export function ExportCard({ userId }: { userId: string }) {
  const storageKey = `rhytm-ostatni-eksport:${userId}`;
  const [status, setStatus] = React.useState<Status>({ kind: "idle" });
  // The last export record from localStorage: useSyncExternalStore gives null on the server and at hydration (no HTML
  // mismatch and no setState in an effect), then the browser's value
  const stored = React.useSyncExternalStore(
    (notify) => {
      window.addEventListener("storage", notify);
      return () => window.removeEventListener("storage", notify);
    },
    () => {
      try {
        return localStorage.getItem(storageKey);
      } catch {
        return null;
      }
    },
    () => null,
  );
  // The date of the last export (DD.MM.RRRR); a damaged record = "nigdy"
  let last: string | null = null;
  try {
    const at = (JSON.parse(stored ?? "null") as { at?: unknown } | null)?.at;
    const date = typeof at === "string" ? new Date(at) : null;
    if (date && !Number.isNaN(date.getTime()))
      last = new Intl.DateTimeFormat("pl-PL", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }).format(date);
  } catch {
    last = null;
  }

  async function download() {
    if (status.kind === "working") return;
    setStatus({ kind: "working" });
    try {
      const response = await fetch("/api/eksport", { cache: "no-store" });
      if (response.status === 429) {
        setStatus({ kind: "limit" });
        return;
      }
      if (!response.ok) throw new Error(`eksport ${response.status}`);
      const file = await response.blob();

      // The name from Content-Disposition (the server computes the date in the profile's time zone)
      const header = response.headers.get("Content-Disposition") ?? "";
      const name =
        /filename="([^"]+)"/.exec(header)?.[1] ??
        `${APP_NAME.toLowerCase()}-export-${new Date().toISOString().slice(0, 10)}.json`;

      // Size: "340 KB" or "2,4 MB" (Polish decimal comma)
      const size =
        file.size < 1024 * 1024
          ? `${Math.max(1, Math.round(file.size / 1024))} KB`
          : `${(file.size / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;

      const address = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = address;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      // Released after a moment: some browsers start the download asynchronously
      setTimeout(() => URL.revokeObjectURL(address), 1000);

      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify({
            name,
            size,
            at: new Date().toISOString(),
          }),
        );
      } catch {
        // Without localStorage the export still succeeded
      }
      setStatus({ kind: "done", name, size });
    } catch {
      setStatus({ kind: "error" });
    }
  }

  let text = `Ostatni eksport: ${last ?? "nigdy"}`;
  if (status.kind === "working") text = "Przygotowuję plik…";
  if (status.kind === "done") text = `Pobrano ${status.name} · ${status.size}`;

  return (
    <Section testId="export-card" nr="05" title="Eksport danych" description="Wszystkie moduły i strony jako JSON. Hasła z sejfu zostają zaszyfrowane.">
      <Row title="Pełna kopia konta" description={<span role="status">{text}</span>}>
        <Button
          variant="outline"
          className={cn(BTN_S, status.kind === "done" && "border-[#cfe3d5] bg-[#f6faf7] text-[#2f5239]")}
          disabled={status.kind === "working"}
          onClick={() => void download()}
        >
          <Download aria-hidden="true" className="size-3.5" />
          {status.kind === "done" ? "Pobierz ponownie" : "Pobierz .json"}
        </Button>
      </Row>
      <RowError>{status.kind === "error" && "Nie udało się przygotować eksportu. Spróbuj ponownie."}
        {status.kind === "limit" && "Za dużo eksportów w ciągu godziny. Spróbuj później."}</RowError>
    </Section>
  );
}

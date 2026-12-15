import { toast } from "sonner";

import { rowsLabel, type exportCsv } from "../page-model";

// Pobranie pliku z exportCsv (zaznaczone wiersze i menu strony)
export function downloadCsv({ name, text, count }: ReturnType<typeof exportCsv>) {
  const adres = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = adres;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(adres);
  toast(`Pobrano ${name} · ${rowsLabel(count)}`);
}

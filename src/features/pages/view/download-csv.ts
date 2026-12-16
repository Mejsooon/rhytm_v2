import { toast } from "sonner";

import { rowsLabel, type exportCsv } from "../page-model";

// Pobranie pliku z exportCsv (zaznaczone wiersze i ustawienia widoku)
export function downloadCsv({ name, text, count }: ReturnType<typeof exportCsv>) {
  const adres = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = adres;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(adres);
  // Komunikat z „Cofnij” zostaje na wierzchu, a pobranie pokazuje sama przeglądarka
  if (!toast.getToasts().some((t) => "action" in t && t.action)) toast(`Pobrano ${name} · ${rowsLabel(count)}`);
}

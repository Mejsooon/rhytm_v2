import { toast } from "sonner";

import { rowsLabel, type exportCsv } from "../page-model";

export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function downloadCsv({ name, text, count }: ReturnType<typeof exportCsv>) {
  saveFile(new Blob([text], { type: "text/csv;charset=utf-8" }), name);
  // A notice with undo stays on top, and the browser shows the download itself
  if (!toast.getToasts().some((t) => "action" in t && t.action)) toast(`Pobrano ${name} · ${rowsLabel(count)}`);
}

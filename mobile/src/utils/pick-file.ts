import { File } from "expo-file-system";

export type PickedFile = { name: string; size: number; read: () => Promise<ArrayBuffer> };

// null: nothing was chosen. No filter by type: files from banks often come under another one and would be grayed out.
export async function pickFile(unnamed = "Plik CSV"): Promise<PickedFile | null> {
  const { canceled, result } = await File.pickFileAsync();
  if (canceled) return null;
  return { name: readableName(result.name, unnamed), size: result.size, read: () => result.arrayBuffer() };
}

// Android gives the last part of an address: "primary%3ADownload%2Fwyciag.csv", or a bare number
function readableName(name: string, unnamed: string) {
  let decoded = name;
  try {
    decoded = decodeURIComponent(name);
  } catch {
    // A "%" of the name itself
  }
  const last = decoded.split(/[/:]/).at(-1) ?? "";
  return /\.\w+$/.test(last) ? last : unnamed;
}

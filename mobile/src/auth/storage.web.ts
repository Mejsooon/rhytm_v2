import { File, Paths } from "expo-file-system";

// The browser preview for development. Phones use storage.ts.
const values = new Map<string, string>();

export const storage = {
  getItem: async (name: string) => values.get(name) ?? null,
  setItem: async (name: string, value: string) => void values.set(name, value),
  removeItem: async (name: string) => void values.delete(name),
};

export const exportFile = () => new File(Paths.cache, "rhytm-export.json");
export const removeExport = () => {};

import { File, Paths } from "expo-file-system";

// The browser preview for development. Phones use storage.ts.
const values = new Map<string, string>();

export const storage = {
  getItem: async (name: string) => values.get(name) ?? null,
  setItem: async (name: string, value: string) => void values.set(name, value),
  removeItem: async (name: string) => void values.delete(name),
  removeAll: async (prefix: string, isKept: (file: { name: string; lastModified: number }) => boolean = () => false) => {
    for (const name of values.keys()) if (name.startsWith(prefix) && !isKept({ name, lastModified: Date.now() })) values.delete(name);
  },
};

export const exportFile = () => new File(Paths.cache, "rhytm-export.json");
export const sharedFile = (name: string) => new File(Paths.cache, name);
export const removeFile = () => {};
export const removeExport = () => {};
export const removeSharedFiles = () => {};

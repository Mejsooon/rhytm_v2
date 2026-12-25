import type { PickedFile } from "./pick-file";

// The web version is for screenshots only
export const pickFile = () =>
  new Promise<PickedFile | null>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.onchange = () => {
      const file = input.files?.[0];
      resolve(file ? { name: file.name, size: file.size, read: () => file.arrayBuffer() } : null);
    };
    input.click();
  });

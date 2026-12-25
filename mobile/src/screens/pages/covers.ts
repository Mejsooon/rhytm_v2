// By the number saved with the page, from 1
export const COVERS = [
  { name: "zielona", colors: ["#2f5239", "#6f9a7c"] },
  { name: "pomarańczowa", colors: ["#f3a06f", "#f6d9b8"] },
  { name: "niebieska", colors: ["#2643a8", "#8fa4e8"] },
  { name: "piaskowa", colors: ["#e8e4da", "#cfc8b8"] },
  { name: "fioletowa", colors: ["#5b3b8c", "#c0a3e0"] },
] as const satisfies { name: string; colors: [string, string] }[];
// About 120 degrees in a wide box
export const SLOPE = { start: { x: 0, y: 0 }, end: { x: 1, y: 0.8 } };

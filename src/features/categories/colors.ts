export const CATEGORY_COLORS = [
  { name: "Niebieski", hex: "#1d4ed8" },
  { name: "Zielony", hex: "#15803d" },
  { name: "Fioletowy", hex: "#7c3aed" },
  { name: "Pomarańczowy", hex: "#c2410c" },
  { name: "Czerwony", hex: "#b91c1c" },
  { name: "Morski", hex: "#0e7490" },
  { name: "Musztardowy", hex: "#a16207" },
  { name: "Grafitowy", hex: "#525252" },
] as const;

// "#0070f3" is the former blue: saved categories still have it and must pass validation
export const CATEGORY_COLOR_VALUES: string[] = [
  ...CATEGORY_COLORS.map((c) => c.hex),
  "#0070f3",
];

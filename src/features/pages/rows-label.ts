// Polish plural forms: "1 wiersz", "2–4 wiersze", "5+ wierszy", and "12–14 wierszy"
export type RowsForm = "one" | "few" | "many";

export function rowsForm(n: number): RowsForm {
  if (n === 1) return "one";
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) return "few";
  return "many";
}

export function rowsLabel(n: number): string {
  const form = rowsForm(n);
  if (form === "one") return `${n} wiersz`;
  if (form === "few") return `${n} wiersze`;
  return `${n} wierszy`;
}

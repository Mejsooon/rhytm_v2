import { rowsForm } from "./rows-label";

export const blocksLabel = (n: number): string => `${n} ${{ one: "blok", few: "bloki", many: "bloków" }[rowsForm(n)]}`;

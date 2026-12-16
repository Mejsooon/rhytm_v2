// Umowa edytora z ekranem strony albo wiersza i kontekst dla bloków rysowanych w środku dokumentu.
import { createContext, useContext, type ReactNode } from "react";

import type { DatabaseView } from "./menu";

export type { DatabaseView };
export type EditorApi = { focusStart(): void; add(type: "database" | "todo" | "page"): void };
export type EditorHost = {
  // Blok bazy; pusty `refId` z ustawionym `from` trwa tylko do zrobienia kopii
  renderDatabase(props: { blockId: string; refId: string }): ReactNode;
  // Nowa pusta baza: id od razu, zapis idzie w tle
  createDatabase(view: DatabaseView): string;
  // Kopia istniejącej bazy: id kopii od razu
  cloneDatabase(from: string): string;
  // Nowa podstrona; null = nie udało się (komunikat już był)
  createSubpage(): Promise<string | null>;
  openPage(id: string): void;
  // Tytuł i ikona strony z bloku „Strona”; null = strony nie ma albo jest w Koszu
  pageInfo(id: string): { title: string; icon: string } | null;
  // Pełny adres z kotwicą bloku
  blockLink(blockId: string): string;
  // Podpisany adres zdjęcia dla ścieżki z page-images
  imageUrl(path: string): Promise<string | null>;
  // Ścieżka wgranego zdjęcia; null = błąd, komunikat już był
  uploadImage(file: File): Promise<string | null>;
  // Zmiana bloku w zapisanej treści, gdy edytora nie ma już na ekranie
  patchBlock(blockId: string, props: Record<string, unknown>): void;
  linkTitle(url: string): Promise<string | null>;
  renderIcon(icon: string, size: number): ReactNode;
  renderIconPicker(props: { value: string; onPick(icon: string): void; onClose(): void }): ReactNode;
};

export type BlockContextValue = {
  host: EditorHost;
  // Bloki zdjęć, do których właśnie leci plik
  uploading: ReadonlySet<string>;
  upload(blockId: string, file: File): void;
  // Świeżo wstawiony „Link z podglądem”: jego pole ma dostać kursor
  focusField: string | null;
  // Menu bloku; miejsce w oknie
  openMenu(blockId: string, x: number, y: number): void;
};
export const BlockContext = createContext<BlockContextValue | null>(null);
export function useBlockContext(): BlockContextValue {
  const wartosc = useContext(BlockContext);
  if (!wartosc) throw new Error("Blok edytora poza DocEditor");
  return wartosc;
}

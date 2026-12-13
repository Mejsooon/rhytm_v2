// Okładka z tytułem i krótkim autorem (.cov w CMLearnBooks). Ozdoba: tytuł stoi obok w zwykłym tekście.
import { cn } from "@/lib/utils";
import { BEZ_AUTORA, coverColor, type Book } from "./model";

// Gradient okładki i grzbietu na półce
export const okladka = (id: string) => `linear-gradient(160deg,${coverColor(id)},${coverColor(id)}cc)`;

const ROZMIARY = {
  row: "w-5 rounded-[1px_3px_3px_1px] shadow-[inset_2px_0_0_rgba(0,0,0,.15)]",
  xs: "w-[26px] rounded-[2px_4px_4px_2px] shadow-[inset_2px_0_0_rgba(0,0,0,.15),0_2px_5px_rgba(16,24,40,.12)]",
  md: "w-[86px] [&_b]:text-[11px] [&_b]:leading-[13px]",
  lg: "w-[88px] pr-1 [&_b]:text-xs [&_b]:leading-[14px] [&_b]:tracking-[-.03em]",
  shelf: "w-full [&_b]:text-[13px] [&_b]:leading-[15px]",
};

export function BookCover({ book, size }: { book: Pick<Book, "id" | "title" | "author">; size: keyof typeof ROZMIARY }) {
  const maly = size === "row" || size === "xs";
  return (
    <span
      aria-hidden="true"
      style={{ background: okladka(book.id) }}
      className={cn(
        "relative flex aspect-[2/3] flex-none flex-col justify-between overflow-hidden text-left text-white after:absolute after:inset-0 after:bg-[linear-gradient(115deg,rgba(255,255,255,.16),rgba(255,255,255,0)_45%)]",
        !maly &&
          "self-start rounded-[4px_8px_8px_4px] pt-3.5 pr-2.5 pb-2.5 pl-4 shadow-[inset_6px_0_0_rgba(0,0,0,.14),inset_7px_0_0_rgba(255,255,255,.12),0_6px_16px_rgba(16,24,40,.14)]",
        ROZMIARY[size],
      )}
    >
      {!maly && (
        <>
          <b className="line-clamp-4 font-bold tracking-[-.01em] break-words">{book.title}</b>
          <span className="truncate text-[9px] leading-[11px] opacity-85">{(book.author || BEZ_AUTORA).split(",")[0]}</span>
        </>
      )}
    </span>
  );
}

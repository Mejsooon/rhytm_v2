import type { ComponentProps } from "react";
import { ArrowUpRight } from "lucide-react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { answerBlocks, type AnswerBlock, type AnswerPart } from "./answer-parts";
import { siteName, webDate, type WebSource } from "./web-source";

// A click must not close the tooltip
const keepOpen = (e: { preventDefault: () => void }) => e.preventDefault();

// The page learns nothing about the app, and search engines give it no credit
export const WebLink = ({ url, children, ...props }: { url: string } & Omit<ComponentProps<"a">, "href" | "target" | "rel">) => (
  <a {...props} href={url} target="_blank" rel="noopener noreferrer nofollow">
    {children}
    <span className="sr-only"> (otwiera się w nowej karcie)</span>
  </a>
);

const BADGE =
  "mr-0.5 ml-1.5 inline-flex h-5 items-center rounded-[5px] border-0 bg-[#f0f0ee] px-1.5 align-[1px] text-[11.5px] leading-5 font-medium text-[#3f3f46] no-underline outline-none hover:bg-[#e7e7e4] focus-visible:bg-[#e7e7e4] focus-visible:shadow-focus";

function Citation({ source, facts, url }: { source: string; facts: string[]; url?: string }) {
  return (
    <Tooltip>
      {url ? (
        <TooltipTrigger asChild>
          <WebLink url={url} className={cn(BADGE, "gap-1")}>
            {source}
            <ArrowUpRight size={11} aria-hidden="true" />
          </WebLink>
        </TooltipTrigger>
      ) : (
        <TooltipTrigger type="button" onPointerDown={keepOpen} onClick={keepOpen} className={cn(BADGE, "cursor-default")}>
          {source}
        </TooltipTrigger>
      )}
      <TooltipContent
        align="start"
        sideOffset={6}
        // The svg is the arrow, which the mockup does not have
        className="w-60 rounded-lg border border-border bg-white px-3 py-2.5 text-[12.5px] leading-[18px] wrap-anywhere text-wrap text-[#3f3f46] shadow-[0_10px_15px_-3px_rgba(0,0,0,.1)] motion-reduce:animate-none [&_svg]:hidden!"
      >
        <b className="block font-medium text-foreground">{source}</b>
        {facts.map((fact) => (
          <p key={fact} className="m-0 mt-0.5">
            {fact}
          </p>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}

const Parts = ({ parts }: { parts: AnswerPart[] }) =>
  parts.map((part, i) =>
    typeof part === "string" ? (
      part
    ) : "bold" in part ? (
      <b key={i} className="font-semibold">
        {part.bold}
      </b>
    ) : (
      <Citation key={i} {...part} />
    ),
  );

const plainOf = (parts: AnswerPart[]) => parts.map((part) => (typeof part === "string" ? part : "bold" in part ? part.bold : "")).join("").trim();
// For screen readers: the sentence above the table, or else its first header
function tableName(blocks: AnswerBlock[], i: number): string {
  const [before, table] = [blocks[i - 1], blocks[i]];
  const sentence = before?.type === "text" ? (plainOf(before.parts).split(/(?<=[.!?])\s+|\n/).at(-1) ?? "") : "";
  const header = table.type === "table" ? plainOf(table.head[0] ?? []) : "";
  return `Tabela${sentence && sentence.length <= 120 ? `: ${sentence.replace(/[:.]$/, "")}` : header ? `: ${header}` : ""}`;
}

const CELL = "px-3.5 py-2 text-left align-top break-words first:pl-4 last:pr-4";

// open: the answer is still being written
export function AnswerBody({ text, citations, open }: { text: string; citations: Parameters<typeof answerBlocks>[1]; open: boolean }) {
  const blocks = answerBlocks(text, citations, open);
  if (blocks.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col gap-[18px]">
      {blocks.map((block, i) => {
        if (block.type === "text") {
          return (
            <p key={i} className="m-0 break-words whitespace-pre-line">
              <Parts parts={block.parts} />
            </p>
          );
        }
        if (block.type === "list") {
          const List = block.start === null ? "ul" : "ol";
          return (
            <List
              key={i}
              {...(block.start !== null && { start: block.start })}
              // A list belongs to the sentence above it
              className={cn("m-0 -mt-2.5 flex flex-col gap-1 pl-5 break-words marker:text-muted-foreground first:mt-0", block.start === null ? "list-disc" : "list-decimal marker:tabular-nums")}
            >
              {block.items.map((parts, j) => (
                <li key={j} className="pl-1">
                  <Parts parts={parts} />
                </li>
              ))}
            </List>
          );
        }
        return (
          // Reachable with the keyboard, because a wide table scrolls
          <div key={i} tabIndex={0} role="region" aria-label={tableName(blocks, i)} className="overflow-x-auto rounded-[10px] border border-border outline-none focus-visible:shadow-focus">
            <table className="w-full table-fixed border-collapse text-[13px] leading-5 tabular-nums" style={{ minWidth: block.widths.reduce<number>((sum, width) => sum + (width ?? 130), 0) }}>
              <colgroup>
                {block.widths.map((width, j) => (
                  <col key={j} style={{ width: width ?? undefined }} />
                ))}
              </colgroup>
              <thead>
                <tr className="bg-[#fafaf9]">
                  {block.head.map((parts, j) => (
                    <th key={j} scope="col" className={cn(CELL, "text-xs font-medium text-muted-foreground")}>
                      <Parts parts={parts} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, j) => (
                  <tr key={j} className="border-t border-border">
                    {row.map((parts, k) => (
                      <td key={k} className={CELL}>
                        <Parts parts={parts} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

// Under the answer. cited: the text points to them; otherwise they are only what was found.
export function AnswerSources({ pages, cited }: { pages: WebSource[]; cited: boolean }) {
  const title = cited ? "Źródła" : "Znalezione strony";
  return (
    <section aria-label={title} className="flex flex-col gap-1 border-t border-border pt-2.5 text-[12.5px] leading-[18px]">
      <b className="font-medium text-[#3f3f46]">{title}</b>
      {!cited && <p className="m-0 text-muted-foreground">Asystent nie wskazał, co pochodzi z której strony. Warto to sprawdzić.</p>}
      <ol className="m-0 flex list-none flex-col gap-1 p-0">
        {pages.map(({ url, title, date }) => (
          <li key={url} className="min-w-0 break-words text-muted-foreground">
            <WebLink url={url} className="rounded-sm text-[#3f3f46] underline decoration-black/20 underline-offset-2 outline-none hover:decoration-current focus-visible:shadow-focus">
              {title}
            </WebLink>
            {` · ${[siteName(url), ...(date ? [webDate(date)] : [])].join(" · ")}`}
          </li>
        ))}
      </ol>
    </section>
  );
}

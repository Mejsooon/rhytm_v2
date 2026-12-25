import type { DocBlock } from "@/features/pages/doc-model";
import { COLORS } from "@/features/pages/editor/menu";

export type Run = { text: string; styles: Record<string, unknown>; href: string | null };

// Text with its marks. A link holds runs of its own.
export function runsOf(content: unknown, href: string | null = null): Run[] {
  if (typeof content === "string") return content ? [{ text: content, styles: {}, href }] : [];
  if (!Array.isArray(content)) return [];
  return content.flatMap((part: { type?: string; text?: string; styles?: Record<string, unknown>; href?: string; content?: unknown }) =>
    part.type === "link" ? runsOf(part.content, part.href ?? null) : typeof part.text === "string" && part.text ? [{ text: part.text, styles: part.styles ?? {}, href }] : [],
  );
}

// undefined: the usual one
const colorOf = (id: unknown) => (typeof id === "string" && id !== "default" ? COLORS.find((color) => color.id === id) : undefined);
export const textColor = (id: unknown) => colorOf(id)?.text;
export const backgroundColor = (id: unknown) => colorOf(id)?.background;

// Numbers go on through neighbors only; the first of them can start elsewhere
export function numbersOf(blocks: DocBlock[]): (number | null)[] {
  let last: number | null = null;
  return blocks.map(({ type, props }) => {
    if (type !== "numberedListItem") return (last = null);
    last = last === null ? (typeof props?.start === "number" ? props.start : 1) : last + 1;
    return last;
  });
}

export const withBlock = (doc: DocBlock[], id: string, props: Record<string, unknown>): DocBlock[] =>
  doc.map((block) => (block.id === id ? { ...block, props: { ...block.props, ...props } } : block.children?.length ? { ...block, children: withBlock(block.children, id, props) } : block));

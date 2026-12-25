import type { DocBlock } from "@/features/pages/doc-model";
import type { EditorBlock } from "@/features/phone/editor-scene";

// The same as the page with the editor says, for a block tapped outside of it
export function placeOf(doc: DocBlock[], test: (block: DocBlock) => boolean, isNested = false): EditorBlock | null {
  for (const [i, block] of doc.entries()) {
    if (test(block)) return { id: block.id, type: block.type, props: block.props ?? {}, canGoUp: isNested || i > 0, canGoDown: isNested || i < doc.length - 1 };
    const inner = placeOf(block.children ?? [], test, true);
    if (inner) return inner;
  }
  return null;
}

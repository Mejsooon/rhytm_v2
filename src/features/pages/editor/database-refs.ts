// A database may stand in the document only once: a second block with the same id gets a copy.
import { eachBlock, type DocBlock } from "../doc-model";

// Blocks that need a copy of the `from` database. `owners`: database id → id of the block that showed it last; a
// database outside the list is foreign (pasted from another page).
export function refsToClone(doc: DocBlock[], owners: ReadonlyMap<string, string>): { blockId: string; from: string }[] {
  const occurrences = new Map<string, string[]>();
  const result: { blockId: string; from: string }[] = [];
  for (const b of eachBlock(doc)) {
    if (b.type !== "database") continue;
    const ref = String(b.props?.ref ?? "");
    const from = String(b.props?.from ?? "");
    if (ref) occurrences.set(ref, [...(occurrences.get(ref) ?? []), b.id]);
    else if (from) result.push({ blockId: b.id, from });
  }
  for (const [ref, blockIds] of occurrences) {
    const owner = owners.get(ref);
    // The old block keeps the database; if it is gone (cut and paste), the first of the new ones does
    const keeper = owner === undefined ? null : blockIds.includes(owner) ? owner : blockIds[0];
    for (const blockId of blockIds) if (blockId !== keeper) result.push({ blockId, from: ref });
  }
  return result;
}

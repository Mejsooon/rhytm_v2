import { useEffect, useMemo, useRef } from "react";

import { eachBlock, type DocBlock } from "../doc-model";
import type { Editor } from "./blocks";
import { refsToClone } from "./database-refs";
import type { EditorHost } from "./host";

// One database stands in one block. `keepDatabasesUnique` is called after every change of the document.
export function useUniqueDatabases(editor: Editor, host: EditorHost) {
  // Database id → the block that showed it last; includes databases created in this session
  const databaseOwners = useRef<Map<string, string> | null>(null);

  // A host that remembers created databases, so they are not taken for foreign ones
  const hostWithDatabases = useMemo<EditorHost>(() => {
    const register = (id: string) => {
      databaseOwners.current?.set(id, "");
      return id;
    };
    return { ...host, createDatabase: (v) => register(host.createDatabase(v)), cloneDatabase: (from) => register(host.cloneDatabase(from)) };
  }, [host]);

  // Copies databases that stand in the document twice or came from another page. true = the document changed.
  const keepDatabasesUnique = (): boolean => {
    const doc = editor.document as DocBlock[];
    const current = [...eachBlock(doc)].filter((b) => b.type === "database" && b.props?.ref);
    // On opening all databases in the document are ours; a repeated one stays with its first block
    databaseOwners.current ??= new Map(current.toReversed().map((b) => [String(b.props?.ref), b.id]));
    const clones = refsToClone(doc, databaseOwners.current);
    for (const b of current) if (!clones.some((k) => k.blockId === b.id)) databaseOwners.current.set(String(b.props?.ref), b.id);
    if (!clones.length) return false;
    editor.transact((tr) => {
      // Outside undo: Ctrl+Z should remove the pasted block instead of giving it the foreign database back
      tr.setMeta("addToHistory", false);
      for (const { blockId, from } of clones) editor.updateBlock(blockId, { type: "database", props: { ref: hostWithDatabases.cloneDatabase(from), from: "" } });
    });
    return true;
  };
  useEffect(() => {
    if (!databaseOwners.current) keepDatabasesUnique();
  });

  return { hostWithDatabases, keepDatabasesUnique };
}

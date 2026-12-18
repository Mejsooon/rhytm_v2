import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";

const { refresh, cloneDatabase, createDatabase } = vi.hoisted(() => ({ refresh: vi.fn(), cloneDatabase: vi.fn(), createDatabase: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock("./actions", () => ({ setFavorite: vi.fn() }));
vi.mock("./doc-actions", () => ({ cloneDatabase, createDatabase, createSubpage: vi.fn(), openRowContent: vi.fn(), savePageBody: vi.fn(async () => ({ ok: true, version: 2 })), updatePage: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }) }));

import type { LoadedPage } from "./load-page";
import { PageProvider, usePageContext } from "./page-context";
import { DATABASE_FAILED } from "./page-event";
import { pageWith, shoppingDatabase } from "./test-data";

const database = shoppingDatabase();
let data: LoadedPage;
const renderContext = () => renderHook(() => usePageContext(), { wrapper: ({ children }: { children: ReactNode }) => <PageProvider data={data}>{children}</PageProvider> });

beforeEach(() => {
  vi.clearAllMocks();
  data = pageWith(database);
});

it("a copied database does not show the rows of the original: until its own data arrives there is nothing to change", async () => {
  cloneDatabase.mockResolvedValue({ ok: true });
  const { result, rerender } = renderContext();
  let id = "";
  act(() => void (id = result.current.copyDatabase({ rowId: null }, database.id)));
  expect(result.current.copying(id)).toBe(true);
  expect(result.current.engine(id)).toBeUndefined();
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(result.current.copying(id)).toBe(true);

  data = pageWith(database, { ...database, id });
  rerender();
  expect(result.current.copying(id)).toBe(false);
  expect(result.current.engine(id)?.get().rows).toHaveLength(database.rows.length);
});

it("a database that was not created tells the editor to remove its block", async () => {
  createDatabase.mockResolvedValue({ ok: false, message: "Błąd" });
  const removedBlocks = vi.fn();
  window.addEventListener(DATABASE_FAILED, removedBlocks);
  const { result } = renderContext();
  let id = "";
  act(() => void (id = result.current.newDatabase({ rowId: null }, "table")));
  await waitFor(() => expect(removedBlocks).toHaveBeenCalledOnce());
  expect((removedBlocks.mock.calls[0][0] as CustomEvent).detail).toBe(id);
  expect(result.current.engine(id)).toBeUndefined();
  window.removeEventListener(DATABASE_FAILED, removedBlocks);
});

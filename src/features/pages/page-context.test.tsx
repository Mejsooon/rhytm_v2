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
import { strona, zakupy } from "./test-data";

const baza = zakupy();
let dane: LoadedPage;
const ekran = () => renderHook(() => usePageContext(), { wrapper: ({ children }: { children: ReactNode }) => <PageProvider data={dane}>{children}</PageProvider> });

beforeEach(() => {
  vi.clearAllMocks();
  dane = strona(baza);
});

it("kopia bazy nie pokazuje wierszy oryginału: do czasu własnych danych nie ma czego zmieniać", async () => {
  cloneDatabase.mockResolvedValue({ ok: true });
  const { result, rerender } = ekran();
  let id = "";
  act(() => void (id = result.current.copyDatabase({ rowId: null }, baza.id)));
  expect(result.current.copying(id)).toBe(true);
  expect(result.current.engine(id)).toBeUndefined();
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(result.current.copying(id)).toBe(true);

  dane = strona(baza, { ...baza, id });
  rerender();
  expect(result.current.copying(id)).toBe(false);
  expect(result.current.engine(id)?.get().rows).toHaveLength(baza.rows.length);
});

it("baza, która nie powstała, mówi edytorowi, żeby zabrał jej blok", async () => {
  createDatabase.mockResolvedValue({ ok: false, message: "Błąd" });
  const zabrane = vi.fn();
  window.addEventListener(DATABASE_FAILED, zabrane);
  const { result } = ekran();
  let id = "";
  act(() => void (id = result.current.newDatabase({ rowId: null }, "table")));
  await waitFor(() => expect(zabrane).toHaveBeenCalledOnce());
  expect((zabrane.mock.calls[0][0] as CustomEvent).detail).toBe(id);
  expect(result.current.engine(id)).toBeUndefined();
  window.removeEventListener(DATABASE_FAILED, zabrane);
});

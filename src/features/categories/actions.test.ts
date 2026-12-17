import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, revalidatePath } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, from, rpc }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));

import {
  createCategory,
  deleteCategory,
  moveCategory,
  setCategoryHidden,
  updateCategory,
} from "./actions";

const list = [
  {
    id: "c1000000-0000-4000-8000-000000000001",
    name: "Nauka",
    color: "#0070f3",
    position: 1,
    is_system: false,
    hidden: false,
  },
  {
    id: "c2000000-0000-4000-8000-000000000002",
    name: "Praca",
    color: "#15803d",
    position: 2,
    is_system: false,
    hidden: false,
  },
  {
    id: "c3000000-0000-4000-8000-000000000003",
    name: "Inne",
    color: "#525252",
    position: 3,
    is_system: true,
    hidden: false,
  },
];

let categories: ReturnType<typeof fakeTable>;

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ error: null });
  categories = fakeTable({ data: [{ id: list[0].id }], single: list[0] });
  from.mockImplementation(() => categories);
});

describe("createCategory", () => {
  it("redirects to /logowanie without a session", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(
      createCategory({ name: "X", color: "#0070f3" }),
    ).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("rejects an empty name, a name that is too long and a color outside the palette", async () => {
    expect((await createCategory({ name: "  ", color: "#0070f3" })).ok).toBe(
      false,
    );
    expect(
      (
        await createCategory({
          name: "e0000000-0000-4000-8000-000000000000".repeat(31),
          color: "#0070f3",
        })
      ).ok,
    ).toBe(false);
    expect((await createCategory({ name: "Ok", color: "#123456" })).ok).toBe(
      false,
    );
    expect(categories.insert).not.toHaveBeenCalled();
  });

  it("saves the trimmed name with position = max + 1", async () => {
    categories = fakeTable({ single: { position: 3, id: "new" } });
    const result = await createCategory({ name: " Sport ", color: "#7c3aed" });
    expect(result.ok).toBe(true);
    expect(categories.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: "u1",
        name: "Sport",
        color: "#7c3aed",
        position: 4,
        is_system: false,
      }),
    );
    expect(revalidatePath).toHaveBeenCalledWith("/kalendarz");
  });
});

describe("updateCategory / setCategoryHidden / deleteCategory", () => {
  it("updateCategory changes the name and color of the user's own category", async () => {
    await updateCategory({
      id: "c1000000-0000-4000-8000-000000000001",
      name: " Studia ",
      color: "#c2410c",
    });
    expect(categories.update).toHaveBeenCalledWith({
      name: "Studia",
      color: "#c2410c",
    });
  });

  it("updateCategory accepts the saved former color #0070f3", async () => {
    const result = await updateCategory({
      id: "c1000000-0000-4000-8000-000000000001",
      name: "Studia",
      color: "#0070f3",
    });
    expect(result.ok).toBe(true);
  });

  it("updateCategory on a system category returns ok: false", async () => {
    categories = fakeTable({ data: [{ id: list[2].id }], single: list[2] });
    expect(
      (
        await updateCategory({
          id: "c3000000-0000-4000-8000-000000000003",
          name: "Zmiana",
        })
      ).ok,
    ).toBe(false);
    expect(categories.update).not.toHaveBeenCalled();
  });

  it("setCategoryHidden also works on a system category", async () => {
    categories = fakeTable({ data: [{ id: list[2].id }], single: list[2] });
    expect(
      (
        await setCategoryHidden({
          id: "c3000000-0000-4000-8000-000000000003",
          hidden: true,
        })
      ).ok,
    ).toBe(true);
    expect(categories.update).toHaveBeenCalledWith({ hidden: true });
  });

  it("deleteCategory on a system category returns ok: false and deletes nothing", async () => {
    categories = fakeTable({ data: [{ id: list[2].id }], single: list[2] });
    expect(
      (await deleteCategory({ id: "c3000000-0000-4000-8000-000000000003" })).ok,
    ).toBe(false);
    expect(categories.delete).not.toHaveBeenCalled();
  });

  it("deleteCategory deletes the user's own category", async () => {
    expect(
      (await deleteCategory({ id: "c1000000-0000-4000-8000-000000000001" })).ok,
    ).toBe(true);
    expect(categories.delete).toHaveBeenCalled();
  });
});

describe("moveCategory", () => {
  it("calls the move_category rpc (the database swaps both rows at once)", async () => {
    const result = await moveCategory({ id: list[0].id, dir: 1 });
    expect(result.ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith("move_category", {
      p_id: list[0].id,
      p_dir: 1,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/kalendarz");
  });

  it("returns a message when the rpc fails", async () => {
    rpc.mockResolvedValue({ error: { message: "boom" } });
    expect((await moveCategory({ id: list[0].id, dir: -1 })).ok).toBe(false);
  });
});

describe("no matching row", () => {
  it("setCategoryHidden / updateCategory / deleteCategory return ok: false", async () => {
    categories = fakeTable({ data: [], single: list[0] });
    expect(
      (await setCategoryHidden({ id: list[0].id, hidden: true })).ok,
    ).toBe(false);
    expect((await updateCategory({ id: list[0].id, name: "Nowa" })).ok).toBe(
      false,
    );
    expect((await deleteCategory({ id: list[0].id })).ok).toBe(false);
  });
});

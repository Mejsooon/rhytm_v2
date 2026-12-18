import { beforeEach, describe, expect, it, vi } from "vitest";

// Deleting and restoring the account (requestAccountDeletion, restoreAccount): a separate file, because it needs from()
// and storage
const { getUser, signOut, revalidatePath, queries, profileResults, remove } =
  vi.hoisted(() => ({
    getUser: vi.fn(),
    signOut: vi.fn(),
    revalidatePath: vi.fn(),
    // Every from() call: the table, the operation and its arguments
    queries: [] as {
      table: string;
      operation: string;
      values?: unknown;
      eq?: [string, unknown];
    }[],
    // Results of successive update().select().maybeSingle() on profiles
    profileResults: vi.fn(),
    remove: vi.fn(),
  }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser, signOut },
    from: (table: string) => ({
      update: (values: unknown) => {
        const query: (typeof queries)[number] = {
          table,
          operation: "update",
          values,
        };
        queries.push(query);
        return {
          eq: (column: string, value: unknown) => {
            query.eq = [column, value];
            const result = Promise.resolve({ data: null, error: null });
            return Object.assign(result, {
              select: () => ({ maybeSingle: profileResults }),
            });
          },
        };
      },
      delete: () => {
        const query: (typeof queries)[number] = { table, operation: "delete" };
        queries.push(query);
        return {
          eq: async (column: string, value: unknown) => {
            query.eq = [column, value];
            // An old database: the push_subscriptions table does not exist yet
            return { error: { code: "42P01" } };
          },
        };
      },
    }),
    storage: { from: () => ({ remove }) },
  }),
}));
vi.mock("@/lib/auth/hibp", () => ({ isPasswordPwned: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

import { requestAccountDeletion, restoreAccount } from "./account-actions";

beforeEach(() => {
  vi.clearAllMocks();
  queries.length = 0;
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  signOut.mockResolvedValue({ error: null });
  remove.mockResolvedValue({ error: null });
});

describe("requestAccountDeletion", () => {
  it("a wrong word gives a message, nothing is saved and nobody is signed out", async () => {
    expect(await requestAccountDeletion("usun")).toEqual({
      ok: false,
      message: "Wpisz USUŃ, żeby potwierdzić.",
    });
    expect(queries).toEqual([]);
    expect(getUser).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("without a session: /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(requestAccountDeletion("USUŃ")).rejects.toThrow(
      "REDIRECT:/logowanie",
    );
  });

  it("a save error (such as an old database) gives a message, no device, photo or sign-out changes", async () => {
    profileResults.mockResolvedValue({
      data: null,
      error: { code: "42703" },
    });
    expect(await requestAccountDeletion("USUŃ")).toEqual({
      ok: false,
      message: "Nie udało się usunąć konta. Spróbuj ponownie.",
    });
    expect(queries).toHaveLength(1);
    expect(remove).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("zero changed rows gives the same message", async () => {
    profileResults.mockResolvedValue({ data: null, error: null });
    expect(await requestAccountDeletion("USUŃ")).toEqual({
      ok: false,
      message: "Nie udało się usunąć konta. Spróbuj ponownie.",
    });
    expect(signOut).not.toHaveBeenCalled();
  });

  it("success (\" usuń \" in lower case): save, push devices, photo, sign-out everywhere and `/logowanie?konto=usuniete`", async () => {
    profileResults.mockResolvedValue({
      data: { avatar_path: "u1/zdjecie.webp" },
      error: null,
    });
    await expect(requestAccountDeletion(" usuń ")).rejects.toThrow(
      "REDIRECT:/logowanie?konto=usuniete",
    );

    expect(queries[0]).toMatchObject({
      table: "profiles",
      operation: "update",
      eq: ["user_id", "u1"],
    });
    expect(
      typeof (queries[0].values as { deletion_requested_at: unknown })
        .deletion_requested_at,
    ).toBe("string");
    // A failed device removal (no table) does not stop anything
    expect(queries[1]).toEqual({
      table: "push_subscriptions",
      operation: "delete",
      eq: ["user_id", "u1"],
    });
    expect(remove).toHaveBeenCalledWith(["u1/zdjecie.webp"]);
    expect(queries[2]).toEqual({
      table: "profiles",
      operation: "update",
      values: { avatar_path: null },
      eq: ["user_id", "u1"],
    });
    expect(signOut).toHaveBeenCalledWith({ scope: "global" });
  });

  it("a failed photo file removal keeps avatar_path, signs out and redirects anyway", async () => {
    profileResults.mockResolvedValue({
      data: { avatar_path: "u1/zdjecie.webp" },
      error: null,
    });
    remove.mockResolvedValue({ error: { message: "storage" } });
    await expect(requestAccountDeletion("USUŃ")).rejects.toThrow(
      "REDIRECT:/logowanie?konto=usuniete",
    );
    expect(remove).toHaveBeenCalledWith(["u1/zdjecie.webp"]);
    expect(queries).toHaveLength(2);
    expect(signOut).toHaveBeenCalledWith({ scope: "global" });
  });

  it("without a photo: no Storage", async () => {
    profileResults.mockResolvedValue({
      data: { avatar_path: null },
      error: null,
    });
    await expect(requestAccountDeletion("USUŃ")).rejects.toThrow(
      "REDIRECT:/logowanie?konto=usuniete",
    );
    expect(remove).not.toHaveBeenCalled();
    expect(queries).toHaveLength(2);
    expect(signOut).toHaveBeenCalledWith({ scope: "global" });
  });
});

describe("restoreAccount", () => {
  it("success: deletion_requested_at = null, the screen stays", async () => {
    profileResults.mockResolvedValue({ data: { user_id: "u1" }, error: null });
    expect(await restoreAccount()).toEqual({ ok: true });
    expect(queries).toEqual([
      {
        table: "profiles",
        operation: "update",
        values: { deletion_requested_at: null },
        eq: ["user_id", "u1"],
      },
    ]);
  });

  it("an error gives a message", async () => {
    profileResults.mockResolvedValue({ data: null, error: { code: "500" } });
    expect(await restoreAccount()).toEqual({
      ok: false,
      message: "Nie udało się przywrócić konta. Spróbuj ponownie.",
    });
  });

  it("without a session: /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(restoreAccount()).rejects.toThrow("REDIRECT:/logowanie");
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/ustawienia/kosz", useRouter: () => ({ push: vi.fn() }), redirect: vi.fn() }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/features/pages/actions", () => ({ loadTrash: vi.fn() }));
vi.mock("@/features/settings/trash-list", () => ({ TrashList: () => null }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/components/shell/module-header", () => ({ ModuleHeader: () => null }));

import KoszPage from "./page";

describe("Kosz (web)", () => {
  it("kontener na całą szerokość do 1400 px, bez centrowania, odstęp 20 px", () => {
    render(<KoszPage />);
    const kontener = screen.getByRole("heading", { name: "Kosz" }).parentElement!.parentElement!;
    expect(kontener).toHaveClass("max-w-[1400px]", "gap-5");
    expect(kontener).not.toHaveClass("mx-auto");
  });
});

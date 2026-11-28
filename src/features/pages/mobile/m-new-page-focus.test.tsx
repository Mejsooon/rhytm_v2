import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { MNewPage } from "./m-new-page";

describe("„Nowa strona” na telefonie", () => {
  it("po otwarciu fokus jest w arkuszu", () => {
    render(<MNewPage selected="empty" name="" busy={false} onSelect={vi.fn()} onNameChange={vi.fn()} onCancel={vi.fn()} onCreate={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "Nowa strona" })).toHaveFocus();
  });
});

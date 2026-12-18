import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { saveFile, toastError } = vi.hoisted(() => ({ saveFile: vi.fn(), toastError: vi.fn() }));
vi.mock("../view/download-csv", () => ({ saveFile }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import type { DocBlock } from "../doc-model";
import { BlockContext, type BlockContextValue, type EditorHost } from "./host";
import { docImages, downloadImage, ImagePreview } from "./image-preview";

const imageBlock = (id: string, url: string, name = "", caption = ""): DocBlock => ({ id, type: "image", props: { url, name, caption } });
const doc: DocBlock[] = [
  imageBlock("a", "img:u/a.png", "Ogród.png", "Ogród"),
  { id: "lista", type: "toggleListItem", children: [imageBlock("b", "img:u/b.jpg", "", "Rzut")] },
  imageBlock("puste", ""),
];
const host = { imageUrl: vi.fn(async (path: string) => `https://pliki.test/${path}`) } as unknown as EditorHost;
const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockResolvedValue({ ok: true, blob: async () => new Blob(["x"]) });
  vi.stubGlobal("fetch", fetchMock);
});

it("arrows move between uploaded images, also nested ones; Esc closes", async () => {
  const u = userEvent.setup();
  const onClose = vi.fn();
  render(
    <BlockContext value={{ host } as BlockContextValue}>
      <ImagePreview images={docImages(doc)} start="a" onClose={onClose} />
    </BlockContext>,
  );
  expect(await screen.findByAltText("Ogród")).toBeTruthy();
  await u.keyboard("{ArrowLeft}");
  expect(screen.getByAltText("Ogród")).toBeTruthy();
  await u.keyboard("{ArrowRight}");
  const image = await screen.findByAltText("Rzut");
  expect(image.getAttribute("src")).toBe("https://pliki.test/u/b.jpg");
  expect((screen.getByRole("button", { name: "Następne zdjęcie" }) as HTMLButtonElement).disabled).toBe(true);

  fireEvent.load(image);
  await u.click(image);
  expect(screen.getByText("150%")).toBeTruthy();
  await u.click(image);
  expect(screen.getByText("100%")).toBeTruthy();
  await u.keyboard("{Escape}");
  expect(onClose).toHaveBeenCalledOnce();
});

it("downloads under the file name, without one as \"zdjecie\", and an error says it failed", async () => {
  await downloadImage(host, { path: "u/a.png", name: "Ogród.png" });
  await downloadImage(host, { path: "u/b.jpg", name: "" });
  expect(saveFile.mock.calls.map(([, name]) => name)).toEqual(["Ogród.png", "zdjecie.jpg"]);
  fetchMock.mockResolvedValue({ ok: false });
  await downloadImage(host, { path: "u/a.png", name: "Ogród.png" });
  await waitFor(() => expect(toastError).toHaveBeenCalledOnce());
  expect(saveFile).toHaveBeenCalledTimes(2);
});

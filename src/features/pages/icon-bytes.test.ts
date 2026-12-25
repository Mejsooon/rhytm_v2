import sharp from "sharp";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { iconPngBytes } from "./icon-bytes";

const photo = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#3f7350" } });
const sizeOf = async (bytes: Buffer | null) => {
  const { format, width, height } = await sharp(bytes!).metadata();
  return [format, width, height];
};

it("makes a PNG of at most 128 px, enlarging only an SVG", async () => {
  expect(await sizeOf(await iconPngBytes(await photo(600, 300).jpeg().toBuffer()))).toEqual(["png", 128, 64]);
  expect(await sizeOf(await iconPngBytes(await photo(20, 20).webp().toBuffer()))).toEqual(["png", 20, 20]);
  expect(await sizeOf(await iconPngBytes(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16"/></svg>')))).toEqual(["png", 128, 128]);
});

it("refuses other files", async () => {
  expect(await iconPngBytes(await photo(20, 20).gif().toBuffer())).toBeNull();
  expect(await iconPngBytes(Buffer.from("nazwa,cena"))).toBeNull();
});

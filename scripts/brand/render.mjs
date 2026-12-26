// Draws every image of the brand in public/ from its sources: src/components/brand/logo-paths.ts (the mark),
// src/components/brand/line-art.ts (the landscape and the assistant) and app-icon.svg (the icon of the installed app).
// Usage: node scripts/brand/render.mjs
// After a change raise ?v= in src/app/layout.tsx, src/app/manifest.ts, public/sw.js and supabase/templates, because the
// browser remembers an image by its address.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import sharp from "sharp";

import { figure, landscape } from "../../src/components/brand/line-art.ts";
import { MARK, SMALL_MARK, WORDMARK } from "../../src/components/brand/logo-paths.ts";

const PUBLIC = new URL("../../public/", import.meta.url);
const APP_ICON = readFileSync(new URL("app-icon.svg", import.meta.url));

const element = ({ d, fill = "none", stroke, width = 1, opacity = 1 }) =>
  `<path d="${d}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${+width.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"` : ""}${opacity === 1 ? "" : ` opacity="${opacity}"`}/>`;
const svg = (content, w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${content}</svg>`;
const draw = (shapes) => shapes.map(element).join("");
const mark = (paths) => paths.map(([color, d]) => `<path fill="${color}" fill-rule="evenodd" d="${d}"/>`).join("");

const save = (name, data) => writeFileSync(new URL(name, PUBLIC), data);
// The density keeps the edges sharp: the drawing is turned into pixels at its final size or larger
const png = (source, w, h = w) => sharp(Buffer.from(source), { density: 288 }).resize(w, h).png({ compressionLevel: 9 }).toBuffer();

// An .ico file is a list of PNG images with a header
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const at = 6 + 16 * i;
    header.writeUInt8(size, at);
    header.writeUInt8(size, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(data.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map(({ data }) => data)]);
}

const smallMark = svg(mark(SMALL_MARK), 256, 256);
save("icons/tab.png", await png(smallMark, 192));
save("favicon.ico", ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(smallMark, size) })))));

for (const [name, size] of [["icon-192", 192], ["icon-512", 512], ["maskable-512", 512], ["apple-touch-icon", 180]]) {
  // iOS paints transparent pixels black, so the background has no alpha channel
  save(`icons/${name}.png`, await sharp(APP_ICON).resize(size, size).removeAlpha().png({ compressionLevel: 9 }).toBuffer());
}
// Android shows only the shape of this one, in the status bar
const head = figure(1.2, 1.2, 1, { body: false }).map((shape) => (shape.stroke ? { ...shape, fill: "none", stroke: "#fff", width: 2 } : { ...shape, fill: "#fff" }));
save("icons/badge.png", await png(svg(`<g transform="translate(1.8 2.8)">${draw(head)}</g>`, 32, 32), 96));

const STRIP = { w: 2560, h: 108 };
["night", "dawn", "day"].forEach((name, time) => {
  const { w, h } = STRIP;
  const clouds = [[0.1, 0.4, 0.9], [0.3, 0.62, 0.8], [0.5, 0.3, 1], [0.62, 0.6, 0.9], [0.74, 0.4, 1], [0.82, 0.6, 0.7], [0.95, 0.32, 0.8]];
  const view = landscape(time, w, h, { horizon: 0.5, unit: 0.55, sunX: 1 - 330 / w, sunRadius: 17, lift: 0.8, gap: 11, clouds });
  const assistant = figure(w - 150, 44, 1.75, { closed: time === 0, hand: time === 1 ? 1 : 0, eyes: time ? [-1, 0.6] : [0, 0] });
  save(`landscape/${name}.svg`, svg(draw([...view, ...assistant]), w, h));
  rmSync(new URL(`landscape/${name}.png`, PUBLIC), { force: true });
});

// The banner of the e-mails; mail programs do not show SVG
const mail = landscape(1, 1120, 360, { horizon: 0.66, unit: 1.1, sunX: 0.86, sunRadius: 36, lift: 1.6, clouds: [[0.12, 0.3, 1], [0.7, 0.24, 0.7]] });
const logo = `<g transform="translate(390 84) scale(${340 / 1108})">${mark(MARK)}<path fill="#101411" d="${WORDMARK}"/></g>`;
save("landscape/mail.png", await sharp(Buffer.from(svg(draw(mail) + logo, 1120, 360))).removeAlpha().png({ palette: true, quality: 95, compressionLevel: 9 }).toBuffer());

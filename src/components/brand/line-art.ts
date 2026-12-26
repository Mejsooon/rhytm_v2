// The line drawings: the landscape and the assistant. The same generator draws the mockups (docs/design/mockups), so a
// change of numbers here has to go there too. scripts/brand/render.mjs imports this file, so it has no aliases.

type Point = [number, number];
export type Shape = { d: string; fill?: string; stroke?: string; width?: number; opacity?: number };

const INK = "#101411";
const BODY = "#8CC49A";

const round = (v: number) => +v.toFixed(2);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mixColor = (a: string, b: string, t: number) => {
  const end = channels(b);
  return `#${channels(a).map((v, i) => Math.round(mix(v, end[i], t)).toString(16).padStart(2, "0")).join("")}`;
};
// The same number for the same seed, so the drawing never changes between frames
const random = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

// Night, dawn and day; the hills go from the farthest to the nearest
const TIMES = [
  { sky: "#0F1838", hills: ["#17234E", "#162B50", "#15344E", "#143D49"], line: "#6FC3A6", sun: "#FFE3A8", disc: "#FFF3D2", cloud: "#7F8CC4", stars: 1, height: 0.3 },
  { sky: "#FBE6D8", hills: ["#F4DFCD", "#E9E0C6", "#DAE0BF", "#C9DBB4"], line: "#2F7D4B", sun: "#E2603A", disc: "#FFD9BF", cloud: "#D99A7C", stars: 0, height: 0.1 },
  { sky: "#D6E7EE", hills: ["#DCEBE3", "#D3E7D3", "#C5DFC1", "#B5D6AE"], line: "#2F7D4B", sun: "#E2603A", disc: "#FFF3DC", cloud: "#8FB4C4", stars: 0, height: 0.34 },
];

// Colors change quickly between the times of day, because a half-way mix of two skies is grey
function colorsAt(time: number) {
  const i = Math.min(TIMES.length - 2, Math.floor(time));
  const part = time - i;
  const [from, to] = [TIMES[i], TIMES[i + 1]];
  const z = Math.max(0, Math.min(1, (part - 0.43) / 0.14));
  const eased = z * z * (3 - 2 * z);
  const color = (key: "sky" | "line" | "sun" | "disc" | "cloud") => mixColor(from[key], to[key], eased);
  return {
    sky: color("sky"),
    line: color("line"),
    sun: color("sun"),
    disc: color("disc"),
    cloud: color("cloud"),
    hills: from.hills.map((v, j) => mixColor(v, to.hills[j], eased)),
    stars: mix(from.stars, to.stars, part),
    height: mix(from.height, to.height, part),
  };
}

const circle = (x: number, y: number, r: number) =>
  `M${round(x - r)} ${round(y)}a${round(r)} ${round(r)} 0 1 1 ${round(2 * r)} 0a${round(r)} ${round(r)} 0 1 1 ${round(-2 * r)} 0Z`;
const roundedBox = (x: number, y: number, w: number, h: number, r: number) =>
  `M${round(x + r)} ${round(y)}h${round(w - 2 * r)}a${r} ${r} 0 0 1 ${r} ${r}v${round(h - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${r}h${round(2 * r - w)}a${r} ${r} 0 0 1 ${-r} ${-r}v${round(2 * r - h)}a${r} ${r} 0 0 1 ${r} ${-r}Z`;

export type LandscapeOptions = {
  // Where the horizon is, as a part of the height
  horizon: number;
  // Scale of lines and details
  unit: number;
  // Position of the sun as a part of the width, its radius, and how much higher than usual it stands
  sunX: number;
  sunRadius: number;
  lift: number;
  // Distance between the lines of a hill
  gap?: number;
  // x and y as parts of the width and of the sky, then the size
  clouds?: [number, number, number][];
  // How far the wind moved the clouds
  drift?: number;
};

const CLOUDS: [number, number, number][] = [[0.2, 0.34, 1], [0.56, 0.14, 1.25], [0.93, 0.3, 0.8]];
// Rows of hills: distance between the tops, how steep they are, and how low they start below the horizon
const ROWS: [number, number, number][] = [[620, 90, 0], [520, 95, 0.16], [680, 120, 0.36], [760, 110, 0.62]];

// `time`: 0 night, 1 dawn, 2 day
export function landscape(time: number, w: number, h: number, options: LandscapeOptions): Shape[] {
  const { unit: u, sunX, sunRadius, lift, drift = 0, clouds = CLOUDS } = options;
  const colors = colorsAt(time);
  const horizon = h * options.horizon;
  const gap = (options.gap ?? 13) * u;
  const shapes: Shape[] = [{ d: `M0 0h${w}v${h}H0Z`, fill: colors.sky }];

  if (colors.stars > 0.02) {
    const count = Math.round((w * horizon) / 9000 / u);
    for (let i = 0; i < count; i++) {
      const x = random(i + 1) * w;
      const y = random(i + 77) * horizon * 0.92;
      const size = (i % 5 ? 1.1 : 3.6) * u;
      shapes.push(
        i % 5
          ? { d: circle(x, y, size), fill: "#fff", opacity: round(colors.stars * (0.35 + random(i) * 0.5)) }
          : { d: `M${round(x - size)} ${round(y)}h${round(2 * size)}M${round(x)} ${round(y - size)}v${round(2 * size)}`, stroke: colors.sun, width: 1.2 * u, opacity: round(colors.stars * 0.9) },
      );
    }
  }

  const sun: Point = [w * sunX, horizon - colors.height * lift * horizon];
  shapes.push(
    { d: circle(...sun, sunRadius * 1.72), stroke: colors.sun, width: u, opacity: 0.16 },
    { d: circle(...sun, sunRadius * 1.36), stroke: colors.sun, width: u, opacity: 0.3 },
    { d: circle(...sun, sunRadius), fill: colors.disc, stroke: colors.sun, width: 2.5 * u },
  );

  const moved = drift % (w + 400 * u);
  clouds.forEach(([cloudX, cloudY, size], i) => {
    let x = cloudX * w + moved * (1 - i * 0.2);
    if (x > w + 200 * u) x -= w + 400 * u;
    for (let j = 0; j < 3 + (i % 2); j++) {
      const half = (70 + 80 * random(i * 7 + j + 3)) * u * size * (j === 0 ? 0.55 : 1);
      const shift = (random(i * 5 + j) - 0.5) * 60 * u * size;
      shapes.push({ d: `M${round(x + shift - half)} ${round(cloudY * horizon + j * 11 * u * size)}h${round(2 * half)}`, stroke: colors.cloud, width: 2 * u, opacity: colors.stars > 0.5 ? 0.5 : 0.75 });
    }
  });

  ROWS.forEach(([spacing, drop, down], row) => {
    const count = Math.max(1, Math.round(w / (spacing * u)));
    const step = w / count;
    const hills: [x: number, top: number, order: number][] = [];
    for (let k = -1; k <= count; k++) {
      const m = (k + count) % count;
      const order = random(m * 3 + row * 17 + 5);
      hills.push([(k + 0.5 + (row % 2 ? 0.5 : 0) + (order - 0.5) * 0.3) * step, horizon + down * (h - horizon) + (random(m + row * 9 + 2) - 0.5) * drop * u * 0.5, order]);
    }
    if (row % 2) hills.push([hills[0][0] + step * (count + 1), hills[0][1], hills[0][2]]);
    hills.sort((a, b) => a[2] - b[2]);
    for (const [x, top] of hills) {
      const radius = (step * 0.62) ** 2 / (2 * drop * u);
      const [left, right] = [-12, w + 12];
      // A parabola as one quadratic curve
      const curve = (y: number, r: number) => {
        const at = (px: number) => y + (px - x) ** 2 / (2 * r);
        const middle = (left + right) / 2;
        return `M${left} ${round(at(left))}Q${round(middle)} ${round(at(left) + ((left - x) / r) * (middle - left))} ${right} ${round(at(right))}`;
      };
      shapes.push({ d: `${curve(top, radius)}V${h + 12}H${left}Z`, fill: colors.hills[row] });
      for (let i = 0; i < 9; i++) {
        const y = top + gap * i * (1 + i * 0.13);
        if (y > h) break;
        shapes.push({ d: curve(y, radius * (1 + i * 0.1)), stroke: colors.line, width: (i ? 1.25 : 2.25) * u, opacity: round(i ? 0.46 - 0.04 * i : 1) });
      }
    }
  });
  return shapes;
}

export type FigureOptions = {
  eyes?: Point;
  closed?: boolean;
  // 0 none, 1 and 2 the two frames of waving
  hand?: number;
  body?: boolean;
  sad?: boolean;
};

// The assistant: x, y is the top left corner of the head (26 × 24 units), `k` is one unit in pixels
export function figure(x: number, y: number, k: number, { eyes = [0, 0], closed = false, hand = 0, body = true, sad = false }: FigureOptions = {}): Shape[] {
  const shapes: Shape[] = [];
  const width = 1.35 * k;
  if (hand) {
    const shift = hand === 2 ? 3 : 0;
    const d = `M${round(x + 20 * k)} ${round(y + 29.5 * k)}q${round((10 + shift) * k)} ${round(-0.5 * k)} ${round((11.8 + shift) * k)} ${round((-17 + shift * 0.4) * k)}`;
    shapes.push({ d, stroke: INK, width: 7.4 * k }, { d, stroke: BODY, width: 4.7 * k });
  }
  if (body) {
    shapes.push({
      d: `M${round(x + 1.5 * k)} ${round(y + 90 * k)}V${round(y + 30 * k)}q0 ${round(-8 * k)} ${round(8 * k)} ${round(-8 * k)}h${round(7 * k)}q${round(8 * k)} 0 ${round(8 * k)} ${round(8 * k)}V${round(y + 90 * k)}Z`,
      fill: BODY,
      stroke: INK,
      width,
    });
  }
  shapes.push({ d: roundedBox(x, y, 26 * k, 24 * k, 8.2 * k), fill: "#fff", stroke: INK, width });
  if (sad) {
    shapes.push({ d: `M${round(x + 6.2 * k)} ${round(y + 7.6 * k)}l${3.6 * k} ${-1.7 * k}M${round(x + 19.8 * k)} ${round(y + 7.6 * k)}l${-3.6 * k} ${-1.7 * k}`, stroke: INK, width: 1.2 * k });
  }
  for (const left of [8, 16]) {
    shapes.push(
      closed
        ? { d: `M${round(x + (left - 0.6 + eyes[0]) * k)} ${round(y + (12.4 + eyes[1]) * k)}q${round(1.9 * k)} ${round(1.5 * k)} ${round(3.8 * k)} 0`, stroke: INK, width: 1.5 * k }
        : { d: roundedBox(x + (left - 0.1 + eyes[0]) * k, y + (8.2 + eyes[1]) * k, 3.1 * k, 6.6 * k, 1.5 * k), fill: INK },
    );
  }
  return shapes;
}

export function paint(ctx: CanvasRenderingContext2D, shapes: Shape[]) {
  ctx.lineCap = ctx.lineJoin = "round";
  for (const { d, fill, stroke, width = 1, opacity = 1 } of shapes) {
    const path = new Path2D(d);
    ctx.globalAlpha = opacity;
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(path);
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke(path);
    }
  }
  ctx.globalAlpha = 1;
}

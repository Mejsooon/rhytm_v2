import { describe, expect, it } from "vitest";

import { encodeWav, MAX_WAV_BYTES, SAMPLE_RATE, wavSeconds } from "./wav";

const second = () => encodeWav(new Float32Array(SAMPLE_RATE));
const changed = (change: (view: DataView) => void) => {
  const wav = second();
  change(new DataView(wav.buffer));
  return wav;
};

describe("encodeWav", () => {
  it("writes a recording that wavSeconds accepts", () => {
    expect(wavSeconds(second())).toBe(1);
    expect(wavSeconds(encodeWav(new Float32Array(SAMPLE_RATE / 2)))).toBe(0.5);
    // Also as a part of a bigger buffer
    const wav = second();
    const bigger = new Uint8Array(wav.length + 7);
    bigger.set(wav, 7);
    expect(wavSeconds(bigger.subarray(7))).toBe(1);
  });

  it("cuts at two minutes", () => {
    const wav = encodeWav(new Float32Array(121 * SAMPLE_RATE));
    expect(wav.length).toBe(MAX_WAV_BYTES);
    expect(wavSeconds(wav)).toBe(120);
  });

  it("clamps too loud samples instead of wrapping them around", () => {
    const view = new DataView(encodeWav(Float32Array.of(2, 1, 0, -1, -2)).buffer);
    expect([0, 1, 2, 3, 4].map((i) => view.getInt16(44 + 2 * i, true))).toEqual([32767, 32767, 0, -32767, -32767]);
  });
});

describe("wavSeconds refuses", () => {
  it.each<[string, () => Uint8Array]>([
    ["nothing", () => new Uint8Array()],
    ["a cut header", () => second().slice(0, 43)],
    ["a header alone", () => encodeWav(new Float32Array())],
    ["44.1 kHz", () => changed((v) => v.setUint32(24, 44_100, true))],
    ["stereo", () => changed((v) => v.setUint16(22, 2, true))],
    ["8 bit", () => changed((v) => v.setUint16(34, 8, true))],
    ["a format other than PCM", () => changed((v) => v.setUint16(20, 3, true))],
    ["no RIFF", () => changed((v) => v.setUint8(0, 0))],
    ["no WAVE", () => changed((v) => v.setUint8(8, 0))],
    ["no fmt", () => changed((v) => v.setUint8(12, 0))],
    ["no data", () => changed((v) => v.setUint8(36, 0))],
    ["less sound promised than sent", () => changed((v) => v.setUint32(40, 2 * SAMPLE_RATE - 2, true))],
    ["more sound promised than sent", () => changed((v) => v.setUint32(40, 2 * SAMPLE_RATE + 2, true))],
    ["a cut body", () => second().slice(0, -2)],
    ["half a sample", () => {
      const wav = new Uint8Array(45);
      wav.set(encodeWav(new Float32Array()));
      new DataView(wav.buffer).setUint32(4, 37, true);
      new DataView(wav.buffer).setUint32(40, 1, true);
      return wav;
    }],
    ["more than two minutes", () => {
      const wav = new Uint8Array(MAX_WAV_BYTES + 2);
      wav.set(encodeWav(new Float32Array(120 * SAMPLE_RATE)));
      new DataView(wav.buffer).setUint32(4, wav.length - 8, true);
      new DataView(wav.buffer).setUint32(40, wav.length - 44, true);
      return wav;
    }],
  ])("%s", (_name, wav) => expect(wavSeconds(wav())).toBeNull());
});

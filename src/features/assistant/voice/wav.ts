// The one format of a voice message: PCM, mono, 16 bit, 16 kHz, with a header of 44 bytes. The browser writes it, the
// server checks it.
export const SAMPLE_RATE = 16_000;
export const MAX_VOICE_SECONDS = 120;
// One message can be dictated in many parts
export const MAX_NOTE_SECONDS = 3600;
const HEADER_BYTES = 44;
const SAMPLE_BYTES = 2;
export const MAX_WAV_BYTES = HEADER_BYTES + MAX_VOICE_SECONDS * SAMPLE_RATE * SAMPLE_BYTES;

function headerOf(dataBytes: number): Uint8Array<ArrayBuffer> {
  const header = new Uint8Array(HEADER_BYTES);
  const view = new DataView(header.buffer);
  const name = (at: number, text: string) => header.set(new TextEncoder().encode(text), at);
  name(0, "RIFF");
  view.setUint32(4, HEADER_BYTES - 8 + dataBytes, true);
  name(8, "WAVE");
  name(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * SAMPLE_BYTES, true);
  view.setUint16(32, SAMPLE_BYTES, true);
  view.setUint16(34, 8 * SAMPLE_BYTES, true);
  name(36, "data");
  view.setUint32(40, dataBytes, true);
  return header;
}

export function encodeWav(samples: Float32Array): Uint8Array<ArrayBuffer> {
  const kept = samples.subarray(0, MAX_VOICE_SECONDS * SAMPLE_RATE);
  const wav = new Uint8Array(HEADER_BYTES + kept.length * SAMPLE_BYTES);
  wav.set(headerOf(kept.length * SAMPLE_BYTES));
  const view = new DataView(wav.buffer);
  kept.forEach((sample, i) => view.setInt16(HEADER_BYTES + i * SAMPLE_BYTES, Math.max(-1, Math.min(1, sample)) * 32767, true));
  return wav;
}

// null = not exactly our format, empty, too long, or the header tells another length than the file has
export function wavSeconds(bytes: Uint8Array): number | null {
  const dataBytes = bytes.length - HEADER_BYTES;
  if (dataBytes <= 0 || dataBytes % SAMPLE_BYTES !== 0 || bytes.length > MAX_WAV_BYTES) return null;
  // Only one header is right for a file of this length
  return headerOf(dataBytes).every((byte, i) => byte === bytes[i]) ? dataBytes / SAMPLE_BYTES / SAMPLE_RATE : null;
}

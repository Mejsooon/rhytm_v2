import { beforeEach, describe, expect, it, vi } from "vitest";

import { startRecording } from "./record";
import { wavSeconds } from "./wav";

const track = { stop: vi.fn(() => recorder?.state === "recording" && recorder.stop()) };
const onEnded = vi.fn();
const contexts: FakeContext[] = [];

class FakeContext {
  closed = 0;
  constructor() {
    contexts.push(this);
  }
  resume = () => Promise.resolve();
  createAnalyser = () => ({ fftSize: 4, getFloatTimeDomainData: (samples: Float32Array) => samples.fill(0.1) });
  createMediaStreamSource = () => ({ connect: () => {} });
  decodeAudioData = async (bytes: ArrayBuffer) => {
    if (bytes.byteLength === 0) throw new DOMException("", "EncodingError");
    return { duration: 0.5 };
  };
  close = () => (this.closed++ ? Promise.reject(new DOMException("", "InvalidStateError")) : Promise.resolve());
}
class FakeOffline {
  destination = {};
  constructor(
    readonly channels: number,
    readonly length: number,
  ) {}
  createBufferSource = () => ({ connect: () => {}, start: () => {} });
  startRendering = async () => ({ getChannelData: () => new Float32Array(this.length) });
}
let sound = "sound";
class FakeRecorder extends EventTarget {
  state = "inactive";
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    queueMicrotask(() => {
      this.dispatchEvent(Object.assign(new Event("dataavailable"), { data: new Blob([sound]) }));
      this.dispatchEvent(new Event("stop"));
    });
  }
}
let recorder: FakeRecorder | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  contexts.length = 0;
  recorder = undefined;
  sound = "sound";
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [track] }) } });
  vi.stubGlobal("AudioContext", FakeContext);
  vi.stubGlobal("OfflineAudioContext", FakeOffline);
  vi.stubGlobal("MediaRecorder", function () {
    return (recorder = new FakeRecorder());
  });
});
const expectOff = () => {
  expect(track.stop).toHaveBeenCalled();
  expect(contexts.every((context) => context.closed > 0)).toBe(true);
};

describe("startRecording", () => {
  it("finishes with our WAV and everything off", async () => {
    const recording = await startRecording(onEnded);
    expect(recording.level()).toBeGreaterThan(0);
    expect(track.stop).not.toHaveBeenCalled();
    expect(wavSeconds(await recording.finish())).toBe(0.5);
    expectOff();
    expect(onEnded).not.toHaveBeenCalled();
  });

  it("finishes also when the microphone was unplugged before", async () => {
    const recording = await startRecording(onEnded);
    recorder!.stop();
    await vi.waitFor(() => expect(onEnded).toHaveBeenCalledOnce());
    expect(wavSeconds(await recording.finish())).toBe(0.5);
    expect(onEnded).toHaveBeenCalledOnce();
  });

  it("is off after a cancel, also a second one", async () => {
    const recording = await startRecording(onEnded);
    recording.cancel();
    recording.cancel();
    expectOff();
    // Stopped tracks stop the recorder too
    await new Promise((resolve) => setTimeout(resolve));
    expect(onEnded).not.toHaveBeenCalled();
  });

  it("is off when the sound cannot be read", async () => {
    sound = "";
    await expect((await startRecording(onEnded)).finish()).rejects.toThrow();
    expectOff();
  });

  it("is off when the browser cannot record", async () => {
    vi.stubGlobal("MediaRecorder", class {
      constructor() {
        throw new DOMException("", "NotSupportedError");
      }
    });
    await expect(startRecording(onEnded)).rejects.toThrow();
    expectOff();
  });
});

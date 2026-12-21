import { encodeWav, SAMPLE_RATE } from "./wav";

// level: how loud it is now, 0 to 1. finish and cancel both turn the microphone off.
export type Recording = { level(): number; finish(): Promise<Uint8Array<ArrayBuffer>>; cancel(): void };

// Speech rarely gets above a fifth of the full scale
const LEVEL_GAIN = 5;

// Rejects with the error of getUserMedia. onEnded: it stopped by itself, for example because the microphone was unplugged;
// what was heard until then waits for finish.
export async function startRecording(onEnded: () => void): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  let context: AudioContext | undefined;
  let expected = false;
  function off() {
    expected = true;
    stream.getTracks().forEach((track) => track.stop());
    // Rejects when it is closed already
    context?.close().catch(() => {});
  }
  try {
    context = new AudioContext();
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(stream).connect(analyser);
    // It can start suspended, when the permission took long; rejects when it is closed first
    context.resume().catch(() => {});
    const samples = new Float32Array(analyser.fftSize);

    const recorder = new MediaRecorder(stream);
    const parts: Blob[] = [];
    recorder.addEventListener("dataavailable", (e) => parts.push(e.data));
    const stopped = new Promise((resolve) => recorder.addEventListener("stop", resolve));
    recorder.addEventListener("stop", () => {
      if (!expected) onEnded();
    });
    recorder.start();

    return {
      level() {
        analyser.getFloatTimeDomainData(samples);
        const power = samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length;
        return Math.min(1, Math.sqrt(power) * LEVEL_GAIN);
      },
      async finish() {
        expected = true;
        try {
          if (recorder.state !== "inactive") recorder.stop();
          await stopped;
          stream.getTracks().forEach((track) => track.stop());
          return await toWav(new Blob(parts), context!);
        } finally {
          off();
        }
      },
      cancel: off,
    };
  } catch (error) {
    off();
    throw error;
  }
}

async function toWav(recorded: Blob, context: AudioContext): Promise<Uint8Array<ArrayBuffer>> {
  const sound = await context.decodeAudioData(await recorded.arrayBuffer());
  // One channel at our rate: the browser mixes and resamples
  const offline = new OfflineAudioContext(1, Math.ceil(sound.duration * SAMPLE_RATE), SAMPLE_RATE);
  const source = offline.createBufferSource();
  source.buffer = sound;
  source.connect(offline.destination);
  source.start();
  return encodeWav((await offline.startRendering()).getChannelData(0));
}

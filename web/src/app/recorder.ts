import { RECORDING_MOST_MS, SAMPLE_RATE } from "../model/recording";

// The microphone, for voice typing: opened inside the tap (iOS asks only then), recorded by the browser in whatever
// it records in (AAC on an iPhone, Opus elsewhere), and let go the moment the recording ends, so the browser's
// recording mark never outlives it. What was recorded stays in this page's memory.

/** This browser can record: a page opened over plain http has no microphone. */
export const canRecord = (): boolean =>
  typeof navigator.mediaDevices?.getUserMedia === "function" && typeof MediaRecorder !== "undefined" && typeof OfflineAudioContext !== "undefined";

/** The longest the microphone stays open after a recording ended. */
const LET_GO_MS = 500;

export interface Recording {
  /** How loud it is now, 0 to 1. */
  level(): number;
  /** Ends it. `samples` settles with what was said. */
  finish(): void;
  /** Ends it and drops what was said: `samples` settles with undefined. */
  cancel(): void;
  samples: Promise<Float32Array | undefined>;
}

/**
 * Opens the microphone and records. Called straight from a tap. Throws what the browser does when the microphone is
 * refused or there is none. It ends by itself at its longest, and when the system takes the microphone away (a call).
 */
export async function record(): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const letGo = () => stream.getTracks().forEach(track => track.stop());
  const chunks: Blob[] = [];
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream);
    recorder.start();
  } catch (error) {
    letGo();
    throw error;
  }
  const meter = levelOf(stream);
  let isCancelled = false;
  recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>(resolve => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => resolve();
  });
  const stop = () => {
    clearTimeout(limit);
    meter.close();
    if (recorder.state === "inactive") return letGo();
    recorder.stop();
    // The microphone goes once the browser has closed the file, as Safari takes a moment to; never later than this.
    setTimeout(letGo, LET_GO_MS);
  };
  const limit = setTimeout(stop, RECORDING_MOST_MS);
  return {
    level: meter.level,
    finish: stop,
    cancel() {
      isCancelled = true;
      stop();
    },
    samples: stopped.then(() => {
      stop();
      return isCancelled ? undefined : decode(new Blob(chunks, { type: recorder.mimeType }));
    }),
  };
}

/** The recording as samples at the rate the model hears: the browser resamples as it decodes. */
async function decode(recorded: Blob): Promise<Float32Array> {
  if (!recorded.size) return new Float32Array();
  const audio = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(await recorded.arrayBuffer());
  const first = audio.getChannelData(0);
  if (audio.numberOfChannels === 1) return first;
  const second = audio.getChannelData(1);
  return first.map((sample, i) => (sample + second[i]!) / 2);
}

/** A level meter on the stream; one the browser cannot make reads as silence, and the recording goes on. */
function levelOf(stream: MediaStream): { level(): number; close(): void } {
  try {
    const context = new AudioContext();
    void context.resume().catch(() => {});
    // Nothing is played: the analyser is connected to no speaker.
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const now = new Float32Array(analyser.fftSize);
    return {
      level() {
        analyser.getFloatTimeDomainData(now);
        const rms = Math.sqrt(now.reduce((sum, sample) => sum + sample ** 2, 0) / now.length);
        // Speech sits between about -50 and -10 dB: spread over the meter.
        return Math.max(0, Math.min(1, (20 * Math.log10(rms || 1e-6) + 50) / 40));
      },
      close: () => void context.close().catch(() => {}),
    };
  } catch {
    return { level: () => 0, close() {} };
  }
}

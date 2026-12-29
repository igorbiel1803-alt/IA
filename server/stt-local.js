import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";

// STT local grátis (Whisper tiny int8 via sherpa-onnx): o OpenRouter passou a
// exigir saldo para áudio mesmo nos modelos :free (402), então a transcrição
// roda no próprio servidor, sem chave, sem Google e sem beep.
const MODEL_DIR = path.join(os.tmpdir(), "ia-academy-whisper-tiny");
const BASE = "https://huggingface.co/csukuangfj/sherpa-onnx-whisper-tiny/resolve/main";
const FILES = ["tiny-encoder.int8.onnx", "tiny-decoder.int8.onnx", "tiny-tokens.txt"];
let recognizerPromise = null;

async function ensureModel() {
  fs.mkdirSync(MODEL_DIR, { recursive: true });
  for (const file of FILES) {
    const dest = path.join(MODEL_DIR, file);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 10000) continue;
    const r = await fetch(`${BASE}/${file}`);
    if (!r.ok) throw new Error(`modelo STT ${file}: ${r.status}`);
    fs.writeFileSync(dest + ".tmp", Buffer.from(await r.arrayBuffer()));
    fs.renameSync(dest + ".tmp", dest);
  }
}

async function recognizer() {
  if (!recognizerPromise) {
    recognizerPromise = (async () => {
      await ensureModel();
      const require = createRequire(import.meta.url);
      const sherpa = require("sherpa-onnx-node");
      return new sherpa.OfflineRecognizer({
        featConfig: { sampleRate: 16000, featureDim: 80 },
        modelConfig: {
          whisper: {
            encoder: path.join(MODEL_DIR, "tiny-encoder.int8.onnx"),
            decoder: path.join(MODEL_DIR, "tiny-decoder.int8.onnx"),
            language: "pt", task: "transcribe"
          },
          tokens: path.join(MODEL_DIR, "tiny-tokens.txt"),
          numThreads: 2, provider: "cpu", debug: 0
        }
      });
    })().catch(e => { recognizerPromise = null; throw e; });
  }
  return recognizerPromise;
}

export function parseWav(buf) {
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF") return null;
  let offset = 12, rate = 16000, channels = 1, bits = 16, data = null;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === "fmt ") {
      channels = buf.readUInt16LE(offset + 10);
      rate = buf.readUInt32LE(offset + 12);
      bits = buf.readUInt16LE(offset + 22);
    } else if (id === "data") {
      data = buf.subarray(offset + 8, offset + 8 + size);
      break;
    }
    offset += 8 + size + (size % 2);
  }
  if (!data || bits !== 16) return null;
  const frames = Math.floor(data.length / (2 * channels));
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) sum += data.readInt16LE((i * channels + c) * 2);
    mono[i] = sum / channels / 32768;
  }
  return { samples: resample(mono, rate), sampleRate: 16000 };
}

function resample(samples, rate) {
  if (rate === 16000) return samples;
  const out = new Float32Array(Math.floor(samples.length * 16000 / rate));
  for (let i = 0; i < out.length; i++) {
    const pos = i * rate / 16000, lo = Math.floor(pos), hi = Math.min(samples.length - 1, lo + 1);
    out[i] = samples[lo] + (samples[hi] - samples[lo]) * (pos - lo);
  }
  return out;
}

export async function transcribeLocal(buf, format) {
  let wave = format === "wav" ? parseWav(buf) : null;
  if (!wave && format === "mp3") {
    const { MPEGDecoder } = await import("mpg123-decoder");
    const decoder = new MPEGDecoder();
    await decoder.ready;
    const decoded = decoder.decode(buf);
    decoder.free();
    const ch = decoded.channelData[0];
    if (!ch?.length) throw new Error("mp3 sem amostras");
    wave = { samples: resample(ch, decoded.sampleRate), sampleRate: 16000 };
  }
  if (!wave?.samples?.length) throw new Error("formato de áudio não suportado localmente: " + format);
  const rec = await recognizer();
  const stream = rec.createStream();
  stream.acceptWaveform(wave);
  rec.decode(stream);
  return String(rec.getResult(stream)?.text || "").replace(/\s+/g, " ").trim();
}

export async function warmStt() { await recognizer(); return true; }
export function sttReady() { return Boolean(recognizerPromise); }

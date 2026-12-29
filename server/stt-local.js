import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

// STT local grátis: whisper.cpp tiny quantizado (q5_1, modelo de 32 MB),
// compilado no build do Render por scripts/build-whisper.sh.
// Por que não sherpa-onnx: medido em 2026-12-29, o Whisper tiny int8 via
// sherpa usava 481 MB de RSS ao carregar e 558 MB ao transcrever; mesmo em
// processo filho, pai+filho passavam dos 512 MB do Render grátis e o OOM
// derrubava o servidor inteiro (502 em /api/transcribe/test, root fora).
// whisper.cpp medido no mesmo áudio pt: filho com ~129 MB de RSS, pai Node
// com ~87 MB = ~216 MB no total, sobra metade do plano. Transcreveu certo
// voz sintética ("Oi, Igor! Minha voz está funcionando!") e fala humana pt.
// Sem chave, sem saldo, sem Google e sem beep. Se o binário/modelo não
// existirem (build falhou), lança erro claro e a rota usa a reserva na
// nuvem — o site nunca cai por causa do STT.
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const WHISPER_BIN = process.env.WHISPER_BIN || path.join(ROOT, "vendor", "whisper", "whisper-cli");
export const WHISPER_MODEL = process.env.WHISPER_MODEL || path.join(ROOT, "vendor", "whisper", "ggml-tiny-q5_1.bin");
const MODEL_URL = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny-q5_1.bin";
const MODEL_MIN = 30_000_000; // arquivo truncado nunca é aceito como pronto

export function sttReady() {
  try {
    fs.accessSync(WHISPER_BIN, fs.constants.X_OK);
    return fs.statSync(WHISPER_MODEL).size >= MODEL_MIN;
  } catch { return false; }
}

// Reserva: se o build baixou o binário mas não o modelo, baixa em runtime
// (32 MB, uma vez). Sem binário não há o que baixar: erro claro na hora.
let modelJob = null;
export async function ensureModel() {
  if (sttReady()) return true;
  try { fs.accessSync(WHISPER_BIN, fs.constants.X_OK); }
  catch { throw new Error("stt local indisponível: whisper-cli não compilado no build"); }
  if (!modelJob) modelJob = (async () => {
    fs.mkdirSync(path.dirname(WHISPER_MODEL), { recursive: true });
    const r = await fetch(MODEL_URL, { signal: AbortSignal.timeout(120000) });
    if (!r.ok) throw new Error(`modelo STT: ${r.status}`);
    const tmp = `${WHISPER_MODEL}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, Buffer.from(await r.arrayBuffer()));
    if (fs.statSync(tmp).size < MODEL_MIN) { fs.rmSync(tmp, { force: true }); throw new Error("modelo STT: download incompleto"); }
    fs.renameSync(tmp, WHISPER_MODEL);
    return true;
  })().finally(() => { modelJob = null; });
  return modelJob;
}

export function parseWav(buf) {
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF") return null;
  let offset = 12, rate = 16000, channels = 1, bits = 16, data = null;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === "fmt " && offset + 24 <= buf.length) {
      channels = buf.readUInt16LE(offset + 10);
      rate = buf.readUInt32LE(offset + 12);
      bits = buf.readUInt16LE(offset + 22);
    } else if (id === "data") {
      data = buf.subarray(offset + 8, offset + 8 + size);
      break;
    }
    offset += 8 + size + (size % 2);
  }
  if (!data || bits !== 16 || channels < 1 || channels > 8 || rate < 8000 || rate > 96000) return null;
  const frames = Math.floor(data.length / (2 * channels));
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) sum += data.readInt16LE((i * channels + c) * 2);
    mono[i] = sum / channels / 32768;
  }
  return { samples: resample(mono, rate), sampleRate: 16000 };
}

export function resample(samples, rate) {
  if (rate === 16000) return samples;
  const out = new Float32Array(Math.floor(samples.length * 16000 / rate));
  for (let i = 0; i < out.length; i++) {
    const pos = i * rate / 16000, lo = Math.floor(pos), hi = Math.min(samples.length - 1, lo + 1);
    out[i] = samples[lo] + (samples[hi] - samples[lo]) * (pos - lo);
  }
  return out;
}

// WAV PCM16 mono 16 kHz: único formato que o whisper-cli lê direto.
export function encodeWav(samples) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write("WAVEfmt ", 8); buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(16000, 24); buf.writeUInt32LE(32000, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++)
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  return buf;
}

async function decodeAudio(buf, format) {
  if (format === "wav") return parseWav(buf);
  if (format === "mp3") {
    const { MPEGDecoder } = await import("mpg123-decoder");
    const decoder = new MPEGDecoder();
    try {
      await decoder.ready;
      const decoded = decoder.decode(buf);
      const ch = decoded.channelData[0];
      if (!ch?.length) throw new Error("mp3 sem amostras");
      return { samples: resample(ch, decoded.sampleRate), sampleRate: 16000 };
    } finally { decoder.free(); }
  }
  return null;
}

// Fila serial: duas transcrições juntas dobrariam CPU/memória do filho.
let queue = Promise.resolve(), seq = 0;

async function transcribeOnce(buf, format, timeoutMs) {
  if (process.env.STT_LOCAL === "0") throw new Error("stt local desligado (STT_LOCAL=0)");
  // Trava de segurança: se o pai já estiver pesado, nem tenta o filho —
  // melhor a reserva na nuvem do que arriscar OOM no servidor inteiro.
  if (process.memoryUsage().rss > 320 * 1024 * 1024)
    throw new Error("stt local pausado: servidor com memória alta");
  await ensureModel();
  const wave = await decodeAudio(buf, format);
  if (!wave?.samples?.length) throw new Error("formato de áudio não suportado localmente: " + format);
  // Teto de 40 s: fala da chamada tem no máximo 25 s; acima disso só gasta
  // tempo e faz a tela ficar "entendendo" sem responder.
  const samples = wave.samples.length > 16000 * 40
    ? wave.samples.subarray(0, 16000 * 40) : wave.samples;
  const tmp = path.join(os.tmpdir(), `ia-academy-stt-${process.pid}-${++seq}.wav`);
  fs.writeFileSync(tmp, encodeWav(samples));
  try {
    const stdout = await new Promise((resolve, reject) => {
      execFile(WHISPER_BIN,
        ["-m", WHISPER_MODEL, "-l", "pt", "-t", "4", "-bs", "1", "-bo", "1",
         "-ac", String(Math.min(1500, Math.max(384, Math.ceil(samples.length / 16000 * 50) + 128))),
         "-nt", "-np", "-f", tmp],
        { timeout: timeoutMs, killSignal: "SIGKILL", maxBuffer: 1024 * 1024 },
        (err, out, stderr) => {
          if (err) {
            const killed = err.killed || err.signal === "SIGKILL";
            reject(new Error(killed ? "stt local timeout"
              : "stt local falhou: " + String(stderr || err.message).slice(0, 160)));
          } else resolve(out);
        });
    });
    return String(stdout || "").replace(/\s+/g, " ").trim();
  } finally { fs.rmSync(tmp, { force: true }); }
}

export function transcribeLocal(buf, format, timeoutMs = 30000) {
  const job = queue.then(() => transcribeOnce(buf, format, timeoutMs));
  queue = job.catch(() => {});
  return job;
}

// Pré-aquecimento seguro: só confirma binário+modelo (baixa o modelo se
// faltar). Nunca carrega reconhecimento no processo principal.
export async function warmStt() { await ensureModel(); return true; }

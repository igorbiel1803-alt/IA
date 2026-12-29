import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";

// STT local grátis (Whisper tiny int8 via sherpa-onnx): o OpenRouter passou a
// exigir saldo para áudio mesmo nos modelos :free (402), então a transcrição
// roda no próprio servidor, sem chave, sem Google e sem beep.
// O reconhecimento roda em PROCESSO FILHO (stt-worker.js): medido em
// 2026-12-29, o modelo usa 481 MB de RSS ao carregar e 558 MB ao transcrever;
// no Render grátis (512 MB) isso derrubava o servidor inteiro (502 em
// /api/transcribe/test, reinício e novo download de 103 MB). Isolado, quem
// morre é só o filho e a rota cai para a reserva na nuvem.
export const MODEL_DIR = path.join(os.tmpdir(), "ia-academy-whisper-tiny");
const BASE = "https://huggingface.co/csukuangfj/sherpa-onnx-whisper-tiny/resolve/main";
// Tamanhos mínimos reais: arquivo truncado nunca é aceito como modelo pronto
// (antes bastava >10 KB e o nativo quebrava ao carregar o arquivo cortado).
const FILES = [
  ["tiny-encoder.int8.onnx", 10_000_000],
  ["tiny-decoder.int8.onnx", 80_000_000],
  ["tiny-tokens.txt", 500_000]
];

export async function ensureModel() {
  fs.mkdirSync(MODEL_DIR, { recursive: true });
  for (const [file, minSize] of FILES) {
    const dest = path.join(MODEL_DIR, file);
    if (fs.existsSync(dest) && fs.statSync(dest).size >= minSize) continue;
    const r = await fetch(`${BASE}/${file}`, { signal: AbortSignal.timeout(120000) });
    if (!r.ok) throw new Error(`modelo STT ${file}: ${r.status}`);
    const tmp = `${dest}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, Buffer.from(await r.arrayBuffer()));
    if (fs.statSync(tmp).size < minSize) { fs.rmSync(tmp, { force: true }); throw new Error(`modelo STT ${file}: download incompleto`); }
    fs.renameSync(tmp, dest);
  }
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

// Filho único e fila serial: duas transcrições juntas dobrariam a memória.
// Filho ocioso morre em 45 s e devolve a memória ao servidor.
let worker = null, workerSeq = 0, idleTimer = null, disabledUntil = 0, intentionalKill = false;
let queue = Promise.resolve();
const pending = new Map();

function killWorker() {
  if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
  if (worker) { intentionalKill = true; try { worker.kill("SIGKILL"); } catch {} worker = null; }
}

function getWorker() {
  if (worker && !worker.killed && worker.connected) return worker;
  const workerPath = fileURLToPath(new URL("./stt-worker.js", import.meta.url));
  worker = fork(workerPath, [], { serialization: "advanced", stdio: ["ignore", "ignore", "inherit", "ipc"] });
  worker.on("message", msg => {
    const p = pending.get(msg?.id);
    if (!p) return;
    pending.delete(msg.id);
    clearTimeout(p.timer);
    if (msg.ok) p.resolve(msg.text); else p.reject(new Error(msg.error || "stt local falhou"));
  });
  worker.on("exit", (code, signal) => {
    worker = null;
    const ours = intentionalKill; intentionalKill = false;
    // Morto por falta de memória: não insiste por 10 min (cada tentativa
    // derrubaria de novo); a rota usa a reserva na nuvem nesse período.
    if (signal === "SIGKILL" && !ours) disabledUntil = Date.now() + 10 * 60 * 1000;
    for (const [id, p] of pending) { pending.delete(id); clearTimeout(p.timer); p.reject(new Error("stt local interrompido (" + (signal || code) + ")")); }
  });
  worker.on("error", () => {});
  return worker;
}

async function transcribeOnce(buf, format, timeoutMs) {
  if (process.env.STT_LOCAL === "0") throw new Error("stt local desligado (STT_LOCAL=0)");
  if (Date.now() < disabledUntil) throw new Error("stt local pausado após falta de memória");
  await ensureModel(); // só baixa os arquivos; quem carrega o modelo é o filho
  const child = getWorker();
  const id = ++workerSeq;
  if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        killWorker(); // nunca pendura em "entendendo": mata e responde erro
        reject(new Error("stt local timeout"));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      child.send({ id, format, data: buf }, err => {
        if (err && pending.delete(id)) { clearTimeout(timer); reject(new Error("stt local indisponível")); }
      });
    });
  } finally {
    if (worker && !idleTimer) idleTimer = setTimeout(killWorker, 45000);
    idleTimer?.unref?.();
  }
}

export function transcribeLocal(buf, format, timeoutMs = 12000) {
  const job = queue.then(() => transcribeOnce(buf, format, timeoutMs));
  queue = job.catch(() => {});
  return job;
}

// Pré-aquecimento seguro: baixa os arquivos do modelo SEM carregar o
// reconhecimento na memória (carregar aqui era o que derrubava o servidor
// só de abrir a chamada de voz).
export async function warmStt() { await ensureModel(); return true; }
export function sttReady() { return Boolean(worker); }

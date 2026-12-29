// Processo filho do STT local: o Whisper tiny usa ~480-560 MB de RSS e o
// Render grátis tem 512 MB. Rodando aqui, se faltar memória morre só este
// filho (a rota responde 503 e tenta a nuvem), nunca o servidor inteiro
// (antes: OOM -> 502 -> reinício -> baixar 103 MB de modelo de novo).
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";
import { parseWav, resample, MODEL_DIR } from "./stt-local.js";

let recognizer = null;
function getRecognizer() {
  if (!recognizer) {
    const require = createRequire(import.meta.url);
    const sherpa = require("sherpa-onnx-node");
    recognizer = new sherpa.OfflineRecognizer({
      featConfig: { sampleRate: 16000, featureDim: 80 },
      modelConfig: {
        whisper: {
          encoder: path.join(MODEL_DIR, "tiny-encoder.int8.onnx"),
          decoder: path.join(MODEL_DIR, "tiny-decoder.int8.onnx"),
          language: "pt", task: "transcribe"
        },
        tokens: path.join(MODEL_DIR, "tiny-tokens.txt"),
        numThreads: 1, provider: "cpu", debug: 0 // 1 thread: menos memória no plano grátis
      }
    });
  }
  return recognizer;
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

process.on("message", async msg => {
  const { id, format, data } = msg || {};
  try {
    const wave = await decodeAudio(Buffer.from(data), format);
    if (!wave?.samples?.length) throw new Error("formato de áudio não suportado localmente: " + format);
    // Teto de 40 s de áudio: fala da chamada tem no máximo 25 s; acima disso
    // só gasta memória/tempo e faz a tela ficar "entendendo" sem responder.
    const samples = wave.samples.length > 16000 * 40
      ? wave.samples.subarray(0, 16000 * 40) : wave.samples;
    const rec = getRecognizer();
    const stream = rec.createStream();
    stream.acceptWaveform({ samples, sampleRate: 16000 });
    rec.decode(stream);
    const text = String(rec.getResult(stream)?.text || "").replace(/\s+/g, " ").trim();
    process.send({ id, ok: true, text });
  } catch (e) {
    process.send({ id, ok: false, error: String(e?.message || e).slice(0, 180) });
  }
});

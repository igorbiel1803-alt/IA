// Arquivo aposentado em 2026-12-29: o STT local não usa mais processo
// filho Node com sherpa-onnx (481-558 MB de RSS, OOM no Render grátis).
// Agora quem transcreve é o whisper-cli (whisper.cpp tiny q5_1, ~129 MB),
// chamado direto por server/stt-local.js. Este arquivo fica só para não
// quebrar publicação antiga; nada importa ele.
export {};

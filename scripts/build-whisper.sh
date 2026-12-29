#!/usr/bin/env bash
# Compila o whisper.cpp (tiny quantizado) no build do Render.
# Motivo: o sherpa-onnx Whisper tiny usava 481-558 MB de RSS e derrubava o
# servidor inteiro no plano grátis (512 MB) — 502 ao vivo em 2026-12-29.
# whisper.cpp tiny q5_1 medido: ~125 MB de RSS no filho, transcreve pt certo.
# Se este script falhar, o deploy continua (buildCommand tem || echo) e a
# rota usa a reserva na nuvem com erro claro — nunca derruba o site.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="v1.9.6"
OUT="vendor/whisper"
mkdir -p "$OUT"
if [ -x "$OUT/whisper-cli" ] && [ -s "$OUT/ggml-tiny-q5_1.bin" ] && [ -f "$OUT/.avx2-v2" ]; then
  echo "whisper ja compilado"; exit 0
fi
rm -f "$OUT/whisper-cli"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
echo "baixando whisper.cpp $VERSION"
curl -fsSL --retry 3 -o "$WORK/src.tar.gz" "https://codeload.github.com/ggml-org/whisper.cpp/tar.gz/refs/tags/$VERSION"
tar -xzf "$WORK/src.tar.gz" -C "$WORK"
SRC="$WORK/whisper.cpp-${VERSION#v}"
CMAKE=cmake
if ! command -v cmake >/dev/null 2>&1; then
  echo "cmake ausente: baixando binario oficial"
  curl -fsSL --retry 3 -o "$WORK/cmake.tar.gz" "https://github.com/Kitware/CMake/releases/download/v3.31.6/cmake-3.31.6-linux-x86_64.tar.gz"
  tar -xzf "$WORK/cmake.tar.gz" -C "$WORK"
  CMAKE="$WORK/cmake-3.31.6-linux-x86_64/bin/cmake"
fi
# GGML_NATIVE=OFF: binario roda em qualquer CPU do Render (sem AVX512 etc).
# BUILD_SHARED_LIBS=OFF: um binario so, sem .so pra perder no caminho.
"$CMAKE" -S "$SRC" -B "$WORK/build" -DCMAKE_BUILD_TYPE=Release \
  -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DGGML_AVX2=ON -DGGML_FMA=ON -DGGML_F16C=ON \
  -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=ON -DWHISPER_BUILD_SERVER=OFF
"$CMAKE" --build "$WORK/build" -j"$(nproc 2>/dev/null || echo 2)" --target whisper-cli
cp "$WORK/build/bin/whisper-cli" "$OUT/whisper-cli"
chmod +x "$OUT/whisper-cli"
echo "baixando modelo tiny q5_1 (32 MB)"
curl -fsSL --retry 3 -o "$OUT/ggml-tiny-q5_1.bin.tmp" \
  "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny-q5_1.bin"
SIZE=$(stat -c%s "$OUT/ggml-tiny-q5_1.bin.tmp")
if [ "$SIZE" -lt 30000000 ]; then echo "modelo incompleto: $SIZE"; rm -f "$OUT/ggml-tiny-q5_1.bin.tmp"; exit 1; fi
mv "$OUT/ggml-tiny-q5_1.bin.tmp" "$OUT/ggml-tiny-q5_1.bin"
touch "$OUT/.avx2-v2"
ls -la "$OUT"
echo "whisper pronto"

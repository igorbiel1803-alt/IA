import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

let proc; const base = "http://127.0.0.1:3199";
before(async () => {
  const env = { ...process.env, PORT: "3199" };
  delete env.OPENAI_API_KEY; delete env.OPENAI_MODEL;
  proc = spawn("node", ["server/index.js"], { env, stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(base + "/api/health")).ok) return; } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error("server did not start without OPENAI_API_KEY");
});
after(() => proc?.kill());

test("health sobe sem chave e avisa aiConfigured=false", async () => {
  const h = await (await fetch(base + "/api/health")).json();
  assert.equal(h.status, "online"); assert.equal(h.aiConfigured, false);
});
test("chat sem chave retorna 503 claro, sem simular IA", async () => {
  const r = await fetch(base + "/api/chat", { method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: "oi" }] }) });
  assert.equal(r.status, 503);
  assert.match((await r.json()).error, /OPENAI_API_KEY/);
});
test("frontend de chat é servido na raiz", async () => {
  const html = await (await fetch(base + "/")).text();
  assert.match(html, /IA Academy AI/); assert.match(html, /Nova conversa/);
});
test("rota api desconhecida retorna 404 json", async () => {
  const r = await fetch(base + "/api/inexistente");
  assert.equal(r.status, 404);
});

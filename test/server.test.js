import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const KEY_ENVS = ["GROQ_API_KEY","GROQ_MODEL","GEMINI_API_KEY","GOOGLE_API_KEY","GEMINI_MODEL",
  "OPENROUTER_API_KEY","OPENROUTER_MODEL","OPENAI_API_KEY","OPENAI_MODEL","AI_PROVIDER"];
let port = 3199;
async function startServer(extraEnv = {}) {
  const p = ++port; const base = `http://127.0.0.1:${p}`;
  const env = { ...process.env, PORT: String(p) };
  for (const k of KEY_ENVS) delete env[k];
  Object.assign(env, extraEnv);
  const proc = spawn("node", ["server/index.js"], { env, stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(base + "/api/health")).ok) return { proc, base }; } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  proc.kill(); throw new Error("server did not start");
}

test("sem chave: sobe, health aiConfigured=false provider=null, chat 503 citando chaves grátis", async () => {
  const { proc, base } = await startServer();
  try {
    const h = await (await fetch(base + "/api/health")).json();
    assert.equal(h.status, "online"); assert.equal(h.aiConfigured, false); assert.equal(h.provider, null);
    const r = await fetch(base + "/api/chat", { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "oi" }] }) });
    assert.equal(r.status, 503);
    const err = (await r.json()).error;
    assert.match(err, /GROQ_API_KEY/); assert.match(err, /GEMINI_API_KEY/); assert.match(err, /OPENROUTER_API_KEY/);
    const html = await (await fetch(base + "/")).text();
    assert.match(html, /IA Academy AI/); assert.match(html, /Nova conversa/); assert.match(html, /api\/chat\/stream/);
    assert.equal((await fetch(base + "/api/inexistente")).status, 404);
  } finally { proc.kill(); }
});

test("chave dummy Groq: health provider=groq sem expor chave", async () => {
  const { proc, base } = await startServer({ GROQ_API_KEY: "dummy-test-key" });
  try {
    const h = await (await fetch(base + "/api/health")).json();
    assert.equal(h.aiConfigured, true); assert.equal(h.provider, "groq");
    assert.equal(h.model, "openai/gpt-oss-20b");
    assert.ok(!JSON.stringify(h).includes("dummy-test-key"));
  } finally { proc.kill(); }
});

test("prioridade grátis e AI_PROVIDER forçando Gemini", async () => {
  const a = await startServer({ OPENAI_API_KEY: "dummy", GEMINI_API_KEY: "dummy" });
  try {
    const h = await (await fetch(a.base + "/api/health")).json();
    assert.equal(h.provider, "gemini");
  } finally { a.proc.kill(); }
  const b = await startServer({ GROQ_API_KEY: "dummy", OPENROUTER_API_KEY: "dummy", AI_PROVIDER: "openrouter" });
  try {
    const h = await (await fetch(b.base + "/api/health")).json();
    assert.equal(h.provider, "openrouter"); assert.equal(h.model, "liquid/lfm-3-1.7b:free");
  } finally { b.proc.kill(); }
});

test("CORS: origem do site no Render e same-origin permitidas, origem estranha bloqueada", async () => {
  const { proc, base } = await startServer();
  const post = origin => fetch(base + "/api/chat", { method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ messages: [{ role: "user", content: "oi" }] }) });
  try {
    // Sem chave, o esperado é 503 (falta chave) — nunca 403 de CORS para o próprio site.
    assert.equal((await post("https://ia-academy-ai-core.onrender.com")).status, 503);
    assert.equal((await post(base)).status, 503); // same-origin
    assert.equal((await post("http://localhost:5173")).status, 503);
    const blocked = await post("https://site-estranho.example.com");
    assert.equal(blocked.status, 403);
    assert.match((await blocked.json()).error, /Origem não permitida/);
  } finally { proc.kill(); }
});

test("stream sem chave: 503 claro, sem travar", async () => {
  const { proc, base } = await startServer();
  try {
    const r = await fetch(base + "/api/chat/stream", { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "oi" }] }) });
    assert.equal(r.status, 503);
    assert.match((await r.json()).error, /OPENROUTER_API_KEY/);
  } finally { proc.kill(); }
});


test("catálogo público lista modelos próprios e assistentes sem expor segredos", async () => {
  const { proc, base } = await startServer();
  try {
    const r = await fetch(base + "/api/catalog");
    assert.equal(r.status, 200);
    const data = await r.json();
    assert.ok(data.models.some(m => m.id === "chat-5-6" && m.name === "Chat 5.6"));
    assert.ok(data.models.some(m => m.id === "academy-plus" && m.available === false));
    assert.ok(data.assistants.some(a => a.id === "code"));
    assert.ok(data.plans.some(p => p.id === "pro" && p.status === "planned"));
  } finally { proc.kill(); }
});

test("chat valida assistente, estilo e bloqueia modelo avançado sem plano", async () => {
  const { proc, base } = await startServer({ GROQ_API_KEY: "dummy-test-key" });
  try {
    const send = body => fetch(base + "/api/chat", { method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({messages:[{role:"user",content:"olá"}],...body}) });
    assert.equal((await send({assistant:"hacker"})).status, 400);
    assert.equal((await send({style:"unknown"})).status, 400);
    const advanced = await send({model:"academy-pro"});
    assert.equal(advanced.status, 403);
    assert.match((await advanced.json()).error, /não está liberado/);
  } finally { proc.kill(); }
});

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

test("sem chave de IA: health informa ausência de provedor e chat exige autenticação", async () => {
  const { proc, base } = await startServer();
  try {
    const h = await (await fetch(base + "/api/health")).json();
    assert.equal(h.status, "online"); assert.equal(h.aiConfigured, false); assert.equal(h.provider, null);
    const r = await fetch(base + "/api/chat", { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "oi" }] }) });
    assert.equal(r.status, 401);
    assert.match((await r.json()).error, /Entre na sua conta/);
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
    assert.equal(h.provider, "openrouter"); assert.equal(h.model, "nvidia/nemotron-3.5-lightning:free"); assert.equal(h.astraModel, "z-ai/glm-5.3:free");
  } finally { b.proc.kill(); }
});

test("CORS: origem do site no Render e same-origin permitidas, origem estranha bloqueada", async () => {
  const { proc, base } = await startServer();
  const post = origin => fetch(base + "/api/chat", { method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ messages: [{ role: "user", content: "oi" }] }) });
  try {
    // Sem chave, o esperado é 503 (falta chave) — nunca 403 de CORS para o próprio site.
    assert.equal((await post("https://ia-academy-ai-core.onrender.com")).status, 401);
    assert.equal((await post(base)).status, 401); // same-origin
    assert.equal((await post("http://localhost:5173")).status, 401);
    const blocked = await post("https://site-estranho.example.com");
    assert.equal(blocked.status, 403);
    assert.match((await blocked.json()).error, /Origem não permitida/);
  } finally { proc.kill(); }
});

test("stream sem sessão: exige autenticação sem travar", async () => {
  const { proc, base } = await startServer();
  try {
    const r = await fetch(base + "/api/chat/stream", { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "oi" }] }) });
    assert.equal(r.status, 401);
    assert.match((await r.json()).error, /Entre na sua conta/);
  } finally { proc.kill(); }
});

test("rotas de memória exigem sessão autenticada", async () => {
  const { proc, base } = await startServer();
  try {
    const list = await fetch(base + "/api/memories");
    assert.equal(list.status, 401);
    const create = await fetch(base + "/api/memories", { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "Preferência de teste" }) });
    assert.equal(create.status, 401);
    const remove = await fetch(base + "/api/memories/00000000-0000-0000-0000-000000000000", { method: "DELETE" });
    assert.equal(remove.status, 401);
  } finally { proc.kill(); }
});

test("rotas de projetos exigem sessão autenticada", async () => {
  const { proc, base } = await startServer();
  try {
    const list = await fetch(base + "/api/projects");
    assert.equal(list.status, 401);
    const create = await fetch(base + "/api/projects", { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Projeto de teste", description: "Descrição" }) });
    assert.equal(create.status, 401);
  } finally { proc.kill(); }
});

test("modelos, planos, admin e pagamentos desligados", async () => {
  const { proc, base } = await startServer();
  try {
    const models = await (await fetch(base + "/api/models")).json();
    assert.ok(models.models.some(m => m.id === "nemotron-lightning-free" && m.minPlan === "free"));
    assert.ok(models.models.some(m => m.id === "gemma-4-26b" && m.minPlan === "plus"));
    assert.ok(models.models.some(m => m.id === "gemma-4-31b" && m.minPlan === "pro"));
    assert.ok(models.models.some(m => m.id === "glm-5-3-ultra" && m.minPlan === "ultra"));
    const plans = await (await fetch(base + "/api/plans")).json();
    assert.deepEqual(plans.plans.map(p => p.price_brl_cents), [0, 3990, 7990, 12990]);
    assert.equal((await fetch(base + "/api/admin/overview")).status, 401);
    const checkout = await fetch(base + "/api/payments/checkout", { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planId: "plus" }) });
    assert.equal(checkout.status, 401); // sem login, nunca cobra
    const webhook = await fetch(base + "/api/payments/webhook", { method: "POST",
      headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(webhook.status, 503); // sem segredo configurado, desligado
    const badModel = await fetch(base + "/api/chat", { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "oi" }], modelId: "inventado" }) });
    assert.equal(badModel.status, 400);
    const html = await (await fetch(base + "/")).text();
    assert.match(html, /modelSelect/); assert.match(html, /Painel administrativo/); assert.match(html, /R\$ 0,00/);
  } finally { proc.kill(); }
});

test("script da página compila e botões/menu/planos estão ligados", async () => {
  const { readFile } = await import("node:fs/promises");
  const { Script } = await import("node:vm");
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  const script = html.split("<script>\n")[1].split("</script>")[0];
  new Script(script); // regressão: \n literal quebrava todo o JS e nenhum botão funcionava
  for (const id of ["mobileMenu", "closeMenu", "menuOverlay", "openPlans", "openPlansTop", "authPlans", "backChat"])
    assert.ok(html.includes(`id="${id}"`), id);
  assert.match(html, /Gemma 4 31B \(plano Pro\)/); assert.match(html, /GLM 5\.3 Ultra/); assert.match(html, /Gemma 4 26B/);
  assert.match(html, /data-plan-id="ultra"/);
});

test("auth: confirmação por link/código, reenvio e recuperação ligados", async () => {
  const { readFile } = await import("node:fs/promises");
  const { Script } = await import("node:vm");
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  new Script(html.split("<script>\n")[1].split("</script>")[0]);
  assert.match(html, /emailRedirectTo:window\.location\.origin/);
  assert.match(html, /auth\.resend\(\{type:'signup'/);
  assert.match(html, /auth\.verifyOtp/);
  assert.match(html, /id="authCode"/); assert.match(html, /id="resendConfirmation"/);
  assert.match(html, /PASSWORD_RECOVERY/); assert.match(html, /auth\.updateUser\(\{password\}\)/);
  assert.match(html, /spam\/lixo eletrônico/);
});

test("webhook simulado: pago libera plano, duplicado ignora, cancelado rebaixa", async () => {
  const http = await import("node:http");
  const crypto = await import("node:crypto");
  const patches = []; const seen = new Set();
  const mock = http.createServer((req, res) => {
    let raw = ""; req.on("data", c => raw += c); req.on("end", () => {
      res.setHeader("Content-Type", "application/json");
      if (req.url.startsWith("/rest/v1/payment_events")) {
        const body = JSON.parse(raw || "{}");
        if (seen.has(body.provider_event_id)) return res.end("[]");
        seen.add(body.provider_event_id); return res.end(JSON.stringify([body]));
      }
      if (req.url.startsWith("/rest/v1/profiles")) { patches.push(JSON.parse(raw || "{}")); }
      res.end("[]");
    });
  });
  await new Promise(r => mock.listen(0, "127.0.0.1", r));
  const mockBase = `http://127.0.0.1:${mock.address().port}`;
  const secret = "segredo-de-teste";
  const { proc, base } = await startServer({
    SUPABASE_URL: mockBase, PAYMENTS_ENABLED: "true", PAYMENT_PROVIDER: "teste",
    PAYMENT_WEBHOOK_SECRET: secret, SUPABASE_SERVICE_ROLE_KEY: "service-teste"
  });
  const userId = "00000000-0000-4000-8000-000000000001";
  const send = async payload => {
    const raw = JSON.stringify(payload);
    const sig = crypto.createHmac("sha256", secret).update(raw).digest("hex");
    const r = await fetch(base + "/api/payments/webhook", { method: "POST",
      headers: { "Content-Type": "application/json", "x-payment-signature": sig }, body: raw });
    return { status: r.status, body: await r.json() };
  };
  try {
    const paid = { id: "evt-pago-1", type: "invoice.paid",
      data: { object: { subscription: "sub-1", metadata: { userId, planId: "pro" } } } };
    const a = await send(paid);
    assert.equal(a.status, 200); assert.equal(a.body.applied, true); assert.equal(a.body.plan, "pro");
    const dup = await send(paid);
    assert.equal(dup.body.duplicate, true);
    const cancel = await send({ id: "evt-cancel-1", type: "customer.subscription.deleted",
      data: { object: { subscription: "sub-1", metadata: { userId, planId: "pro" } } } });
    assert.equal(cancel.body.applied, true); assert.equal(cancel.body.plan, "free");
    assert.deepEqual(patches.map(p => p.plan_id), ["pro", "free"]);
    const unsigned = await fetch(base + "/api/payments/webhook", { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(paid) });
    assert.equal(unsigned.status, 401);
  } finally { proc.kill(); mock.close(); }
});

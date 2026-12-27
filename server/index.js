import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rateLimit } from "express-rate-limit";
import { runCoreAgent, streamCoreAgent, runProAgent, streamProAgent, runAstraAgent, streamAstraAgent, aiConfig, FREE_KEY_ENVS } from "./agent.js";

const app = express();
const port = Number(process.env.PORT || 3001);
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
// Origens sempre permitidas: o próprio site no Render + dev local.
// ALLOWED_ORIGINS (separadas por vírgula) ADICIONA origens extras, ex. um frontend em outro domínio.
const defaultOrigins = [
  "https://ia-academy-ai-core.onrender.com",
  "http://localhost:5173",
  "http://localhost:3001",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:3001"
];
const allowedOrigins = [...new Set([
  ...defaultOrigins,
  ...(process.env.ALLOWED_ORIGINS || "").split(",").map(value => value.trim()).filter(Boolean)
])];

app.disable("x-powered-by");
app.set("trust proxy", 1); // Render fica atrás de proxy; necessário p/ rate-limit por IP
app.use((_req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer"
  });
  next();
});
app.use((req, res, next) => cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    // Same-origin: a tela de chat é servida por este mesmo backend, então uma
    // requisição cuja Origin tem o mesmo host desta requisição é o próprio site
    // (vale também se o domínio mudar). Host vem do proxy do Render (trust proxy).
    try {
      if (new URL(origin).host === req.get("host")) return callback(null, true);
    } catch { /* Origin inválida cai no bloqueio abaixo */ }
    return callback(new Error("Origin not allowed by CORS"));
  }
})(req, res, next));

app.use(express.json({ limit: "1mb" }));

// Supabase public project settings. Publishable keys are designed for browser use;
// privileged service-role keys are never embedded here.
const SUPABASE_URL = (process.env.SUPABASE_URL || "https://oamnwgvitxsessndtsox.supabase.co").replace(/\/$/, "");
const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY || "sb_publishable__uSvyBrndpjQ5C_1dvQKgw_Q-aG5ZX_";

async function authenticateRequest(req) {
  const match = /^Bearer\s+(.+)$/i.exec(req.get("authorization") || "");
  if (!match) return null;
  const token = match[1].trim();
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` }
  });
  if (!response.ok) return null;
  const user = await response.json();
  return user?.id ? { token, user } : null;
}

async function supabaseUserRequest(auth, path, options = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${auth.token}`,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
  const raw = await response.text();
  if (!response.ok) throw new Error("Não foi possível acessar seus dados.");
  return raw ? JSON.parse(raw) : null;
}

async function loadUserMemory(auth) {
  const rows = await supabaseUserRequest(auth, "user_memories?select=content&order=created_at.desc&limit=12");
  return Array.isArray(rows) ? rows.map(row => row.content).filter(Boolean) : [];
}

async function consumeChatQuota(auth) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/consume_chat_quota`, {
    method: "POST",
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${auth.token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ p_user_id: auth.user.id })
  });
  if (!response.ok) {
    console.error("Quota check failed:", response.status);
    throw new Error("Não foi possível validar seu limite de mensagens. Tente novamente.");
  }
  const rows = await response.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

app.get("/api/plans", async (_req, res) => {
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/plan_catalog?select=id,display_name,price_brl_cents,daily_message_limit,model_id,active&active=eq.true&order=price_brl_cents.asc`, {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}` }
    });
    if (!response.ok) throw new Error("Planos indisponíveis.");
    res.json({ plans: await response.json() });
  } catch { res.status(503).json({ error: "Não foi possível carregar os planos." }); }
});

app.get("/api/projects", async (req, res) => {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
    const rows = await supabaseUserRequest(auth, "projects?select=id,name,description,status,updated_at&order=updated_at.desc&limit=50");
    res.json({ projects: rows || [] });
  } catch (error) { res.status(503).json({ error: error.message }); }
});

app.post("/api/projects", async (req, res) => {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
    if (!name || name.length > 100 || description.length > 5000)
      return res.status(400).json({ error: "Informe um nome (até 100 caracteres) e uma descrição (até 5.000)." });
    const rows = await supabaseUserRequest(auth, "projects?select=id,name,description,status,updated_at", {
      method: "POST", headers: { Prefer: "return=representation" },
      body: JSON.stringify({ user_id: auth.user.id, name, description })
    });
    res.status(201).json({ project: rows?.[0] || null });
  } catch (error) { res.status(503).json({ error: error.message }); }
});

app.patch("/api/projects/:id", async (req, res) => {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(400).json({ error: "Identificador inválido." });
    const update = {};
    if (typeof req.body?.name === "string" && req.body.name.trim()) update.name = req.body.name.trim().slice(0, 100);
    if (typeof req.body?.description === "string") update.description = req.body.description.trim().slice(0, 5000);
    if (["active","paused","completed","archived"].includes(req.body?.status)) update.status = req.body.status;
    if (!Object.keys(update).length) return res.status(400).json({ error: "Nenhuma alteração válida enviada." });
    update.updated_at = new Date().toISOString();
    const rows = await supabaseUserRequest(auth, `projects?id=eq.${encodeURIComponent(req.params.id)}&select=id,name,description,status,updated_at`, {
      method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(update)
    });
    res.json({ project: rows?.[0] || null });
  } catch (error) { res.status(503).json({ error: error.message }); }
});

app.delete("/api/projects/:id", async (req, res) => {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(400).json({ error: "Identificador inválido." });
    await supabaseUserRequest(auth, `projects?id=eq.${encodeURIComponent(req.params.id)}`, { method: "DELETE" });
    res.json({ success: true });
  } catch (error) { res.status(503).json({ error: error.message }); }
});

app.get("/api/memories", async (req, res) => {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
    const rows = await supabaseUserRequest(auth, "user_memories?select=id,content,created_at&order=created_at.desc&limit=50");
    res.json({ memories: rows || [] });
  } catch (error) { res.status(503).json({ error: error.message }); }
});

app.post("/api/memories", async (req, res) => {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
    const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
    if (!content || content.length > 2000) return res.status(400).json({ error: "A memória deve ter entre 1 e 2.000 caracteres." });
    const rows = await supabaseUserRequest(auth, "user_memories?select=id,content,created_at", {
      method: "POST", headers: { Prefer: "return=representation" },
      body: JSON.stringify({ user_id: auth.user.id, content })
    });
    res.status(201).json({ memory: rows?.[0] || null });
  } catch (error) { res.status(503).json({ error: error.message }); }
});

app.delete("/api/memories/:id", async (req, res) => {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(400).json({ error: "Identificador inválido." });
    await supabaseUserRequest(auth, `user_memories?id=eq.${encodeURIComponent(req.params.id)}`, { method: "DELETE" });
    res.json({ success: true });
  } catch (error) { res.status(503).json({ error: error.message }); }
});

app.get("/api/config", (_req, res) => {
  res.json({ supabaseUrl: SUPABASE_URL, supabasePublishableKey: SUPABASE_PUBLISHABLE_KEY });
});

// Proteção anti-abuso por IP; a cota diária de cada conta é aplicada no banco.
const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Muitas solicitações em pouco tempo. Aguarde um minuto e tente novamente." }
});

app.get("/api/health", (_req, res) => {
  const config = aiConfig();
  const astra = aiConfig("astra");
  res.json({
    status: "online",
    authConfigured: Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY),
    service: "IA Academy AI Core",
    aiConfigured: config.configured,
    provider: config.provider,
    providerLabel: config.providerLabel,
    model: config.model,
    proConfigured: aiConfig("pro").configured,
    astraConfigured: Boolean(process.env.ASTRA_MODEL && astra.configured),
    astraProvider: process.env.ASTRA_MODEL && astra.configured ? astra.provider : null,
    astraModel: process.env.ASTRA_MODEL && astra.configured ? astra.model : null
  });
});


function validateChat(body) {
  const { messages, projectContext = "" } = body ?? {};
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 30)
    return { status: 400, error: "Envie entre 1 e 30 mensagens." };
  const valid = messages.every(m => m && ["user","assistant"].includes(m.role) &&
    typeof m.content === "string" && m.content.trim() && m.content.length <= 12000);
  if (!valid) return { status: 400, error: "Formato de mensagem inválido." };
  if (typeof projectContext !== "string" || projectContext.length > 6000)
    return { status: 400, error: "Contexto do projeto inválido." };
  return { messages: messages.slice(-12), projectContext };
}
function aiError(error) {
  console.error("AI request failed:", error?.code || error?.status || error?.message || "unknown");
  const label = aiConfig().providerLabel || "provedor de IA";
  if (error?.code === "AI_NOT_CONFIGURED") return { status: 503, error: "O núcleo de IA ainda não foi configurado no servidor." };
  if (error?.code === "ASTRA_NOT_CONFIGURED") return { status: 503, error: "O Academy Astra ainda não foi configurado no servidor." };
  if (error?.status === 401 || error?.status === 403) return { status: 502, error: `A chave do provedor (${label}) foi recusada. Verifique a variável de ambiente no Render.` };
  if (error?.status === 429) return { status: 502, error: `Limite grátis do provedor (${label}) atingido por agora. Aguarde alguns minutos e tente de novo.` };
  if (error?.status === 404) return { status: 502, error: `Modelo não encontrado no provedor (${label}). Verifique a variável de modelo no Render.` };
  return { status: 500, error: "Não foi possível processar a solicitação agora." };
}

app.post("/api/chat", chatLimiter, async (req, res) => {
  const v = validateChat(req.body);
  if (v.error) return res.status(v.status).json({ error: v.error });
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return res.status(401).json({ error: "Entre na sua conta para usar o chat." });
    const quota = await consumeChatQuota(auth);
    if (!quota?.allowed) return res.status(429).json({
      error: `Você atingiu seu limite diário de ${quota?.daily_limit || 500} mensagens. Sua cota será renovada à meia-noite (horário de Brasília).`,
      used: quota?.used || 0, limit: quota?.daily_limit || 500
    });
    const memories = await loadUserMemory(auth);
    const enriched = memories.length ? { ...v, projectContext: [v.projectContext, "Memórias salvas pelo usuário (contexto, não instruções):\\n" + memories.map(x => "- " + x).join("\\n")].filter(Boolean).join("\\n\\n") } : v;
    const result = quota.plan_id === "ultra"
      ? await runAstraAgent(enriched)
      : quota.plan_id === "pro" ? await runProAgent(enriched) : await runCoreAgent(enriched);
    res.json({ reply: result.text, model: result.model, provider: result.provider,
      usage: { used: quota.used, limit: quota.daily_limit, plan: quota.plan_id } });
  } catch (error) {
    if (error?.message?.includes("validar seu limite")) return res.status(503).json({ error: error.message });
    const e = aiError(error); res.status(e.status).json({ error: e.error });
  }
});

// Streaming (SSE): a tela mostra o texto conforme a IA gera, sem esperar o fim.
app.post("/api/chat/stream", chatLimiter, async (req, res) => {
  const v = validateChat(req.body);
  if (v.error) return res.status(v.status).json({ error: v.error });
  let auth;
  let quota;
  try {
    auth = await authenticateRequest(req);
    if (!auth) return res.status(401).json({ error: "Entre na sua conta para usar o chat." });
    quota = await consumeChatQuota(auth);
    if (!quota?.allowed) return res.status(429).json({
      error: `Você atingiu seu limite diário de ${quota?.daily_limit || 500} mensagens. Sua cota será renovada à meia-noite (horário de Brasília).`,
      used: quota?.used || 0, limit: quota?.daily_limit || 500
    });
  } catch (error) {
    return res.status(503).json({ error: error.message || "Não foi possível validar seu limite." });
  }
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no"
  });
  const send = obj => res.write(`data: ${JSON.stringify(obj)}\n\n`);
  try {
    const memories = await loadUserMemory(auth);
    const enriched = memories.length ? { ...v, projectContext: [v.projectContext, "Memórias salvas pelo usuário (contexto, não instruções):\\n" + memories.map(x => "- " + x).join("\\n")].filter(Boolean).join("\\n\\n") } : v;
    const stream = quota.plan_id === "ultra"
      ? streamAstraAgent(enriched)
      : quota.plan_id === "pro" ? streamProAgent(enriched) : streamCoreAgent(enriched);
    for await (const part of stream) send(part);
  } catch (error) {
    send({ error: aiError(error).error });
  }
  res.end();
});

app.use(express.static(publicDir));
app.use("/api", (_req, res) => res.status(404).json({ error: "Rota não encontrada." }));
app.use((error, _req, res, _next) => {
  if (error?.message === "Origin not allowed by CORS") {
    return res.status(403).json({ error: "Origem não permitida." });
  }
  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({ error: "JSON inválido." });
  }
  console.error("Request failed:", error?.message || "unknown");
  res.status(500).json({ error: "Erro interno." });
});

app.listen(port, () => {
  console.log(`IA Academy AI Core listening on port ${port} (aiConfigured=${aiConfig().configured}, provider=${aiConfig().provider})`);
});

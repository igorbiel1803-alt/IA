import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rateLimit } from "express-rate-limit";
import { runCoreAgent, streamCoreAgent, runAstraAgent, streamAstraAgent, aiConfig, FREE_KEY_ENVS } from "./agent.js";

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
const SUPABASE_URL = (process.env.SUPABASE_URL || "https://oamnwgvitxsessndtsox.supabase.co").replace(/\\/$/, "");
const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY || "sb_publishable__uSvyBrndpjQ5C_1dvQKgw_Q-aG5ZX_";

async function authenticateRequest(req) {
  const match = /^Bearer\\s+(.+)$/i.exec(req.get("authorization") || "");
  if (!match) return null;
  const token = match[1].trim();
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` }
  });
  if (!response.ok) return null;
  const user = await response.json();
  return user?.id ? { token, user } : null;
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

app.get("/api/config", (_req, res) => {
  res.json({ supabaseUrl: SUPABASE_URL, supabasePublishableKey: SUPABASE_PUBLISHABLE_KEY });
});

// Plano gratuito: até 500 solicitações de chat por IP em uma janela de 24 horas.
 // Limitação provisória por IP; quando autenticação e contas individuais forem
 // implementadas, a cota deverá ser contabilizada por usuário no banco de dados.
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
    astraConfigured: Boolean(process.env.ASTRA_MODEL && astra.configured),
    astraProvider: process.env.ASTRA_MODEL && astra.configured ? astra.provider : null,
    astraModel: process.env.ASTRA_MODEL && astra.configured ? astra.model : null
  });
});


function validateChat(body) {
  if (!aiConfig().configured) return { status: 503, error:
    `A IA ainda não foi configurada no servidor. Cadastre uma chave GRÁTIS no Render (Environment): ${FREE_KEY_ENVS.join(" ou ")} (recomendado: OPENROUTER_API_KEY).` };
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
      error: `Você atingiu seu limite diário de ${quota?.daily_limit || 500} mensagens. Sua cota será renovada à meia-noite UTC.`,
      used: quota?.used || 0, limit: quota?.daily_limit || 500
    });
    const result = await runCoreAgent(v);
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
  try {
    auth = await authenticateRequest(req);
    if (!auth) return res.status(401).json({ error: "Entre na sua conta para usar o chat." });
    const quota = await consumeChatQuota(auth);
    if (!quota?.allowed) return res.status(429).json({
      error: `Você atingiu seu limite diário de ${quota?.daily_limit || 500} mensagens. Sua cota será renovada à meia-noite UTC.`,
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
    for await (const part of streamCoreAgent(v)) send(part);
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

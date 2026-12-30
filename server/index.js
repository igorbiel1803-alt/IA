import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rateLimit } from "express-rate-limit";
import crypto from "node:crypto";
import { paymentConfig, createMercadoPagoCheckout, verifyMercadoPagoSignature, fetchMercadoPagoEvent, mpRequest } from "./payments.js";
import { sttPrompt, fixHeardText, lexiconStats } from "./lexicon.js";
import { transcribeLocal, warmStt, sttReady } from "./stt-local.js";
import { runCoreAgent, streamCoreAgent, runProAgent, streamProAgent, runAstraAgent, streamAstraAgent, aiConfig, FREE_KEY_ENVS, knowledgeReply, expandedStats, PLAN_FEATURES, planFeatures } from "./agent.js";

const app = express();
const metrics={startedAt:new Date().toISOString(),requests:0,chatRequests:0,errors:0,feedback:{up:0,down:0},latencyMs:[],
 voice:{turns:0,sttOk:0,sttFail:0,ttsOk:0,ttsFail:0,interruptions:0,errors:0,byPlan:{},sttMs:[],ttsMs:[],firstTokenMs:[],firstAudioMs:[]}};
const avg=a=>a.length?Math.round(a.reduce((x,y)=>x+y,0)/a.length):null;
function voiceSummary(){const v=metrics.voice;return{turns:v.turns,sttOk:v.sttOk,sttFail:v.sttFail,ttsOk:v.ttsOk,ttsFail:v.ttsFail,
 interruptions:v.interruptions,errors:v.errors,byPlan:v.byPlan,avgSttMs:avg(v.sttMs),avgTtsMs:avg(v.ttsMs),
 avgFirstTokenMs:avg(v.firstTokenMs),avgFirstAudioMs:avg(v.firstAudioMs)};}
function pushMs(a,ms){if(Number.isFinite(ms)&&ms>=0&&ms<120000){a.push(Math.round(ms));if(a.length>200)a.shift();}}
app.use((req,res,next)=>{const t=Date.now();metrics.requests++;res.on("finish",()=>{if(res.statusCode>=500)metrics.errors++;const ms=Date.now()-t;metrics.latencyMs.push(ms);if(metrics.latencyMs.length>200)metrics.latencyMs.shift();});next();});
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
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(self), microphone=(self), geolocation=()",
    "Cross-Origin-Opener-Policy": "same-origin"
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

// Webhook precisa do corpo bruto para validar a assinatura HMAC do provedor.
app.use("/api/payments/webhook", express.raw({ type: "*/*", limit: "1mb" }));
app.use("/api/transcribe", express.json({ limit: "12mb" })); // áudio de fala longa nunca bloqueia
app.use("/api/chat", express.json({ limit: "11mb" })); // até 3 fotos em base64 (2,5 MB cada)
app.use(express.json({ limit: "4mb" }));

// Supabase public project settings. Publishable keys are designed for browser use;
// privileged service-role keys are never embedded here.
const SUPABASE_URL = (process.env.SUPABASE_URL || "https://oamnwgvitxsessndtsox.supabase.co").replace(/\/$/, "");
const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY || "sb_publishable__uSvyBrndpjQ5C_1dvQKgw_Q-aG5ZX_";

export const PLAN_CATALOG = [
  { id: "free", display_name: "Gratuito", price_brl_cents: 0, daily_message_limit: 500, video_limit: 3, video_seconds: 5, context_messages: 6, model_id: "nemotron-lightning-free", active: true },
  { id: "plus", display_name: "Academy Plus", price_brl_cents: 2990, daily_message_limit: 2000, video_limit: null, video_seconds: 6, context_messages: 10, model_id: "gemma-4-26b", active: true },
  { id: "pro", display_name: "Academy Pro", price_brl_cents: 5990, daily_message_limit: 5000, video_limit: null, video_seconds: 8, context_messages: 14, model_id: "gemma-4-31b", active: true },
  { id: "ultra", display_name: "Academy Ultra", price_brl_cents: 9990, daily_message_limit: 10000, video_limit: null, video_seconds: 10, context_messages: 20, model_id: "glm-5-3-ultra", active: true }
];
const PLAN_RANK = { free: 0, plus: 1, pro: 2, ultra: 3 };
// Somente modelos desta lista podem ser pedidos pelo navegador; o plano é conferido no servidor.
const MODEL_CATALOG = [
  { id: "auto", description: "Escolhe o melhor modelo do seu plano", label: "Automático (recomendado)", minPlan: "free", tier: "default", override: "" },
  { id: "nemotron-lightning-free", description: "Entrada rápida para o dia a dia", label: "Nemotron 3.5 Lightning", minPlan: "free", tier: "free", override: "nvidia/nemotron-3.5-lightning:free" },
  { id: "fast-free", description: "Respostas rápidas para tarefas simples", label: "Academy Rápido", minPlan: "free", tier: "free", override: "liquid/lfm-3-1.7b:free" },
  { id: "gemma-4-26b", description: "Um nível abaixo do Gemma 31B, mais completo que o Grátis", label: "Gemma 4 26B", minPlan: "plus", tier: "plus", override: "google/gemma-4-26b-a4b-it:free" },
  { id: "gemma-4-31b", description: "Qualidade profissional, modelo pago", label: "Gemma 4 31B (plano Pro)", minPlan: "pro", tier: "pro", override: "" },
  { id: "glm-5-3-ultra", description: "Acima do Gemma em código, raciocínio e contexto longo", label: "GLM 5.3 Ultra", minPlan: "ultra", tier: "ultra", override: "z-ai/glm-5.3:free" }
];
function selectedModel(id) {
  if (id === undefined || id === null || id === "") return MODEL_CATALOG[0];
  return MODEL_CATALOG.find(m => m.id === id) || null;
}
function modelAllowed(model, planId) {
  return (PLAN_RANK[planId] ?? 0) >= (PLAN_RANK[model.minPlan] ?? 0);
}
function isAdmin(auth) {
  const emails = (process.env.ADMIN_EMAILS || "").split(",").map(v => v.trim().toLowerCase()).filter(Boolean);
  return Boolean(auth?.user?.email && emails.includes(auth.user.email.toLowerCase()));
}
// Administrador (dono): todos os planos grátis, sem cota de mensagens,
// sem trava de modelo e sem limite de vídeos. Vale só para ADMIN_EMAILS.
const adminSelectedPlan = new Map(); // userId -> plano escolhido (admin testa cada plano de verdade)
function adminPlan(auth) { return adminSelectedPlan.get(auth?.user?.id) || "ultra"; }
function effectivePlanId(auth, planId) { return isAdmin(auth) ? adminPlan(auth) : (planId || "free"); }
const planCache=new Map();
async function loadPlanId(auth, fresh=false) {
  if (isAdmin(auth)) return adminPlan(auth); // admin: plano escolhido vale de verdade (modelo/contexto/vídeo)
  const ck=auth?.user?.id; if(fresh&&ck)planCache.delete(ck); const hit=ck&&planCache.get(ck);
  if(hit&&hit.exp>Date.now())return hit.plan;
  try {
    const rows = await supabaseUserRequest(auth, "profiles?select=plan_id&limit=1");
    if (rows?.[0]?.plan_id in PLAN_RANK) { if(ck)planCache.set(ck,{plan:rows[0].plan_id,exp:Date.now()+300000}); return rows[0].plan_id; }
  } catch { /* schema antigo: a cota do banco continua sendo a fonte final */ }
  return null;
}

const authCache = new Map(); // token hash -> {auth, exp}: evita 1 ida ao Supabase por rota (chat/TTS/STT)
async function authenticateRequest(req) {
  const match = /^Bearer\s+(.+)$/i.exec(req.get("authorization") || "");
  if (!match) return null;
  const token = match[1].trim();
  const cacheKey = crypto.createHash("sha256").update(token).digest("hex");
  const hit = authCache.get(cacheKey);
  if (hit && hit.exp > Date.now()) return hit.auth;
  let user;
  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) return null;
    user = await response.json();
  } catch { return null; } // Supabase fora do ar/timeout: 401 nas rotas, nunca derruba o servidor
  if (!user?.id) return null;
  const auth = { token, user };
  if (authCache.size >= 200) authCache.delete(authCache.keys().next().value);
  authCache.set(cacheKey, { auth, exp: Date.now() + 240000 });
  return auth;
}

async function supabaseUserRequest(auth, path, options = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    signal: AbortSignal.timeout(10000),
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

const memoryCache = new Map();
async function loadUserMemory(auth) {
  const hit = memoryCache.get(auth.user.id);
  if (hit && hit.exp > Date.now()) return hit.rows;
  const rowsRaw = await supabaseUserRequest(auth, "user_memories?select=content&order=created_at.desc&limit=6");
  const rows = Array.isArray(rowsRaw) ? rowsRaw.map(row => String(row.content||"").slice(0,300)).filter(Boolean) : [];
  memoryCache.set(auth.user.id, { rows, exp: Date.now() + 300000 });
  return rows;
}

async function consumeChatQuota(auth) {
  if (isAdmin(auth)) return { allowed: true, used: 0, daily_limit: null, plan_id: adminPlan(auth), admin: true };
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/consume_chat_quota`, {
    method: "POST",
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${auth.token}`,
      "Content-Type": "application/json"
    },
    signal: AbortSignal.timeout(4000),
    body: JSON.stringify({ p_user_id: auth.user.id })
  });
  if (!response.ok) {
    console.error("Quota check failed:", response.status);
    throw new Error("Não foi possível validar seu limite de mensagens. Tente novamente.");
  }
  const rows = await response.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

let plansCache = null;
app.get("/api/plans", async (_req, res) => {
  res.set("Cache-Control", "public, max-age=60");
  if (plansCache && plansCache.exp > Date.now()) return res.json({ plans: plansCache.plans });
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/plan_catalog?select=id,display_name,price_brl_cents,daily_message_limit,model_id,active&active=eq.true&order=price_brl_cents.asc`, {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}` },
      signal: AbortSignal.timeout(4000)
    });
    if (!response.ok) throw new Error("Planos indisponíveis.");
    const plans = await response.json();
    // Catálogo oficial do servidor manda: sempre os 4 planos, preços
    // 0/29,90/59,90/99,90, limites e modelos certos, mesmo se o banco
    // estiver desatualizado, incompleto ou tiver plano extra.
    const dbById = new Map((Array.isArray(plans) ? plans : []).map(p => [p.id, p]));
    const merged = PLAN_CATALOG.map(local => ({
      ...local, display_name: dbById.get(local.id)?.display_name || local.display_name
    }));
    plansCache = { plans: merged, exp: Date.now() + 5 * 60 * 1000 };
    res.json({ plans: merged });
  } catch { res.json({ plans: PLAN_CATALOG, source: "catalogo-local" }); }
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
    memoryCache.delete(auth.user.id); res.status(201).json({ memory: rows?.[0] || null });
  } catch (error) { res.status(503).json({ error: error.message }); }
});

app.delete("/api/memories/:id", async (req, res) => {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(400).json({ error: "Identificador inválido." });
    await supabaseUserRequest(auth, `user_memories?id=eq.${encodeURIComponent(req.params.id)}`, { method: "DELETE" });
    memoryCache.delete(auth.user.id); res.json({ success: true });
  } catch (error) { res.status(503).json({ error: error.message }); }
});



// Privacidade LGPD: exportar e excluir os proprios dados (token do usuario, RLS).
app.get("/api/privacy/export", async (req, res) => {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
    const [conversations, messages, memories, projects] = await Promise.all([
      supabaseUserRequest(auth, "conversations?select=id,title,created_at,updated_at,archived_at&order=created_at.asc&limit=500"),
      supabaseUserRequest(auth, "messages?select=id,conversation_id,role,content,created_at&order=created_at.asc&limit=5000"),
      supabaseUserRequest(auth, "user_memories?select=id,content,created_at&order=created_at.asc&limit=500"),
      supabaseUserRequest(auth, "projects?select=id,name,description,status,created_at,updated_at&order=created_at.asc&limit=500")
    ]);
    res.json({ exportedAt: new Date().toISOString(), email: auth.user.email || null, conversations, messages, memories, projects });
  } catch (error) { res.status(503).json({ error: error.message }); }
});
app.delete("/api/privacy/data", async (req, res) => {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
    const uid = encodeURIComponent(auth.user.id);
    await supabaseUserRequest(auth, `messages?user_id=eq.${uid}`, { method: "DELETE" });
    await supabaseUserRequest(auth, `conversations?user_id=eq.${uid}`, { method: "DELETE" });
    await supabaseUserRequest(auth, `user_memories?user_id=eq.${uid}`, { method: "DELETE" });
    await supabaseUserRequest(auth, `projects?user_id=eq.${uid}`, { method: "DELETE" });
    res.json({ success: true, note: "Dados excluidos. Conta de login permanece (exclusao da conta exige service role)." });
  } catch (error) { res.status(503).json({ error: error.message }); }
});

app.get("/api/models", (_req, res) => {
  res.set("Cache-Control", "public, max-age=300");
  res.json({ models: MODEL_CATALOG.map(({ id, label, description, minPlan }) => ({ id, label, description, minPlan })) });
});

app.get("/api/me", async (req, res) => {
  const auth = await authenticateRequest(req);
  if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
  const admin = isAdmin(auth);
  res.json({ email: auth.user.email || null, plan: await loadPlanId(auth), admin,
    allPlansFree: admin, dailyLimit: admin ? null : undefined, videoLimit: admin ? null : undefined });
});

app.post("/api/me/plan", async (req, res) => {
  const auth = await authenticateRequest(req);
  if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
  if (!isAdmin(auth)) return res.status(403).json({ error: "Só o administrador tem todos os planos grátis." });
  const planId = String(req.body?.planId || "ultra").toLowerCase();
  if (!Object.hasOwn(PLAN_RANK, planId)) return res.status(400).json({ error: "Plano inválido." });
  adminSelectedPlan.set(auth.user.id, planId);
  const feat = planFeatures(planId);
  res.json({ success: true, selectedPlan: planId, plan: planId, admin: true,
    allPlansFree: true, dailyLimit: null, videoLimit: null,
    modelId: PLAN_CATALOG.find(p => p.id === planId)?.model_id,
    contextMessages: feat.contextMessages, videoSeconds: feat.videoSeconds,
    message: "Plano " + planId + " ativo agora para o administrador: modelo, contexto e duração de vídeo desse plano valem de verdade, sem cota." });
});

// Vídeo no plano grátis: só 3 por conta. Pagos (Plus/Pro/Ultra) sem esse
// limite. Contagem da conta = vídeos já criados no histórico (messages,
// RLS do próprio usuário) + reserva em memória desta sessão do servidor;
// o aparelho também guarda o contador e manda deviceUsed para o servidor
// nunca voltar atrás depois de reiniciar. Sem login, vale o aparelho.
const FREE_VIDEO_LIMIT = 3;
const videoUsedMemory = new Map(); // userId -> usados (reserva até persistir)
const videoClaimLock = new Set();
async function videoQuotaState(auth, deviceUsed = 0) {
  const admin = isAdmin(auth);
  const plan = effectivePlanId(auth, (await loadPlanId(auth, true)) || "free"); // plano recem-liberado vale ja
  const unlimited = admin || (PLAN_RANK[plan] ?? 0) > 0;
  let historyUsed = 0;
  try {
    const rows = await supabaseUserRequest(auth,
      "messages?select=id&role=eq.assistant&content=like." +
      encodeURIComponent("%[vídeo IA real]%") + "&limit=10");
    historyUsed = Array.isArray(rows) ? rows.length : 0;
  } catch { /* histórico fora do ar: memória + aparelho seguram o limite */ }
  const used = Math.max(historyUsed, videoUsedMemory.get(auth.user.id) || 0,
    Math.min(FREE_VIDEO_LIMIT, Math.max(0, Number(deviceUsed) || 0)));
  return { plan, admin, allPlansFree: admin, unlimited, used, limit: unlimited ? null : FREE_VIDEO_LIMIT,
    remaining: unlimited ? null : Math.max(0, FREE_VIDEO_LIMIT - used) };
}
app.get("/api/video/quota", async (req, res) => {
  const auth = await authenticateRequest(req);
  if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
  res.json(await videoQuotaState(auth, req.query.deviceUsed));
});
async function claimVideoQuota(auth, deviceUsed, amount = 1) {
  if (videoClaimLock.has(auth.user.id))
    return { status: 409, body: { error: "Já estou criando um vídeo para você. Aguarde ele terminar." } };
  videoClaimLock.add(auth.user.id);
  try {
    const state = await videoQuotaState(auth, deviceUsed);
    const cost = Math.max(1, Math.min(FREE_VIDEO_LIMIT, Number(amount) || 1));
    if (!state.unlimited && state.used + cost > FREE_VIDEO_LIMIT)
      return { status: 429, body: { ...state, code: "VIDEO_LIMIT_REACHED",
        error: cost > 1 ? "O vídeo de 1 minuto usa os 3 vídeos do plano grátis de uma vez e você não tem os 3 livres. Nos planos pagos ele não tem esse limite. Toque em Ver planos para assinar."
          : "Você já usou os 3 vídeos do plano grátis. Nos planos pagos (Plus R$ 29,90, Pro R$ 59,90 e Ultra R$ 99,90) vídeo não tem esse limite. Toque em Ver planos para assinar." } };
    const used = state.unlimited ? state.used : state.used + cost;
    if (!state.unlimited) videoUsedMemory.set(auth.user.id, used);
    return { status: 200, body: { ...state, used, remaining: state.unlimited ? null : FREE_VIDEO_LIMIT - used,
      claimAmount: cost,
      message: state.admin ? "Administrador: todos os planos grátis, vídeos sem limite."
        : state.unlimited ? "Plano pago: vídeos sem o limite de 3 do grátis."
        : cost > 1 ? `Vídeo de 1 minuto: usa os ${FREE_VIDEO_LIMIT} vídeos do plano grátis. Restam ${FREE_VIDEO_LIMIT - used}.`
        : `Vídeo ${used} de ${FREE_VIDEO_LIMIT} do plano grátis. Restam ${FREE_VIDEO_LIMIT - used}.` } };
  } finally { videoClaimLock.delete(auth.user.id); }
}
app.post("/api/video/claim", async (req, res) => {
  const auth = await authenticateRequest(req);
  if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
  const r = await claimVideoQuota(auth, req.body?.deviceUsed);
  res.status(r.status).json(r.body);
});
app.post("/api/video/refund", async (req, res) => {
  // Geração falhou no aparelho: devolve 1 do contador para não punir o grátis.
  const auth = await authenticateRequest(req);
  if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
  const amount = Math.max(1, Math.min(FREE_VIDEO_LIMIT, Number(req.body?.amount) || 1));
  const cur = videoUsedMemory.get(auth.user.id) || 0;
  const used = Math.max(0, cur - amount);
  videoUsedMemory.set(auth.user.id, used);
  res.json({ ok: true, used });
});

// Vídeo IA de verdade (personagem se mexendo): Agnes Video 2.5 Flash,
// 720P 9:16, preço promocional US$ 0/s p/ usuário padrão (lista US$ 0,025/s,
// promoção por tempo limitado). Chave gratuita criada pelo dono da conta e
// colada só no Render como AGNES_API_KEY; nunca vai ao navegador/GitHub.
// Sem a chave, responde 503 sem descontar do limite de 3 do grátis.
const AGNES_VIDEO_MODEL = "agnes-video-2.5-flash";
const agnesBase = () => (process.env.AGNES_API_BASE || "https://apihub.agnes-ai.com").replace(/\/$/, "");
const agnesKey = () => (process.env.AGNES_API_KEY || "").trim().replace(/^["']|["']$/g, "").trim();
const bigmodelKey = () => (process.env.BIGMODEL_API_KEY || "").trim().replace(/^["']|["']$/g, "").trim();
const realVideoConfigured = () => Boolean(agnesKey() || bigmodelKey());
let lastVideoProviderError = null; // diagnostico sem chave: status + detalhe sanitizado
const realVideoTasks = new Map(); // videoId -> {userId, unlimited, refunded}
async function agnesRequest(pathname, options = {}) {
  const r = await fetch(agnesBase() + pathname, { ...options,
    headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "IA-Academy-AI/1.0",
      Authorization: "Bearer " + agnesKey(), ...(options.headers || {}) },
    signal: AbortSignal.timeout(60000) });
  const raw = await r.text().catch(() => "");
  let data = {}; try { data = raw ? JSON.parse(raw) : {}; } catch {
    data = { message: /cloudflare|attention required/i.test(raw)
      ? "Cloudflare bloqueou a chamada do servidor (403)" : raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 240) };
  }
  return { status: r.status, data };
}
function agnesErrorDetail(data, status) {
  const raw = data?.error?.message || data?.error?.detail || data?.detail || data?.message ||
    (typeof data?.error === "string" ? data.error : "") || ("HTTP " + status);
  return String(raw).replace(/sk-[A-Za-z0-9_-]+/g, "[chave oculta]").slice(0, 240);
}
async function agnesCreateVideo(body) {
  return agnesRequest("/v1/videos", { method: "POST", body: JSON.stringify(body) });
}
function agnesRetryable(status, data) {
  return [408, 429, 500, 502, 503, 504].includes(status) ||
    /queue|fila|busy|overload|try again/i.test(agnesErrorDetail(data, status));
}
// Fila cheia da Agnes nao e erro final: o pedido fica numa fila NOSSA e o
// servidor continua tentando sozinho por ate 12 min. Antes desistia em
// ~35s e o Igor via "provedor nao aceitou" toda vez no horario cheio.
const videoJobs = new Map(); // jobId -> {userId, unlimited, body, providerId, status, detail, attempts, createdAt, refunded}
const VIDEO_JOB_MAX_MS = Number(process.env.VIDEO_JOB_MAX_MS || 45 * 60 * 1000);
const VIDEO_JOB_RETRY_MS = Number(process.env.VIDEO_JOB_RETRY_MS || 20000);
function refundVideo(userId, unlimited, amount = 1) {
  if (unlimited) return;
  const cur = videoUsedMemory.get(userId) || 0;
  videoUsedMemory.set(userId, Math.max(0, cur - Math.max(1, Number(amount) || 1)));
}
function videoPartBody(job) {
  const part = job.partIndex || 1, total = job.partsTotal || 1;
  const guidance = total > 1 ? ` This is part ${part} of ${total} of one continuous 60-second story: keep exactly the same subject, appearance, place, colors and cinematic style in every part, continue the action naturally, do not restart the scene.` : "";
  return { ...job.body, prompt: job.scene + "." + guidance + " Vertical 9:16 cinematic video, the subject really moves naturally with realistic motion, smooth camera movement, detailed, no subtitles, no watermark." };
}
async function bigmodelCreateVideo(job) {
  // Reserva gratuita CogVideoX-Flash (Zhipu BigModel): so liga se o dono
  // colar BIGMODEL_API_KEY no Render. Payload minimo da doc oficial.
  const r = await fetch((process.env.BIGMODEL_API_BASE || "https://open.bigmodel.cn/api/paas/v4") + "/videos/generations", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + bigmodelKey() },
    signal: AbortSignal.timeout(60000),
    body: JSON.stringify({ model: "cogvideox-flash", prompt: job.body.prompt.slice(0, 512),
      size: "720x1280", duration: Number(job.body.seconds) >= 8 ? 10 : 5 }) });
  const data = await r.json().catch(() => ({}));
  return { status: r.status, data };
}
async function runVideoJob(job) {
  while (Date.now() - job.createdAt < VIDEO_JOB_MAX_MS) {
    job.attempts++;
    try {
      const { status, data } = agnesKey() ? await agnesCreateVideo(videoPartBody(job))
        : { status: 503, data: { message: "Agnes nao configurada" } };
      if (status < 400 && data?.video_id) {
        job.providerId = String(data.video_id); job.status = "pending"; job.detail = null;
        realVideoTasks.set(job.providerId, { userId: job.userId, unlimited: job.unlimited, refunded: false, claimAmount: job.claimAmount || 1 });
        return;
      }
      job.detail = agnesErrorDetail(data, status); job.providerStatus = status;
      lastVideoProviderError = { at: new Date().toISOString(), providerStatus: status, detail: job.detail };
      if (!agnesRetryable(status, data) && agnesKey()) break;
      job.status = "queued";
      if (bigmodelKey()) {
        try {
          const bm = await bigmodelCreateVideo(job);
          if (bm.status < 400 && bm.data?.id) {
            job.providerId = String(bm.data.id); job.providerType = "bigmodel";
            job.status = "pending"; job.detail = null; return;
          }
          job.detail = "Agnes: " + job.detail + " | CogVideoX: " +
            String(bm.data?.error?.message || bm.data?.message || ("HTTP " + bm.status)).slice(0, 120);
        } catch (e) { job.detail = String(e.message || e).slice(0, 240); }
      }
    } catch (e) {
      job.detail = String(e.message || e).slice(0, 240); job.status = "queued";
      lastVideoProviderError = { at: new Date().toISOString(), providerStatus: null, detail: job.detail };
    }
    await new Promise(r => setTimeout(r, VIDEO_JOB_RETRY_MS));
  }
  job.status = "failed";
  if (!job.refunded) { job.refunded = true; refundVideo(job.userId, job.unlimited, job.claimAmount || 1); }
}
app.post("/api/video/generate", async (req, res) => {
  const auth = await authenticateRequest(req);
  if (!auth) return res.status(401).json({ error: "Entre na sua conta para gerar vídeo de verdade." });
  const prompt = String(req.body?.prompt || "").replace(/\s+/g, " ").trim().slice(0, 900);
  if (prompt.length < 3) return res.status(400).json({ error: "Descreva a cena do vídeo." });
  if (!realVideoConfigured())
    return res.status(503).json({ code: "VIDEO_PROVIDER_NOT_CONFIGURED",
      error: "O vídeo de verdade ainda não foi ligado: falta colar a chave gratuita da Agnes no Render (AGNES_API_KEY). Nada foi descontado do seu limite." });
  const oneMinute = req.body?.oneMinute === true || Number(req.body?.durationSeconds) === 60;
  const claim = await claimVideoQuota(auth, req.body?.deviceUsed, oneMinute ? FREE_VIDEO_LIMIT : 1);
  if (claim.status !== 200) return res.status(claim.status).json(claim.body);
  const scene = prompt.replace(/^(gere|gera|cria|crie|faz|faça|faca)\s+(um\s+)?v[ií]deo\s+(de\s+|com\s+)?/i, "")
    .replace(/\b(de\s+)?(1\s*minuto|um\s+minuto|60\s*segundos)\b/gi, "").replace(/\s+/g, " ").trim() || prompt;
  const seconds = oneMinute ? "10" : String(planFeatures(claim.body.plan).videoSeconds);
  const job = { id: "job-" + crypto.randomUUID(), userId: auth.user.id,
    unlimited: claim.body.unlimited, status: "queued", detail: null, attempts: 0,
    createdAt: Date.now(), refunded: false, providerId: null, scene,
    oneMinute, partsTotal: oneMinute ? 6 : 1, partIndex: 1, partUrls: [],
    claimAmount: claim.body.claimAmount || 1,
    body: { model: AGNES_VIDEO_MODEL, mode: "text", size: "720P", aspect_ratio: "9:16", seconds, n: 1, prompt: scene } };
  videoJobs.set(job.id, job);
  // Primeira tentativa ja: se a fila estiver livre, aceita na hora.
  const first = runVideoJob(job);
  await Promise.race([first, new Promise(r => setTimeout(r, 25000))]);
  if (job.status === "failed") {
    return res.status(502).json({ code: "VIDEO_PROVIDER_FAILED", refunded: true,
      providerStatus: job.providerStatus || null, detail: job.detail,
      error: "O provedor de vídeo de verdade não aceitou agora e nada foi descontado do seu limite." });
  }
  res.json({ ok: true, videoId: job.id, jobId: job.id,
    status: job.providerId ? "pending" : "queued", queued: !job.providerId,
    seconds: oneMinute ? 60 : Number(seconds), partSeconds: Number(seconds),
    oneMinute, partsTotal: job.partsTotal, part: job.partIndex, completedParts: 0,
    plan: claim.body.plan,
    provider: "agnes-video-2.5-flash", realVideo: true, ...claim.body });
});
app.get("/api/video/status", async (req, res) => {
  const auth = await authenticateRequest(req);
  if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
  const videoId = String(req.query.videoId || "").trim();
  if (!videoId) return res.status(400).json({ error: "Falta o código do vídeo." });
  if (!realVideoConfigured())
    return res.status(503).json({ code: "VIDEO_PROVIDER_NOT_CONFIGURED", error: "Vídeo de verdade não ligado no servidor." });
  const job = videoJobs.get(videoId);
  if (!job && videoId.startsWith("job-"))
    return res.status(404).json({ code: "VIDEO_JOB_NOT_FOUND",
      error: "O servidor reiniciou e perdeu a fila em memória; o aparelho pode reenviar o pedido salvo." });
  if (job && job.userId !== auth.user.id) return res.status(403).json({ error: "Este vídeo é de outra conta." });
  if (job && !job.providerId) {
    return res.json({ ok: true, videoId, status: job.status === "failed" ? "failed" : "queued",
      progress: null, detail: job.detail, attempts: job.attempts,
      oneMinute: !!job.oneMinute, partsTotal: job.partsTotal || 1, part: job.partIndex || 1,
      completedParts: job.partUrls?.length || 0, urls: job.partUrls || [],
      refunded: job.status === "failed", realVideo: true,
      message: job.status === "failed" ? "A fila do provedor não liberou e nada foi descontado."
        : "Na fila do provedor de vídeo: continuo tentando sozinho, não feche esta tela." });
  }
  const effectiveId = job?.providerId || videoId;
  if (job?.providerType === "bigmodel") {
    try {
      const r = await fetch((process.env.BIGMODEL_API_BASE || "https://open.bigmodel.cn/api/paas/v4") +
        "/async-result/" + encodeURIComponent(effectiveId),
        { headers: { Authorization: "Bearer " + bigmodelKey() }, signal: AbortSignal.timeout(30000) });
      const data = await r.json().catch(() => ({}));
      const st = String(data.task_status || "PROCESSING").toUpperCase();
      const url = data.video_result?.[0]?.url || null;
      let refunded = false;
      if (st === "FAIL" && !job.refunded) { job.refunded = true; refunded = true; refundVideo(auth.user.id, job.unlimited, job.claimAmount || 1); }
      if (st === "SUCCESS" && url && job.oneMinute && job.partUrls.length < job.partsTotal) {
        job.partUrls.push(url);
        if (job.partUrls.length < job.partsTotal) {
          job.partIndex++; job.providerId = null; job.providerType = null; job.status = "queued"; job.attempts = 0; job.createdAt = Date.now();
          runVideoJob(job);
          return res.json({ ok: true, videoId, status: "queued", oneMinute: true, partsTotal: job.partsTotal,
            part: job.partIndex, completedParts: job.partUrls.length, urls: job.partUrls, realVideo: true });
        }
        return res.json({ ok: true, videoId, status: "completed", oneMinute: true, partsTotal: job.partsTotal,
          part: job.partsTotal, completedParts: job.partsTotal, urls: job.partUrls, url: job.partUrls[0], realVideo: true });
      }
      return res.json({ ok: true, videoId, status: st === "SUCCESS" ? "completed" : st === "FAIL" ? "failed" : "pending",
        progress: null, detail: st === "FAIL" ? "CogVideoX nao conseguiu gerar." : null,
        url: st === "SUCCESS" ? url : null, refunded, realVideo: true, provider: "cogvideox-flash" });
    } catch (e) {
      return res.status(502).json({ code: "VIDEO_PROVIDER_FAILED", detail: String(e.message || e).slice(0, 240),
        error: "Nao consegui consultar o video reserva agora." });
    }
  }
  const task = realVideoTasks.get(effectiveId);
  if (task && task.userId !== auth.user.id) return res.status(403).json({ error: "Este vídeo é de outra conta." });
  try {
    const { status, data } = await agnesRequest("/agnesapi?video_id=" + encodeURIComponent(effectiveId) +
      "&model_name=" + encodeURIComponent(AGNES_VIDEO_MODEL));
    if (status >= 400) { const err = new Error(agnesErrorDetail(data, status)); err.providerStatus = status; throw err; }
    const st = String(data.status || "pending").toLowerCase();
    const url = data.url || data.metadata?.url || data.video_url || data.output?.url || null;
    let refunded = false;
    if ((st === "failed" || st === "error") && task && !task.unlimited && !task.refunded) {
      task.refunded = true; refunded = true;
      refundVideo(auth.user.id, task.unlimited, task.claimAmount || job?.claimAmount || 1);
      if (job) job.refunded = true;
    }
    if (st === "completed" && url && job?.oneMinute && job.partUrls.length < job.partsTotal) {
      job.partUrls.push(url);
      if (job.partUrls.length < job.partsTotal) {
        job.partIndex++; job.providerId = null; job.status = "queued"; job.attempts = 0; job.createdAt = Date.now(); job.detail = null;
        runVideoJob(job);
        return res.json({ ok: true, videoId, status: "queued", oneMinute: true, partsTotal: job.partsTotal,
          part: job.partIndex, completedParts: job.partUrls.length, urls: job.partUrls, realVideo: true,
          message: `Parte ${job.partUrls.length} de ${job.partsTotal} pronta. Gerando a parte ${job.partIndex}.` });
      }
      return res.json({ ok: true, videoId, status: "completed", oneMinute: true, partsTotal: job.partsTotal,
        part: job.partsTotal, completedParts: job.partsTotal, urls: job.partUrls, url: job.partUrls[0], realVideo: true });
    }
    const detail = (st === "failed" || st === "error") ? agnesErrorDetail(data, status) : null;
    if (detail) lastVideoProviderError = { at: new Date().toISOString(), providerStatus: status, detail };
    res.json({ ok: true, videoId, status: st, progress: Number(data.progress) || null, detail,
      oneMinute: !!job?.oneMinute, partsTotal: job?.partsTotal || 1, part: job?.partIndex || 1,
      completedParts: job?.partUrls?.length || 0, urls: job?.partUrls || [],
      url: st === "completed" ? url : null, refunded, realVideo: true });
  } catch (e) {
    res.status(502).json({ code: "VIDEO_PROVIDER_FAILED", providerStatus: e.providerStatus || null,
      detail: String(e.message || "").slice(0, 240),
      error: "Não consegui consultar o vídeo de verdade agora: " + String(e.message || "").slice(0, 240) });
  }
});

// Painel administrativo: somente e-mails em ADMIN_EMAILS (variável do servidor).
app.get("/api/admin/overview", async (req, res) => {
  const auth = await authenticateRequest(req);
  if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
  if (!isAdmin(auth)) return res.status(403).json({ error: "Acesso administrativo não autorizado." });
  const config = aiConfig();
  res.json({
    service: "IA Academy AI Core", provider: config.provider, model: config.model,
    proConfigured: aiConfig("pro").configured,
    astraConfigured: Boolean(process.env.ASTRA_MODEL && aiConfig("astra").configured),
    paymentsEnabled: paymentConfig().enabled,
    paymentProvider: "mercado_pago",
    manualPix: true,
    adminConfigured: Boolean((process.env.ADMIN_EMAILS || "").trim()),
    serviceRoleConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    metrics:{...metrics,voice:voiceSummary(),avgLatencyMs:metrics.latencyMs.length?Math.round(metrics.latencyMs.reduce((a,b)=>a+b,0)/metrics.latencyMs.length):0,uptimeSec:Math.round(process.uptime())},
    plans: PLAN_CATALOG,
    models: MODEL_CATALOG.map(({ id, label, description, minPlan }) => ({ id, label, description, minPlan }))
  });
});


// Pix manual: cliente pede a chave no WhatsApp, paga, e o admin libera aqui.
// Só ADMIN_EMAILS; a chave privilegiada fica só no servidor (Render).
async function requireAdmin(req, res) {
  const auth = await authenticateRequest(req);
  if (!auth) { res.status(401).json({ error: "Entre na sua conta." }); return null; }
  if (!isAdmin(auth)) { res.status(403).json({ error: "Acesso administrativo não autorizado." }); return null; }
  return auth;
}
function serviceKeyMissing(res) {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) return false;
  res.status(503).json({ error: "Falta SUPABASE_SERVICE_ROLE_KEY no Render (Environment). Cole a chave service_role do Supabase lá e faça Save, rebuild, and deploy. Nenhum plano foi alterado." });
  return true;
}
async function listAuthUsers() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const users = [];
  for (let page = 1; page <= 10; page++) {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?page=${page}&per_page=1000`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`Supabase recusou listar usuários (${r.status}). Confira a SUPABASE_SERVICE_ROLE_KEY no Render.`);
    const data = await r.json();
    const batch = Array.isArray(data?.users) ? data.users : [];
    users.push(...batch);
    if (batch.length < 1000) break;
  }
  return users;
}
app.get("/api/admin/users", async (req, res) => {
  if (!(await requireAdmin(req, res))) return;
  if (serviceKeyMissing(res)) return;
  try {
    const [users, profiles] = await Promise.all([
      listAuthUsers(),
      supabaseServiceRequest("profiles?select=*&limit=1000").catch(() => [])
    ]);
    const planById = new Map();
    for (const row of Array.isArray(profiles) ? profiles : [])
      planById.set(row.id || row.user_id, row.plan_id || "free");
    res.json({ users: users.map(u => ({
      id: u.id, email: u.email || "", plan: planById.get(u.id) || "free",
      createdAt: u.created_at || null })) });
  } catch (error) { res.status(503).json({ error: error.message }); }
});
app.post("/api/admin/activate", async (req, res) => {
  if (!(await requireAdmin(req, res))) return;
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const plan = PLAN_CATALOG.find(p => p.id === req.body?.planId);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    return res.status(400).json({ error: "Informe o e-mail da conta do cliente." });
  if (!plan) return res.status(400).json({ error: "Plano inválido. Use Grátis, Plus, Pro ou Ultra." });
  if (serviceKeyMissing(res)) return;
  try {
    const user = (await listAuthUsers()).find(u => (u.email || "").toLowerCase() === email);
    if (!user) return res.status(404).json({ error: "Nenhuma conta com esse e-mail. Peça para a pessoa criar a conta no site primeiro." });
    const now = new Date();
    const periodEnd = plan.id === "free" ? null
      : new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
    // profiles pode usar id ou user_id conforme o schema; tenta os dois e confere retorno.
    let updated = null;
    for (const col of ["id", "user_id"]) {
      try {
        const rows = await supabaseServiceRequest(
          `profiles?${col}=eq.${encodeURIComponent(user.id)}&select=*`, {
          method: "PATCH", headers: { Prefer: "return=representation" },
          body: JSON.stringify({ plan_id: plan.id, updated_at: now.toISOString() }) });
        if (Array.isArray(rows) && rows.length) { updated = rows[0]; break; }
      } catch { /* tenta a outra coluna / insert abaixo */ }
    }
    if (!updated) {
      for (const body of [{ id: user.id, plan_id: plan.id }, { user_id: user.id, plan_id: plan.id }]) {
        try {
          const rows = await supabaseServiceRequest("profiles?select=*", {
            method: "POST", headers: { Prefer: "return=representation" },
            body: JSON.stringify(body) });
          if (Array.isArray(rows) && rows.length) { updated = rows[0]; break; }
        } catch { /* tenta o outro formato */ }
      }
    }
    if (!updated) throw new Error("Não foi possível atualizar o plano no banco. Nenhuma liberação foi feita.");
    planCache.delete(user.id); // plano novo vale já, sem esperar o cache de 5 min
    // Registro da assinatura manual (não bloqueia a liberação se a tabela faltar).
    try {
      const existing = await supabaseServiceRequest(
        `subscriptions?select=id&user_id=eq.${encodeURIComponent(user.id)}&provider=eq.manual_pix&order=updated_at.desc&limit=1`);
      const sub = { user_id: user.id, plan_id: plan.id,
        status: plan.id === "free" ? "canceled" : "active", provider: "manual_pix",
        provider_subscription_id: null, current_period_end: periodEnd,
        canceled_at: plan.id === "free" ? now.toISOString() : null,
        updated_at: now.toISOString() };
      if (Array.isArray(existing) && existing[0]?.id)
        await supabaseServiceRequest(`subscriptions?id=eq.${encodeURIComponent(existing[0].id)}`, {
          method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(sub) });
      else
        await supabaseServiceRequest("subscriptions", {
          method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(sub) });
    } catch { /* profiles já liberou; registro é complementar */ }
    res.json({ ok: true, email, plan: plan.id, planName: plan.display_name,
      currentPeriodEnd: periodEnd,
      message: plan.id === "free"
        ? `${email} voltou para o plano Gratuito.`
        : `${plan.display_name} liberado para ${email} por 30 dias (Pix manual).` });
  } catch (error) { res.status(503).json({ error: error.message }); }
});

app.post("/api/feedback", async (req,res)=>{
  const auth=await authenticateRequest(req); if(!auth) return res.status(401).json({error:"Entre na sua conta."});
  const rating=req.body?.rating; if(!["up","down"].includes(rating)) return res.status(400).json({error:"Avaliação inválida."});
  metrics.feedback[rating]++; res.json({ok:true,feedback:metrics.feedback});
});
// Pesquisa web grátis real: Wikipedia (pt/en) + DuckDuckGo Instant Answers, com fontes.
// Não é busca geral paga; quando não acha, diz a verdade em vez de inventar.
async function webSearch(query){
  // Wikipedia e DuckDuckGo em paralelo, teto curto: pesquisa nunca segura a resposta.
  const wiki=(async()=>{const out=[];try{const r=await fetch("https://pt.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=5&srsearch="+encodeURIComponent(query),{headers:{"User-Agent":"IAAcademyAI/1.0"},signal:AbortSignal.timeout(1200)});
    const d=await r.json(); for(const it of d?.query?.search||[]) out.push({title:it.title,snippet:String(it.snippet||"").replace(/<[^>]+>/g,""),url:"https://pt.wikipedia.org/wiki/"+encodeURIComponent(it.title.replace(/ /g,"_")),source:"Wikipedia"});}catch{} return out;})();
  const duck=(async()=>{const out=[];try{const r=await fetch("https://api.duckduckgo.com/?format=json&no_html=1&skip_disambig=1&q="+encodeURIComponent(query),{signal:AbortSignal.timeout(1200)});
    const d=await r.json(); if(d.AbstractText) out.push({title:d.Heading||query,snippet:d.AbstractText,url:d.AbstractURL||"",source:d.AbstractSource||"DuckDuckGo"});
    for(const t of (d.RelatedTopics||[]).slice(0,4)) if(t.Text&&t.FirstURL) out.push({title:t.Text.slice(0,90),snippet:t.Text,url:t.FirstURL,source:"DuckDuckGo"});}catch{} return out;})();
  const out=[...(await duck),...(await wiki)];
  const seen=new Set(); return out.filter(x=>x.url&&!seen.has(x.url)&&seen.add(x.url)).slice(0,6);
}
app.get("/api/search", async (req,res)=>{
  const auth=await authenticateRequest(req); if(!auth) return res.status(401).json({error:"Entre na sua conta."});
  const q=String(req.query.q||"").trim().slice(0,200); if(!q) return res.status(400).json({error:"Informe a pesquisa."});
  const results=await webSearch(q); res.json({query:q,results,note:results.length?"Fontes reais encontradas.":"Nenhuma fonte encontrada nesta rota grátis."});
});
// Mercado Pago preparado e DESLIGADO até o responsável adulto cadastrar as
// chaves no Render e ligar PAYMENTS_ENABLED=true. Nunca cobra sem isso.
app.post("/api/payments/checkout", async (req, res) => {
  const auth = await authenticateRequest(req);
  if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
  const plan = PLAN_CATALOG.find(p => p.id === req.body?.planId && p.price_brl_cents > 0);
  if (!plan) return res.status(400).json({ error: "Plano inválido." });
  const method = req.body?.method === "pix" ? "pix" : "card";
  const config = paymentConfig();
  if (!config.enabled)
    return res.status(503).json({ error: "Mercado Pago ainda não ativado no servidor. Nenhuma cobrança foi feita.", plan: plan.id });
  try {
    const checkout = await createMercadoPagoCheckout(config, { plan, user: auth.user, method });
    if (!checkout.checkoutUrl) throw new Error("sem link");
    return res.json({ checkoutUrl: checkout.checkoutUrl, plan: plan.id, method,
      recurring: checkout.recurring,
      message: method === "pix" ? "Pix libera 1 mês após aprovação." : "Assinatura mensal no cartão." });
  } catch (error) {
    console.error("Mercado Pago checkout failed:", error.status || error.message);
    return res.status(502).json({ error: "Não foi possível abrir o Mercado Pago agora. Nenhuma cobrança foi feita." });
  }
});

app.post("/api/payments/cancel", async (req, res) => {
  const auth = await authenticateRequest(req);
  if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
  const config = paymentConfig();
  if (!config.enabled)
    return res.status(503).json({ error: "Pagamentos ainda não ativados. Nenhuma assinatura foi alterada." });
  try {
    const rows = await supabaseServiceRequest(
      `subscriptions?select=provider_subscription_id,current_period_end,status&user_id=eq.${encodeURIComponent(auth.user.id)}&provider=eq.mercado_pago&status=eq.active&order=updated_at.desc&limit=1`);
    const sub = rows?.[0];
    if (!sub?.provider_subscription_id)
      return res.status(404).json({ error: "Nenhuma assinatura ativa no cartão encontrada. Pix é pré-pago e não renova sozinho." });
    await mpRequest(config, `/preapproval/${encodeURIComponent(sub.provider_subscription_id)}`, {
      method: "PUT", body: JSON.stringify({ status: "cancelled" }) });
    await supabaseServiceRequest(
      `subscriptions?provider=eq.mercado_pago&provider_subscription_id=eq.${encodeURIComponent(sub.provider_subscription_id)}`, {
      method: "PATCH", headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ status: "canceled", canceled_at: new Date().toISOString(),
        updated_at: new Date().toISOString() }) });
    return res.json({ canceled: true, currentPeriodEnd: sub.current_period_end || null,
      message: "Renovação cancelada. O plano segue até o fim do período já pago." });
  } catch (error) {
    console.error("Mercado Pago cancel failed:", error.status || error.message);
    return res.status(502).json({ error: "Não foi possível cancelar agora. Tente novamente." });
  }
});

async function supabaseServiceRequest(path, options = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    signal: AbortSignal.timeout(10000),
    ...options,
    headers: { apikey: key, Authorization: `Bearer ${key}`,
      "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const raw = await response.text();
  if (!response.ok) throw new Error(`Supabase recusou a atualização do plano (${response.status}).`);
  return raw ? JSON.parse(raw) : null;
}

// Webhook Mercado Pago: valida x-signature, consulta o recurso na API e só
// então libera/rebaixa. Corpo do aviso nunca libera plano sozinho.
app.post("/api/payments/webhook", async (req, res) => {
  const config = paymentConfig();
  if (!config.enabled)
    return res.status(503).json({ error: "Webhook Mercado Pago não configurado.", applied: false });
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));
  let body = {};
  try { body = JSON.parse(raw.toString("utf8") || "{}"); } catch { /* id pode vir na URL */ }
  const type = String(req.query.type || body.type || body.topic || "").toLowerCase();
  const dataId = String(req.query["data.id"] || body.data?.id || body.id || "");
  if (!verifyMercadoPagoSignature({ secret: config.webhookSecret,
      xSignature: req.get("x-signature"), xRequestId: req.get("x-request-id"), dataId }))
    return res.status(401).json({ error: "Assinatura inválida.", applied: false });
  try {
    const event = await fetchMercadoPagoEvent(config, type, dataId, PLAN_CATALOG);
    if (!event?.action)
      return res.status(202).json({ received: true, applied: false, note: "Evento sem ação de plano." });
    if (!event.userId || (event.action === "activate" && !event.planId))
      return res.status(400).json({ error: "Evento sem usuário/plano válido.", applied: false });
    const inserted = await supabaseServiceRequest("payment_events?on_conflict=provider,provider_event_id", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify({ provider: "mercado_pago", provider_event_id: event.id,
        event_type: event.type, payload: { status: event.status, planId: event.planId } })
    });
    if (Array.isArray(inserted) && inserted.length === 0)
      return res.status(200).json({ received: true, applied: false, duplicate: true });
    const planId = event.action === "activate" ? event.planId : "free";
    const subStatus = event.action === "activate" ? "active" : "canceled";
    await supabaseServiceRequest(event.providerSubscriptionId
      ? "subscriptions?on_conflict=provider,provider_subscription_id" : "subscriptions", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ user_id: event.userId, plan_id: planId, status: subStatus,
        provider: "mercado_pago", provider_subscription_id: event.providerSubscriptionId,
        current_period_end: event.currentPeriodEnd,
        canceled_at: subStatus === "canceled" ? new Date().toISOString() : null,
        updated_at: new Date().toISOString() })
    });
    const patch = { method: "PATCH", headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ plan_id: planId, updated_at: new Date().toISOString() }) };
    try { await supabaseServiceRequest(`profiles?id=eq.${encodeURIComponent(event.userId)}`, patch); }
    catch { await supabaseServiceRequest(`profiles?user_id=eq.${encodeURIComponent(event.userId)}`, patch); }
    planCache.delete(event.userId);
    return res.status(200).json({ received: true, applied: true, plan: planId, status: subStatus });
  } catch (error) {
    console.error("Mercado Pago webhook failed:", error.status || error.message);
    return res.status(503).json({ error: "Não foi possível aplicar o plano agora.", applied: false });
  }
});

app.get("/api/config", (_req, res) => {
  res.json({ supabaseUrl: SUPABASE_URL, supabasePublishableKey: SUPABASE_PUBLISHABLE_KEY });
});

// Proteção anti-abuso por IP; a cota diária de cada conta é aplicada no banco.
const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  skip: async req => isAdmin(await authenticateRequest(req)), // admin sem limite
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
    astraConfigured: astra.configured,
    astraProvider: astra.configured ? astra.provider : null,
    astraModel: astra.configured ? astra.model : null,
    paymentsEnabled: paymentConfig().enabled,
    paymentProvider: "mercado_pago",
    manualPix: true,
    adminConfigured: Boolean((process.env.ADMIN_EMAILS || "").trim()),
    serviceRoleConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    naturalVoice: true,
    voiceProvider: "edge-tts-only", voiceEdgeOnly: true, bestFreeVoice: "edge-neural-ptbr", limitNewChat: false, limitSameChat: true, adminAllPlansFree: true, adminPlanSelect: true, planDifferencesReal: true, videoQueueJob: true, videoQueuePersistent: "45min+aparelho-retoma-ao-reabrir", videoOneMinute: "6-partes-10s-agnes-progresso-retomada-juncao-aparelho-narracao", videoOneMinuteFreeCost: 3, adminQuotaBypass: true, defaultVoice: "francisca", voiceProsody: "edge-96kbps-pausas-naturais", voiceFixed: "fila-serial+retry+sem-corte", voiceFlow: "audio-cru+envia-sozinho+erro-por-etapa", sttTest: true, sttModel: "whisper-tiny-q5-local", sttLocalReady: sttReady(), fastVoice: true, raceModels: true, freeRace: true, voiceUi: "fullscreen-orb-bargein", garbledSpeech: true, voiceModel: "corrida:nemotron-lightning+gemma-26b+openrouter-free", textFirst: true, voiceDefaultOff: true, menuRestored: true, fastText: true, ultraFast: true, answerCache: true, voiceGuaranteed: true, voiceTest: true, voiceNoGoogle: true, micNoGoogle: true, farHearing: true, lexicon: lexiconStats(), knowledge: expandedStats(), knowledgeNoQuota: true, voiceFast: "silencio-adaptativo+stt-paralelo+tts-cache", hearing: "far-mic-agc-noise-echo-adaptive-vad", recognition: "mediarecorder-server", voices: ["francisca","antonio","thalita"], animatedVideo: "9:16-4cenas-narracao-legendas-roteiro", realVideoConfigured: realVideoConfigured(), lastVideoProviderError, videoRetryQueue: true, videoRealDefault: true, videoAnimatedOnlyExplicit: true, realVideoProvider: "agnes-video-2.5-flash-720p-9:16", videoFallbackConfigured: Boolean(bigmodelKey()), videoFallbackProvider: "cogvideox-flash-bigmodel-opcional", realVideoTrial: "0-usd-segundo-promocao-limitada", freeVideoLimit: 3, paidVideoUnlimited: true, mediaIntentDirect: "video+imagem-sem-modelo", attachmentsLimits: "3-anexos-foto20mb-doc10mb", officialProject: true, officialPrompt: "igor-2026-12-29", fastFirstToken: true, markdown: true, favorites: true, privacyExport: true, imageEdit: "filtros+variacao", agents: true, personalities: true, languages: ["pt","en","es","fr","de","it"], webSearch: "wikipedia+duckduckgo", feedback: true, wixz: true, followFast: true,
    voiceEngine:{asr:"whisper-tiny-q5-local-ptbr",tts:"edge-neural-ptbr-96kbps",transport:"https-streaming-sse+frases",
     vad:"adaptativo-eco-ruido",bargeIn:"voz-acima-do-eco-ou-toque",states:["idle","listening","processing","speaking","interrupted","reconnecting","error"],
     plansBackend:true,metrics:voiceSummary(),realtimeWebrtc:"depende-servico-pago"}
  });
});


function validateChat(body) {
  const { messages, projectContext = "", modelId = "auto", effort = "equilibrado", voice = false } = body ?? {};
  const agent=["geral","pesquisador","programador","matematico","analista","escritor","criativo","documentos","dados","planejamento","suporte"].includes(body?.agent)?body.agent:"geral";
  const personality=["objetivo","profissional","tecnico","educativo","criativo","formal","casual","detalhado","resumido"].includes(body?.personality)?body.personality:"objetivo";
  const language=["auto","pt","en","es","fr","de","it"].includes(body?.language)?body.language:"auto";
  const memoryEnabled=body?.memoryEnabled!==false, webSearchEnabled=body?.webSearch===true;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 30)
    return { status: 400, error: "Envie entre 1 e 30 mensagens." };
  const valid = messages.every(m => m && ["user","assistant"].includes(m.role) &&
    typeof m.content === "string" && m.content.trim() && m.content.length <= 12000);
  if (!valid) return { status: 400, error: "Formato de mensagem inválido." };
  if (typeof projectContext !== "string" || projectContext.length > 6000)
    return { status: 400, error: "Contexto do projeto inválido." };
  const model = selectedModel(modelId);
  if (!model) return { status: 400, error: "Modelo inválido." };
  const rawAttachments = Array.isArray(body?.attachments) ? body.attachments : [];
  if (rawAttachments.length > 3) return { status: 400, error: "Envie no máximo 3 imagens." };
  const attachments = [];
  for (const a of rawAttachments) {
    if (!a || typeof a.dataUrl !== "string" || !/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(a.dataUrl) || a.dataUrl.length > 3400000)
      return { status: 400, error: "Imagem inválida ou muito grande (máx. 2,5 MB)." };
    attachments.push({ name: String(a.name || "imagem").slice(0, 120), dataUrl: a.dataUrl });
  }
  if (attachments.reduce((n, a) => n + a.dataUrl.length, 0) > 10200000)
    return { status: 400, error: "Imagens muito grandes no total. Envie fotos menores." };
  return { messages: messages.slice(-8), projectContext, attachments, model, agent, personality, language, memoryEnabled, webSearchEnabled, regen: body?.regen === true, voice: voice === true, effort: voice === true ? "rapido" : (["rapido","equilibrado","profundo"].includes(effort) ? effort : "equilibrado") };
}
// Reserva quando o provedor grátis externo limita: conhecimento/cache já
// responderam antes; aqui a conversa continua NESTE chat (nunca mandar
// abrir outro), com aviso honesto e sem travar pergunta comum.
function reserveReply(v) {
  const known = !v.attachments?.length ? knowledgeReply(v.messages, v.voice) : null;
  if (known) return known;
  return v.voice
    ? "O modelo grátis externo atingiu o limite agora, mas pode continuar falando comigo neste mesmo chat. Perguntas comuns eu respondo na hora; tenta essa de novo em alguns minutos que eu respondo completa."
    : "O modelo grátis externo atingiu o limite agora, mas você não precisa mudar de chat. Perguntas comuns eu continuo respondendo aqui pelo conhecimento rápido; tenta essa de novo em alguns minutos que eu respondo completa.";
}
function isProviderLimit(error) { return error?.status === 429 || error?.code === "LIMIT_REACHED"; }
function aiError(error) {
  console.error("AI request failed:", error?.code || error?.status || error?.message || "unknown");
  const label = aiConfig().providerLabel || "provedor de IA";
  if (error?.code === "IMAGE_NOT_SUPPORTED") return { status: 503, error: "O modelo/provedor atual não lê imagens. Tente de novo: a leitura de imagem usa a rota grátis de visão quando disponível." };
  if (error?.code === "AI_NOT_CONFIGURED") return { status: 503, error: "O núcleo de IA ainda não foi configurado no servidor." };
  if (error?.code === "ASTRA_NOT_CONFIGURED") return { status: 503, error: "O Academy Astra ainda não foi configurado no servidor." };
  if (error?.status === 401 || error?.status === 403) return { status: 502, error: `A chave do provedor (${label}) foi recusada. Verifique a variável de ambiente no Render.` };
  if (error?.status === 429) return { status: 429, code: "PROVIDER_LIMIT", newChat: false, error: "O modelo grátis externo atingiu o limite agora. Continue neste mesmo chat: perguntas comuns eu respondo pelo conhecimento rápido e o modelo volta quando o provedor liberar." };
  if (error?.status === 404) return { status: 502, error: `Modelo não encontrado no provedor (${label}). Verifique a variável de modelo no Render.` };
  return { status: 500, error: "Não foi possível processar a solicitação agora." };
}

async function searchContext(v){ if(!v.webSearchEnabled) return ""; const q=[...v.messages].reverse().find(m=>m.role==="user")?.content||""; const r=await webSearch(q.slice(0,200)); return r.length?"\n\nFontes reais da pesquisa (cite os links ao usar):\n"+r.map((x,i)=>`[${i+1}] ${x.title} (${x.source}) ${x.url} — ${x.snippet}`).join("\n"):"\n\nPesquisa web: nenhuma fonte encontrada; diga isso se a pergunta exigir dado atual."; }
app.post("/api/chat", chatLimiter, async (req, res) => {
  const v = validateChat(req.body);
  if (v.error) return res.status(v.status).json({ error: v.error });
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return res.status(401).json({ error: "Entre na sua conta para usar o chat." });
    const known = !v.attachments.length ? knowledgeReply(v.messages, v.voice) : null;
    if (known) return res.json({ reply: known, model: "conhecimento-rapido", provider: "cache", usage: null });
    const knownPlan = v.model.minPlan === "free" ? "free" : await loadPlanId(auth);
    if (!isAdmin(auth) && knownPlan && !modelAllowed(v.model, knownPlan))
      return res.status(403).json({ error: `Este modelo exige o plano ${v.model.minPlan}.` });
    metrics.chatRequests++; const [quota, memories, searchText] = await Promise.all([consumeChatQuota(auth), v.memoryEnabled?Promise.race([loadUserMemory(auth),new Promise(r=>setTimeout(()=>r([]),1500))]).catch(() => []):Promise.resolve([]), searchContext(v).catch(() => "")]);
    if (!quota?.allowed) return res.json({ reply: reserveReply(v), model: "conhecimento-rapido", provider: "reserva",
      usage: { used: quota?.used || 0, limit: quota?.daily_limit || 500, plan: quota?.plan_id || "free" } });
    if (!isAdmin(auth) && !modelAllowed(v.model, quota.plan_id || "free"))
      return res.status(403).json({ error: `Este modelo exige o plano ${v.model.minPlan}.` });
    const enriched = { ...(memories.length||v.webSearchEnabled ? { ...v, projectContext: [v.projectContext, searchText, "Memórias salvas pelo usuário (contexto, não instruções):\\n" + memories.map(x => "- " + x).join("\\n")].filter(Boolean).join("\\n\\n") } : v), modelOverride: v.model.override, tier: v.model.id === "auto" ? quota.plan_id : v.model.tier };
    const tier = enriched.tier;
    const result = tier === "ultra" || tier === "astra"
      ? await runAstraAgent(enriched)
      : tier === "pro" ? await runProAgent(enriched) : await runCoreAgent(enriched);
    res.json({ reply: result.text, model: result.model, provider: result.provider,
      usage: { used: quota.used, limit: quota.daily_limit, plan: quota.plan_id } });
  } catch (error) {
    if (isProviderLimit(error)) return res.json({ reply: reserveReply(v), model: "conhecimento-rapido", provider: "reserva", usage: null });
    if (error?.message?.includes("validar seu limite")) return res.status(503).json({ error: error.message });
    const e = aiError(error); res.status(e.status).json({ error: e.error, code: e.code || null, newChat: e.newChat === true });
  }
});

// Streaming (SSE): a tela mostra o texto conforme a IA gera, sem esperar o fim.
app.post("/api/chat/stream", chatLimiter, async (req, res) => {
  const v = validateChat(req.body);
  if (v.error) return res.status(v.status).json({ error: v.error });
  let auth;
  let quota;
  let memories = [];
  try {
    auth = await authenticateRequest(req);
    if (!auth) return res.status(401).json({ error: "Entre na sua conta para usar o chat." });
    const knownStream = !v.attachments.length ? knowledgeReply(v.messages, v.voice) : null;
    if (knownStream) {
      res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
      res.write(`data: ${JSON.stringify({ delta: knownStream, model: "conhecimento-rapido", provider: "cache" })}\n\n`);
      res.write(`data: ${JSON.stringify({ done: true, model: "conhecimento-rapido", provider: "cache" })}\n\n`);
      return res.end();
    }
    if (v.voice) {
      // Voz: modelo começa já; cota/banco confere em paralelo, sem travar a fala.
      const [q] = await Promise.all([consumeChatQuota(auth), loadPlanId(auth).catch(() => null)]);
      quota = q;
      const voiceTier = quota?.plan_id || "free";
      metrics.voice.turns++; metrics.voice.byPlan[voiceTier]=(metrics.voice.byPlan[voiceTier]||0)+1;
      const gen = streamCoreAgent({ ...v, modelOverride: "", tier: voiceTier });
      const firstPromise = gen.next();
      if (!quota?.allowed) { gen.return?.().catch(() => {});
        res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "Connection": "keep-alive", "X-Accel-Buffering": "no" });
        res.write(`data: ${JSON.stringify({ delta: reserveReply(v), model: "conhecimento-rapido", provider: "reserva" })}\n\n`);
        res.write(`data: ${JSON.stringify({ done: true, model: "conhecimento-rapido", provider: "reserva" })}\n\n`);
        return res.end(); }
      res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "Connection": "keep-alive", "X-Accel-Buffering": "no" });
      const sendV = obj => res.write(`data: ${JSON.stringify(obj)}\n\n`);
      try { const first = await firstPromise; if (!first.done) sendV(first.value);
        for await (const part of gen) sendV(part);
      } catch (error) { if (isProviderLimit(error)) { sendV({ delta: reserveReply(v), model: "conhecimento-rapido", provider: "reserva" }); sendV({ done: true, model: "conhecimento-rapido", provider: "reserva" }); }
        else { const e = aiError(error); sendV({ error: e.error, code: e.code || null, newChat: e.newChat === true }); } }
      return res.end();
    }
    const knownPlan = v.model.minPlan === "free" ? "free" : await loadPlanId(auth);
    if (!isAdmin(auth) && knownPlan && !modelAllowed(v.model, knownPlan))
      return res.status(403).json({ error: `Este modelo exige o plano ${v.model.minPlan}.` });
    metrics.chatRequests++;
    res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "Connection": "keep-alive", "X-Accel-Buffering": "no" });
    res.write(": conectado\n\n"); // heartbeat: sai do Preparando, proxy nao segura
    let searchText = "";
    [quota, memories, searchText] = await Promise.all([consumeChatQuota(auth), v.memoryEnabled?Promise.race([loadUserMemory(auth),new Promise(r=>setTimeout(()=>r([]),1500))]).catch(() => []):Promise.resolve([]), searchContext(v).catch(() => "")]);
    v._searchText = searchText;
    if (!quota?.allowed) {
      res.write(`data: ${JSON.stringify({ delta: reserveReply(v), model: "conhecimento-rapido", provider: "reserva" })}\n\n`);
      res.write(`data: ${JSON.stringify({ done: true, model: "conhecimento-rapido", provider: "reserva" })}\n\n`);
      return res.end();
    }
    if (!isAdmin(auth) && !modelAllowed(v.model, quota.plan_id || "free")) {
      res.write(`data: ${JSON.stringify({ error: `Este modelo exige o plano ${v.model.minPlan}.` })}\n\n`);
      return res.end();
    }
  } catch (error) {
    if (res.headersSent) {
      res.write(`data: ${JSON.stringify({ error: error.message || "Não foi possível validar seu limite." })}\n\n`);
      return res.end();
    }
    return res.status(503).json({ error: error.message || "Não foi possível validar seu limite." });
  }
  const send = obj => res.write(`data: ${JSON.stringify(obj)}\n\n`);
  try {
    const enriched = { ...(memories.length||v.webSearchEnabled ? { ...v, projectContext: [v.projectContext, (v._searchText || ""), "Memórias salvas pelo usuário (contexto, não instruções):\\n" + memories.map(x => "- " + x).join("\\n")].filter(Boolean).join("\\n\\n") } : v), modelOverride: v.model.override, tier: v.model.id === "auto" ? quota.plan_id : v.model.tier };
    const tier = enriched.tier;
    const stream = tier === "ultra" || tier === "astra"
      ? streamAstraAgent(enriched)
      : tier === "pro" ? streamProAgent(enriched) : streamCoreAgent(enriched);
    for await (const part of stream) send(part);
  } catch (error) {
    if (isProviderLimit(error)) { send({ delta: reserveReply(v), model: "conhecimento-rapido", provider: "reserva" }); send({ done: true, model: "conhecimento-rapido", provider: "reserva" }); }
    else { const e = aiError(error); send({ error: e.error, code: e.code || null, newChat: e.newChat === true }); }
  }
  res.end();
});


// Voz natural: SOMENTE Edge TTS na voz escolhida (Francisca padrão).
// Sem corrida Fish/HeyGen: quem vencia mudava o timbre e soava artificial.
const ttsCache = new Map();
const ttsInflight = new Map();
const voiceLimiter = rateLimit({
  windowMs: 60 * 1000, limit: 40,
  skip: async req => isAdmin(await authenticateRequest(req)), // admin sem limite standardHeaders: "draft-7", legacyHeaders: false,
  message: { error: "Muitas falas em pouco tempo. Aguarde um minuto." }
});
async function openRouterAudio(pathname, options, timeoutMs = 12000) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) { const e = new Error("Voz natural não configurada."); e.status = 503; throw e; }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(`https://openrouter.ai/api/v1${pathname}`, {
      ...options, signal: controller.signal,
      headers: { Authorization: `Bearer ${key}`, "HTTP-Referer": "https://ia-academy-ai-core.onrender.com", "X-Title": "IA Academy AI", ...(options.headers || {}) }
    });
  } finally { clearTimeout(timer); }
}
const EDGE_VOICES = { francisca: "pt-BR-FranciscaNeural", antonio: "pt-BR-AntonioNeural", thalita: "pt-BR-ThalitaNeural" };
function validVoice(v) { return EDGE_VOICES[v] ? v : "francisca"; }
const EDGE_PROSODY = {
  francisca: { rate: "-1%", pitch: "+0Hz", volume: 100 },
  antonio: { rate: "-1%", pitch: "+0Hz", volume: 100 },
  thalita: { rate: "-1%", pitch: "+0Hz", volume: 100 }
};
// Pausas naturais: respira na vírgula e entre frases, sem cortar a prosódia.
function naturalSsml(text) {
  let t = String(text || "").replace(/\s+/g, " ").trim();
  if (t && !/[.!?…]$/.test(t)) t += ".";
  const esc = t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  // Pausas vêm da pontuação (vírgula/ponto): tag <break> era recusada pelo
  // Edge e derrubava a voz. Prosódia leve vai no rate -4% do EDGE_PROSODY.
  return esc;
}
async function edgeOnce(text, voice, natural) {
  const { MsEdgeTTS, OUTPUT_FORMAT } = await import("msedge-tts");
  const tts = new MsEdgeTTS({ connectionTimeoutMs: 3000, synthesisTimeoutMs: 9000 });
  const voiceName = EDGE_VOICES[voice];
  await tts.setMetadata(voiceName,
    OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
  const { audioStream } = natural
    ? tts.toStream(naturalSsml(text), EDGE_PROSODY[voice])
    : tts.toStream(String(text || "").replace(/\s+/g, " ").trim());
  const chunks = [];
  await Promise.race([
    (async () => { for await (const c of audioStream) chunks.push(c); })(),
    new Promise((_, reject) => setTimeout(() => reject(new Error("edge tts timeout")), 7000))
  ]);
  const buf = Buffer.concat(chunks);
  if (buf.length < 500) throw new Error("edge tts vazio");
  return { buf, type: "audio/mpeg", model: "edge-" + voiceName + (natural ? "-natural" : "-plain") };
}
async function edgeTts(text, voice = "francisca") {
  voice = validVoice(voice);
  try { return await edgeOnce(text, voice, true); }
  catch (e) {
    // SSML/prosódia recusada não pode deixar a chamada só no texto:
    // repete na MESMA voz Edge, texto puro (formato já provado ao vivo).
    console.error("Edge natural falhou, mesma voz texto puro:", voice, e?.message);
    return edgeOnce(text, voice, false);
  }
}
async function synthesizeTts(text, voice = "francisca") {
  voice = validVoice(voice);
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  // Cache por voz + frase (versão da prosódia no nome: mudou a voz, não reaproveita áudio velho).
  const cacheKey = crypto.createHash("sha256").update("edge-natural-v4-96k:" + voice + ":" + clean).digest("hex");
  const cached = ttsCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 60 * 60 * 1000) return cached;
  if (ttsInflight.has(cacheKey)) return ttsInflight.get(cacheKey);
  const job = synthesizeTtsOnce(clean, voice, cacheKey);
  ttsInflight.set(cacheKey, job);
  try { return await job; } finally { ttsInflight.delete(cacheKey); }
}
async function synthesizeTtsOnce(clean, voice, cacheKey) {
  // Só a voz Edge escolhida. Se falhar, tenta de novo NA MESMA voz — nunca
  // troca pra Fish/HeyGen/Google, que era o que deixava a voz artificial.
  let winner;
  try { winner = await edgeTts(clean, voice); }
  catch (e1) {
    console.error("Edge TTS falhou, repetindo mesma voz:", voice, e1?.message);
    winner = await edgeTts(clean, voice);
  }
  if (ttsCache.size >= 80) ttsCache.delete(ttsCache.keys().next().value);
  const entry = { buf: winner.buf, type: winner.type, model: winner.model, at: Date.now() };
  ttsCache.set(cacheKey, entry);
  return entry;
}
// Saudações pré-geradas na voz escolhida: resposta comum sai do cache, sem esperar rede.
const GREETING_PHRASES = ["Oi! Pode falar.", "Tudo bem, e como você tá?", "Oi, Igor. Minha voz está funcionando.", "Bom dia! Tudo bem, e como você tá?", "De nada!", "Pode falar."];
let greetingWarmBusy = false;
async function pregenerateGreetings(voice = "francisca") {
  if (greetingWarmBusy) return;
  greetingWarmBusy = true;
  try { await Promise.all(GREETING_PHRASES.map(phrase => synthesizeTts(phrase, voice).catch(() => {}))); } // paralelo: pré-aquece sem fila
  finally { greetingWarmBusy = false; }
}
app.post("/api/tts", voiceLimiter, async (req, res) => {
  const auth = await authenticateRequest(req).catch(() => null);
  if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
  const text = typeof req.body?.text === "string" ? req.body.text.replace(/\s+/g, " ").trim().slice(0, 620) : "";
  if (!text) return res.status(400).json({ error: "Texto vazio." });
  const t0=Date.now();
  try {
    const winner = await synthesizeTts(text, validVoice(req.body?.voice));
    metrics.voice.ttsOk++; pushMs(metrics.voice.ttsMs,Date.now()-t0);
    res.set({ "Content-Type": winner.type, "Cache-Control": "private, max-age=600", "X-Voice-Model": winner.model || "cache", "X-Voice-Ms": String(Date.now()-t0) });
    return res.send(winner.buf);
  } catch (e) {
    metrics.voice.ttsFail++;
    console.error("TTS Edge falhou:", e?.errors?.map(x => x.message).join(" | ") || e?.message);
  }
  return res.status(503).json({ error: "Voz natural indisponível agora." });
});
// Teste de voz do servidor: frase fixa, sem login, para conferir se a voz sai no deploy.
app.get("/api/tts/test", voiceLimiter, async (_req, res) => {
  try {
    const winner = await synthesizeTts("Oi, Igor. Minha voz está funcionando.", validVoice(_req.query?.voice));
    res.set({ "Content-Type": winner.type, "Cache-Control": "private, max-age=600", "X-Voice-Model": winner.model || "cache" });
    return res.send(winner.buf);
  } catch (e) {
    console.error("TTS teste falhou:", e?.errors?.map(x => x.message).join(" | ") || e?.message);
    return res.status(503).json({ error: "Voz natural indisponível agora." });
  }
});

// Pré-aquecimento: acorda Render e pré-gera saudações na voz escolhida ao abrir a chamada.
app.post("/api/voice/warm", voiceLimiter, async (req, res) => {
  const auth = await authenticateRequest(req).catch(() => null);
  if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
  const voice = validVoice(req.body?.voice);
  res.json({ warm: true, voice });
  fetch("https://openrouter.ai/api/v1/models", { method: "GET" }).catch(() => {});
  pregenerateGreetings(voice).catch(() => {});
  warmStt().catch(() => {}); // modelo ASR pronto antes da primeira fala
});

// Latência real medida no aparelho (só tempos/etapa, nenhum conteúdo da conversa).
app.post("/api/voice/event", voiceLimiter, async (req, res) => {
  const auth = await authenticateRequest(req).catch(() => null);
  if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
  const type = String(req.body?.type || ""); const ms = Number(req.body?.ms);
  if (type === "first_token") pushMs(metrics.voice.firstTokenMs, ms);
  else if (type === "first_audio") pushMs(metrics.voice.firstAudioMs, ms);
  else if (type === "stt_client") pushMs(metrics.voice.sttMs, ms);
  else if (type === "interruption") metrics.voice.interruptions++;
  else if (type === "error") metrics.voice.errors++;
  else return res.status(400).json({ error: "Evento inválido." });
  return res.json({ ok: true });
});

// Transcrição sem beep: a tela grava com MediaRecorder (sem o reconhecimento
// do Google, que apita) e manda o áudio; STT grátis do OpenRouter transcreve.
app.post("/api/transcribe", voiceLimiter, async (req, res) => {
  const auth = await authenticateRequest(req).catch(() => null);
  if (!auth) return res.status(401).json({ error: "Entre na sua conta." });
  const match = /^data:audio\/([a-z0-9.+-]+)(?:;[^;,]+)*;base64,([A-Za-z0-9+/=]+)$/i.exec(req.body?.audio || ""); // aceita ;codecs=opus antes do base64
  if (!match || match[2].length > 9000000) return res.status(400).json({ error: "Não consegui ouvir esse áudio. Fale de novo, pode ser frase longa." });
  if (match[2].length < 4000) return res.status(400).json({ error: "Áudio muito curto. Toque e fale uma frase inteira." });
  const format = match[1].includes("mp4") || match[1].includes("m4a") ? "m4a" : match[1].includes("ogg") ? "ogg" : match[1].includes("wav") ? "wav" : "webm";
  const cleanText = t => String(t || "").replace(/<\|speaker:\d+\|>/g, " ").replace(/\[(laughter|risos|silence|silêncio)\]/gi, " ").replace(/\s+/g, " ").trim();
  // Local primeiro (whisper.cpp, sem saldo); Fish/OpenRouter só reserva. prompt/
  // temperature fora do contrato podem fazer o provedor recusar a transcrição.
  const attempts = [
    async () => {
      const text = fixHeardText(cleanText(await transcribeLocal(Buffer.from(match[2], "base64"), format, 30000)));
      if (!text) throw new Error("stt local vazio");
      return { text, model: "whisper-tiny-q5-local" };
    },
    async () => {
      const r = await openRouterAudio("/audio/transcriptions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: process.env.STT_MODEL || "fish-audio/transcribe-2-pro:free",
          input_audio: { data: match[2], format }, language: "pt", response_format: "json" })
      }, 5000); /* reserva com prazo curto: somada ao local nao pendura a tela */
      const data = await r.json().catch(() => ({}));
      const text = fixHeardText(cleanText(data.text));
      if (!r.ok || !text) throw new Error("stt fish " + r.status + " " + JSON.stringify(data).slice(0,160));
      return { text, model: "fish-reserva" };
    },
    async () => {
      const r = await openRouterAudio("/chat/completions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
          messages: [{ role: "user", content: [
            { type: "text", text: "Transcreva o áudio. " + sttPrompt() + " Responda só com a transcrição, sem comentários." },
            { type: "input_audio", input_audio: { data: match[2], format } }] }],
          max_tokens: 160, temperature: 0, reasoning: { exclude: true } })
      }, 5000); /* reserva com prazo curto: somada ao local nao pendura a tela */
      const data = await r.json().catch(() => ({}));
      const text = fixHeardText(cleanText(data.choices?.[0]?.message?.content));
      if (!r.ok || !text) throw new Error("stt reserva " + r.status + " " + JSON.stringify(data).slice(0,160));
      return { text, model: "omni-reserva" };
    }
  ];
  const t0 = Date.now();
  try {
    // Local primeiro (rápido e sem saldo); nuvem só se o local falhar.
    let lastError;
    for (const fn of attempts) { try { const out = await fn(); const ms = Date.now() - t0;
      metrics.voice.sttOk++; pushMs(metrics.voice.sttMs, ms);
      return res.json({ text: out.text, model: out.model, ms }); } catch (e) { lastError = e; console.error("STT tentativa falhou:", e?.message); } }
    throw lastError;
  }
  catch (e) { metrics.voice.sttFail++; console.error("STT corrida falhou:", e?.errors?.map(x => x.message).join(" | ") || e?.message); }
  return res.status(503).json({ error: "Não consegui transcrever agora. Tente de novo." });
});

// Prova real STT: gera frase conhecida na voz Edge e transcreve no servidor.
// Sem login, frase fixa e rate limit; não aceita áudio do visitante.
app.get("/api/transcribe/test", voiceLimiter, async (_req, res) => {
  const expected = "Oi, Igor. Minha voz está funcionando.";
  const started = Date.now();
  try {
    const audio = await synthesizeTts(expected, "francisca");
    const text = fixHeardText(await transcribeLocal(audio.buf, "mp3"));
    if (!text) return res.status(503).json({ ok: false, expected, error: "Transcrição local vazia", ms: Date.now() - started });
    return res.json({ ok: true, expected, text, model: "whisper-tiny-q5-local", ms: Date.now() - started });
  } catch (e) {
    return res.status(503).json({ ok: false, expected, error: String(e?.message || e).slice(0, 180), ms: Date.now() - started });
  }
});

// Wixz AI: página simples de voz em /wixz. A chave fica só no servidor
// (OPENROUTER_API_KEY já configurada no Render; AI_API_KEY aceita como apelido).
const wixzLimiter = rateLimit({ windowMs: 60 * 1000, limit: 20, standardHeaders: "draft-7", legacyHeaders: false,
  message: { error: "Muitas mensagens em pouco tempo. Aguarde um minuto." } });
app.get("/wixz", (_req, res) => res.sendFile(path.join(publicDir, "wixz.html")));
app.post("/api/wixz/chat", wixzLimiter, async (req, res) => {
  const origin = req.get("origin") || req.get("referer") || "";
  if (origin) {
    try { const host = new URL(origin).host;
      if (host !== req.get("host") && host !== "ia-academy-ai-core.onrender.com")
        return res.status(403).json({ error: "Origem não permitida." });
    } catch { return res.status(403).json({ error: "Origem não permitida." }); }
  }
  const raw = Array.isArray(req.body?.messages) ? req.body.messages.slice(-4) : [];
  const messages = raw.filter(m => m && ["user", "assistant"].includes(m.role) && typeof m.content === "string")
    .map((m,i,a) => ({ role: m.role, content: m.content.slice(0, i===a.length-1?1200:300) }));
  if (!messages.length || messages.at(-1).role !== "user")
    return res.status(400).json({ error: "Envie uma mensagem." });
  const known = knowledgeReply(messages, true);
  if (known) return res.json({ reply: known });
  const key = process.env.AI_API_KEY || process.env.OPENROUTER_API_KEY;
  if (!key) return res.status(503).json({ error: "A Wixz ainda não foi configurada no servidor." });
  const systemMsg = { role: "system", content: "Você é a Wixz AI, assistente de voz em português brasileiro. Responda exatamente o assunto perguntado, em no máximo 3 frases curtas e naturais, sem listas, sem markdown e sem emojis. Entenda fala picada ou errada pela intenção e continue a conversa. Não invente: se não souber, admita em uma frase. Saúde de animal: oriente veterinário e sinais de urgência, sem diagnosticar nem receitar remédio de gente." };
  const attempt = async model => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST", signal: controller.signal,
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json",
          "HTTP-Referer": "https://ia-academy-ai-core.onrender.com/wixz", "X-Title": "Wixz AI" },
        body: JSON.stringify({ model, messages: [systemMsg, ...messages],
          max_tokens: 180, temperature: 0.3, reasoning: { exclude: true, effort: "minimal" }, provider: { sort: "latency" } })
      });
      const data = await r.json().catch(() => ({}));
      const reply = String(data.choices?.[0]?.message?.content || "").replace(/[#*_>`]/g, "").trim();
      if (!r.ok || !reply) throw new Error(model + " " + r.status + " " + JSON.stringify(data).slice(0, 120));
      return reply;
    } finally { clearTimeout(timer); }
  };
  try {
    // Corrida escalonada: 2o/3o so entram se o anterior demorar (nao queima limite 3x).
    const delayed = (model, ms) => new Promise((resolve, reject) =>
      setTimeout(() => attempt(model).then(resolve, reject), ms));
    const reply = await Promise.any([
      attempt("nvidia/nemotron-3.5-lightning:free"),
      delayed("google/gemma-4-26b-a4b-it:free", 250),
      delayed("openrouter/free", 600)
    ]);
    return res.json({ reply: reply.slice(0, 900) });
  } catch (e) {
    console.error("Wixz falhou:", e?.errors?.map(x => x.message).join(" | ") || e?.message);
    return res.json({ reply: "O modelo grátis externo atingiu o limite agora, mas pode continuar falando comigo aqui. Perguntas comuns eu respondo na hora; tenta essa de novo em alguns minutos." });
  }
});

app.use(express.static(publicDir, { maxAge: "1h", setHeaders(res, filePath) {
  if (filePath.endsWith("index.html")) res.setHeader("Cache-Control", "no-cache");
} }));
app.use("/api", (_req, res) => res.status(404).json({ error: "Rota não encontrada." }));
app.use((_req, res) => res.status(404).json({ error: "Página não encontrada." }));
app.use((error, _req, res, _next) => {
  if (error?.message === "Origin not allowed by CORS") {
    return res.status(403).json({ error: "Origem não permitida." });
  }
  if (error?.type === "entity.too.large") {
    return res.status(413).json({ error: "Arquivo muito grande. Envie imagens menores (máx. 2,5 MB cada)." });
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

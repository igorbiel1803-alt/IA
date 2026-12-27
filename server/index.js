import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rateLimit } from "express-rate-limit";
import { runCoreAgent, aiConfig, FREE_KEY_ENVS } from "./agent.js";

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

const chatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Limite temporário atingido. Aguarde alguns minutos e tente novamente." }
});

app.get("/api/health", (_req, res) => {
  const config = aiConfig();
  res.json({
    status: "online",
    service: "IA Academy AI Core",
    aiConfigured: config.configured,
    provider: config.provider,
    providerLabel: config.providerLabel,
    model: config.model
  });
});

app.post("/api/chat", chatLimiter, async (req, res) => {
  try {
    if (!aiConfig().configured) {
      return res.status(503).json({
        error: `A IA ainda não foi configurada no servidor. Cadastre uma chave GRÁTIS no Render (Environment): ${FREE_KEY_ENVS.join(" ou ")} (recomendado: GROQ_API_KEY, chave grátis em console.groq.com > API Keys).`
      });
    }
    const { messages, projectContext = "" } = req.body ?? {};
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 30) {
      return res.status(400).json({ error: "Envie entre 1 e 30 mensagens." });
    }
    const validMessages = messages.every(message =>
      message &&
      ["user", "assistant"].includes(message.role) &&
      typeof message.content === "string" &&
      message.content.trim().length > 0 &&
      message.content.length <= 12000
    );
    if (!validMessages) {
      return res.status(400).json({ error: "Formato de mensagem inválido." });
    }
    if (typeof projectContext !== "string" || projectContext.length > 6000) {
      return res.status(400).json({ error: "Contexto do projeto inválido." });
    }
    const result = await runCoreAgent({ messages, projectContext });
    res.json({ reply: result.text, model: result.model, provider: result.provider });
  } catch (error) {
    console.error("AI request failed:", error?.code || error?.status || error?.message || "unknown");
    if (error?.code === "AI_NOT_CONFIGURED") {
      return res.status(503).json({ error: "O núcleo de IA ainda não foi configurado no servidor." });
    }
    const providerLabel = aiConfig().providerLabel || "provedor de IA";
    if (error?.status === 401 || error?.status === 403) {
      return res.status(502).json({ error: `A chave do provedor (${providerLabel}) foi recusada. Verifique a variável de ambiente no Render.` });
    }
    if (error?.status === 429) {
      return res.status(502).json({ error: `Limite grátis do provedor (${providerLabel}) atingido por agora. Aguarde alguns minutos e tente de novo.` });
    }
    if (error?.status === 404) {
      return res.status(502).json({ error: `Modelo não encontrado no provedor (${providerLabel}). Verifique a variável de modelo (ex.: GROQ_MODEL) no Render.` });
    }
    res.status(500).json({ error: "Não foi possível processar a solicitação agora." });
  }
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

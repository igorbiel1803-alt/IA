import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rateLimit } from "express-rate-limit";
import { runCoreAgent, aiConfig } from "./agent.js";

const app = express();
const port = Number(process.env.PORT || 3001);
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const allowedOrigins = (process.env.ALLOWED_ORIGINS || "http://localhost:5173")
  .split(",").map(value => value.trim()).filter(Boolean);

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
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin not allowed by CORS"));
  }
}));
app.use(express.json({ limit: "1mb" }));

const chatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Limite temporário atingido. Aguarde alguns minutos e tente novamente." }
});

app.get("/api/health", (_req, res) => {
  res.json({
    status: "online",
    service: "IA Academy AI Core",
    aiConfigured: aiConfig().configured
  });
});

app.post("/api/chat", chatLimiter, async (req, res) => {
  try {
    if (!aiConfig().configured) {
      return res.status(503).json({
        error: "O núcleo de IA ainda não foi configurado no servidor. Falta a variável OPENAI_API_KEY no Render (Environment)."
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
    res.json({ reply: result.text, model: result.model });
  } catch (error) {
    console.error("AI request failed:", error?.code || error?.status || error?.message || "unknown");
    if (error?.code === "AI_NOT_CONFIGURED") {
      return res.status(503).json({ error: "O núcleo de IA ainda não foi configurado no servidor." });
    }
    if (error?.status === 401) {
      return res.status(502).json({ error: "A chave da OpenAI configurada no servidor foi recusada. Verifique a OPENAI_API_KEY no Render." });
    }
    if (error?.status === 429) {
      return res.status(502).json({ error: "A OpenAI recusou por limite/cota. Verifique o saldo e os limites da conta OpenAI." });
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
  console.log(`IA Academy AI Core listening on port ${port} (aiConfigured=${aiConfig().configured})`);
});

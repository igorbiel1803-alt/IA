import "dotenv/config";
import express from "express";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import { runCoreAgent } from "./agent.js";

const app = express();
const port = Number(process.env.PORT || 3001);
const allowedOrigins = (process.env.ALLOWED_ORIGINS || "http://localhost:5173")
  .split(",").map(value => value.trim()).filter(Boolean);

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
    aiConfigured: Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_MODEL)
  });
});

app.post("/api/chat", chatLimiter, async (req, res) => {
  try {
    if (!process.env.OPENAI_API_KEY || !process.env.OPENAI_MODEL) {
      return res.status(503).json({
        error: "O núcleo de IA ainda não foi configurado no servidor."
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
    console.error("AI request failed:", error?.message || error);
    res.status(500).json({ error: "Não foi possível processar a solicitação agora." });
  }
});

app.listen(port, () => {
  console.log(`IA Academy AI Core listening on port ${port}`);
});
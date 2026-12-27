import crypto from "node:crypto";

// Mercado Pago: cartão = assinatura recorrente (preapproval);
// Pix = 1 mês pré-pago via Checkout Pro (renovação manual, sem prometer Pix Automático).
export function paymentConfig(env = process.env) {
  const accessToken = (env.MERCADO_PAGO_ACCESS_TOKEN || "").trim();
  const webhookSecret = (env.MERCADO_PAGO_WEBHOOK_SECRET || env.PAYMENT_WEBHOOK_SECRET || "").trim();
  const provider = (env.PAYMENT_PROVIDER || "mercado_pago").trim().toLowerCase();
  const enabled = env.PAYMENTS_ENABLED === "true" && provider === "mercado_pago" &&
    Boolean(accessToken && webhookSecret && env.SUPABASE_SERVICE_ROLE_KEY);
  return {
    enabled, provider, accessToken, webhookSecret,
    apiBase: (env.MERCADO_PAGO_API_BASE || "https://api.mercadopago.com").replace(/\/$/, ""),
    appBase: (env.APP_BASE_URL || "https://ia-academy-ai-core.onrender.com").replace(/\/$/, "")
  };
}

export async function mpRequest(config, path, options = {}) {
  const response = await fetch(`${config.apiBase}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error("Mercado Pago recusou a solicitação.");
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function createMercadoPagoCheckout(config, { plan, user, method }) {
  const externalReference = `${user.id}:${plan.id}`;
  const amount = plan.price_brl_cents / 100;
  if (method === "card") {
    const sub = await mpRequest(config, "/preapproval", {
      method: "POST",
      body: JSON.stringify({
        reason: `IA Academy ${plan.display_name} mensal`,
        external_reference: externalReference,
        payer_email: user.email,
        back_url: `${config.appBase}/?pagamento=retorno`,
        notification_url: `${config.appBase}/api/payments/webhook`,
        auto_recurring: {
          frequency: 1, frequency_type: "months",
          transaction_amount: amount, currency_id: "BRL"
        },
        status: "pending"
      })
    });
    return { checkoutUrl: sub.init_point, providerSubscriptionId: sub.id, recurring: true };
  }
  // Pix: preferência Checkout Pro só com Pix, vale 1 mês após aprovação.
  const pref = await mpRequest(config, "/checkout/preferences", {
    method: "POST",
    headers: { "X-Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({
      items: [{ id: plan.id, title: `IA Academy ${plan.display_name} — 1 mês`,
        quantity: 1, unit_price: amount, currency_id: "BRL" }],
      payer: { email: user.email },
      external_reference: externalReference,
      metadata: { user_id: user.id, plan_id: plan.id },
      notification_url: `${config.appBase}/api/payments/webhook`,
      back_urls: {
        success: `${config.appBase}/?pagamento=retorno`,
        failure: `${config.appBase}/?pagamento=falha`,
        pending: `${config.appBase}/?pagamento=pendente`
      },
      auto_return: "approved",
      payment_methods: {
        excluded_payment_types: [
          { id: "credit_card" }, { id: "debit_card" }, { id: "ticket" }, { id: "atm" }
        ],
        installments: 1
      }
    })
  });
  return { checkoutUrl: pref.init_point, providerSubscriptionId: null, recurring: false };
}

export function verifyMercadoPagoSignature({ secret, xSignature, xRequestId, dataId }) {
  const parts = Object.fromEntries(String(xSignature || "").split(",")
    .map(p => p.trim().split("=")).filter(p => p.length === 2));
  if (!secret || !parts.ts || !parts.v1 || !xRequestId || !dataId) return false;
  const manifest = `id:${String(dataId).toLowerCase()};request-id:${xRequestId};ts:${parts.ts};`;
  const expected = crypto.createHmac("sha256", secret).update(manifest).digest("hex");
  return parts.v1.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(parts.v1), Buffer.from(expected));
}

function parseExternalReference(value) {
  const match = /^([0-9a-f-]{36}):(plus|pro|ultra)$/i.exec(String(value || ""));
  return match ? { userId: match[1], planId: match[2].toLowerCase() } : null;
}

// Consulta o recurso no Mercado Pago (nunca confia no corpo do webhook).
export async function fetchMercadoPagoEvent(config, type, dataId, planCatalog) {
  let resource, kind;
  if (type === "payment") {
    resource = await mpRequest(config, `/v1/payments/${encodeURIComponent(dataId)}`);
    kind = "payment";
  } else if (type === "subscription_preapproval") {
    resource = await mpRequest(config, `/preapproval/${encodeURIComponent(dataId)}`);
    kind = "subscription";
  } else if (type === "subscription_authorized_payment") {
    resource = await mpRequest(config, `/authorized_payments/${encodeURIComponent(dataId)}`);
    kind = "authorized_payment";
    if (resource.preapproval_id) {
      const sub = await mpRequest(config, `/preapproval/${encodeURIComponent(resource.preapproval_id)}`);
      resource.external_reference = resource.external_reference || sub.external_reference;
    }
  } else return null;

  const ref = parseExternalReference(resource.external_reference) ||
    parseExternalReference(`${resource.metadata?.user_id || ""}:${resource.metadata?.plan_id || ""}`);
  const status = String(resource.status || "").toLowerCase();
  const plan = ref ? planCatalog.find(p => p.id === ref.planId) : null;
  const amount = Number(resource.transaction_amount ??
    resource.auto_recurring?.transaction_amount ?? resource.amount ?? NaN);
  const amountOk = plan && Math.abs(amount - plan.price_brl_cents / 100) < 0.01;
  const paid = ["approved", "authorized"].includes(status);
  const canceled = ["cancelled", "canceled", "refunded", "charged_back"].includes(status);
  return {
    id: `${type}:${dataId}:${status}:${resource.date_last_updated || resource.last_modified || ""}`,
    type, kind, status, userId: ref?.userId || null, planId: ref?.planId || null,
    providerSubscriptionId: kind === "subscription" ? String(resource.id)
      : (resource.preapproval_id || null),
    currentPeriodEnd: resource.next_payment_date ||
      (paid && kind === "payment"
        ? new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString() : null),
    action: paid && amountOk ? "activate" : canceled ? "cancel" : null,
    amountOk: Boolean(amountOk)
  };
}

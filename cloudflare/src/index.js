const WEBHOOK_URL = "https://webhook.simulead.com.br/webhook/ac96288c-34ee-4b73-af20-ef94529a41d2";
const META_GRAPH_VERSION = "v25.0";
const ALLOWED_ORIGINS = new Set([
  "https://rbcanaaquiz.simulead.com.br",
  "https://marcosviniiciusfs-png.github.io"
]);

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin)
      ? origin
      : "https://rbcanaaquiz.simulead.com.br",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function jsonResponse(request, body, status = 200) {
  return Response.json(body, {
    status,
    headers: corsHeaders(request)
  });
}

function validatePayload(payload) {
  const whatsappDigits = String(payload?.whatsapp_digits || payload?.whatsapp || "").replace(/\D/g, "");

  if (!payload?.lead_name || payload.lead_name.trim().length < 2) {
    return { error: "Nome inválido" };
  }

  if (whatsappDigits.length < 10 || whatsappDigits.length > 13) {
    return { error: "WhatsApp inválido" };
  }

  if (!payload?.meta_event_id) {
    return { error: "Identificador do lead ausente" };
  }

  return { whatsappDigits };
}

async function sha256(value) {
  const normalized = String(value || "").trim().toLowerCase();
  const data = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function normalizeBrazilPhone(value) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith("55")) {
    digits = `55${digits}`;
  }
  return digits;
}

function normalizeMetaName(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
}

async function sendMetaConversion(request, env, payload, whatsappDigits) {
  if (!env.META_PIXEL_ID || !env.META_ACCESS_TOKEN) {
    return { sent: false, status: null, response: null, error: "Meta CAPI não configurada" };
  }

  const firstName = normalizeMetaName(payload.lead_name.trim().split(/\s+/)[0] || payload.lead_name);
  const metaPhone = normalizeBrazilPhone(whatsappDigits);
  const hashedPhone = await sha256(metaPhone);
  const event = {
    event_name: "Lead",
    event_time: Math.floor(Date.now() / 1000),
    event_id: payload.meta_event_id,
    action_source: "website",
    event_source_url: payload.source_url || "https://rbcanaaquiz.simulead.com.br",
    user_data: {
      ph: [hashedPhone],
      fn: [await sha256(firstName)],
      country: [await sha256("br")],
      external_id: [hashedPhone],
      client_ip_address: request.headers.get("CF-Connecting-IP") || undefined,
      client_user_agent: payload.user_agent || request.headers.get("User-Agent") || undefined,
      fbp: payload.fbp || undefined,
      fbc: payload.fbc || undefined
    },
    custom_data: {
      content_name: "Quiz Ribeiro Canaã",
      content_category: "credito",
      interest: payload.interest || undefined,
      has_down_payment: payload.has_down_payment || undefined,
      down_payment_value: payload.down_payment_value ?? undefined,
      requested_credit_value: payload.raw_answers?.valorCredito ?? undefined,
      requested_credit_range: payload.raw_answers?.valorCreditoLabel || undefined
    }
  };

  try {
    const response = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${env.META_PIXEL_ID}/events`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: [event], access_token: env.META_ACCESS_TOKEN })
      }
    );
    const responseText = await response.text();
    return {
      sent: response.ok,
      status: response.status,
      response: responseText.slice(0, 2000),
      error: response.ok ? null : responseText.slice(0, 500)
    };
  } catch (error) {
    return {
      sent: false,
      status: null,
      response: null,
      error: String(error?.message || error)
    };
  }
}

function buildWebhookUrl(payload, whatsappDigits) {
  const answers = payload.raw_answers || {};
  const structuredPayload = {
    evento: "lead_qualificado",
    origem: "Quiz Ribeiro",
    versao_payload: "2.0",
    enviado_em: new Date().toISOString(),
    lead: {
      nome: payload.lead_name,
      whatsapp: payload.whatsapp,
      whatsapp_apenas_numeros: whatsappDigits
    },
    quiz: {
      qualificado: true,
      status: "qualified",
      interesse: payload.interest || null,
      possui_entrada: payload.has_down_payment || null,
      valor_entrada: payload.down_payment_value ?? null,
      faixa_entrada: answers.valorEntradaFaixa || null,
      valor_credito_desejado: answers.valorCredito ?? null,
      faixa_credito_desejada: answers.valorCreditoLabel || null,
      respostas_completas: answers
    },
    rastreamento: {
      utm_source: payload.utm_source || null,
      utm_medium: payload.utm_medium || null,
      utm_campaign: payload.utm_campaign || null,
      utm_content: payload.utm_content || null,
      utm_term: payload.utm_term || null,
      fbclid: payload.fbclid || null,
      fbp: payload.fbp || null,
      fbc: payload.fbc || null
    },
    pagina: {
      url: payload.source_url || null,
      dominio: payload.landing_domain || null,
      user_agent: payload.user_agent || null
    },
    meta: {
      event_id: payload.meta_event_id
    }
  };

  const url = new URL(WEBHOOK_URL);
  const params = url.searchParams;
  params.set("assinatura", "Quiz Ribeiro");
  params.set("event", "qualified_lead");
  params.set("lead_name", payload.lead_name);
  params.set("whatsapp", payload.whatsapp);
  params.set("whatsapp_digits", whatsappDigits);
  params.set("interest", payload.interest || "");
  params.set("has_down_payment", payload.has_down_payment || "");
  params.set("down_payment_value", String(payload.down_payment_value ?? ""));
  params.set("down_payment_range", String(answers.valorEntradaFaixa || ""));
  params.set("requested_credit_value", String(answers.valorCredito ?? ""));
  params.set("requested_credit_range", String(answers.valorCreditoLabel || ""));
  params.set("source_url", payload.source_url || "");
  params.set("landing_domain", payload.landing_domain || "");
  params.set("meta_event_id", payload.meta_event_id);
  params.set("utm_source", payload.utm_source || "");
  params.set("utm_medium", payload.utm_medium || "");
  params.set("utm_campaign", payload.utm_campaign || "");
  params.set("utm_content", payload.utm_content || "");
  params.set("utm_term", payload.utm_term || "");
  params.set("fbclid", payload.fbclid || "");
  params.set("fbp", payload.fbp || "");
  params.set("fbc", payload.fbc || "");
  params.set("created_at", structuredPayload.enviado_em);
  params.set("raw_answers", JSON.stringify(answers));
  params.set("payload_json", JSON.stringify(structuredPayload));

  return {
    url: `${url.origin}${url.pathname}`,
    requestBody: params.toString(),
    structuredPayload
  };
}

async function saveLead(db, payload, whatsappDigits, structuredPayload) {
  const answers = payload.raw_answers || {};

  await db.prepare(`
    INSERT INTO leads (
      meta_event_id, lead_name, whatsapp, whatsapp_digits, interest,
      has_down_payment, down_payment_value, requested_credit_value,
      requested_credit_range, source_url, landing_domain, user_agent,
      utm_source, utm_medium, utm_campaign, utm_content, utm_term,
      fbclid, fbp, fbc, raw_answers, payload_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(meta_event_id) DO UPDATE SET
      lead_name = excluded.lead_name,
      whatsapp = excluded.whatsapp,
      whatsapp_digits = excluded.whatsapp_digits,
      interest = excluded.interest,
      has_down_payment = excluded.has_down_payment,
      down_payment_value = excluded.down_payment_value,
      requested_credit_value = excluded.requested_credit_value,
      requested_credit_range = excluded.requested_credit_range,
      raw_answers = excluded.raw_answers,
      payload_json = excluded.payload_json
  `).bind(
    payload.meta_event_id,
    payload.lead_name.trim(),
    payload.whatsapp,
    whatsappDigits,
    payload.interest || null,
    payload.has_down_payment || null,
    payload.down_payment_value ?? null,
    answers.valorCredito ?? null,
    answers.valorCreditoLabel || null,
    payload.source_url || null,
    payload.landing_domain || null,
    payload.user_agent || null,
    payload.utm_source || null,
    payload.utm_medium || null,
    payload.utm_campaign || null,
    payload.utm_content || null,
    payload.utm_term || null,
    payload.fbclid || null,
    payload.fbp || null,
    payload.fbc || null,
    JSON.stringify(answers),
    JSON.stringify(structuredPayload)
  ).run();
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    const url = new URL(request.url);
    if (url.pathname !== "/leads" || request.method !== "POST") {
      return jsonResponse(request, { error: "Not found" }, 404);
    }

    try {
      const payload = await request.json();
      const validation = validatePayload(payload);
      if (validation.error) return jsonResponse(request, { error: validation.error }, 400);

      const { url: webhookUrl, requestBody, structuredPayload } = buildWebhookUrl(payload, validation.whatsappDigits);
      await saveLead(env.DB, payload, validation.whatsappDigits, structuredPayload);

      let webhookSent = false;
      let webhookStatus = null;
      let webhookError = null;

      try {
        const webhookResponse = await fetch(webhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
          body: requestBody
        });
        webhookSent = webhookResponse.ok;
        webhookStatus = webhookResponse.status;
        if (!webhookResponse.ok) webhookError = (await webhookResponse.text()).slice(0, 500);
      } catch (error) {
        webhookError = String(error?.message || error);
      }

      await env.DB.prepare(`
        UPDATE leads
        SET webhook_sent = ?, webhook_status = ?, webhook_error = ?
        WHERE meta_event_id = ?
      `).bind(webhookSent ? 1 : 0, webhookStatus, webhookError, payload.meta_event_id).run();

      const metaResult = await sendMetaConversion(request, env, payload, validation.whatsappDigits);
      await env.DB.prepare(`
        UPDATE leads SET
          meta_conversion_sent = ?,
          meta_conversion_status = ?,
          meta_conversion_response = ?,
          meta_conversion_error = ?
        WHERE meta_event_id = ?
      `).bind(
        metaResult.sent ? 1 : 0,
        metaResult.status,
        metaResult.response,
        metaResult.error,
        payload.meta_event_id
      ).run();

      return jsonResponse(request, {
        ok: true,
        stored: true,
        webhook_sent: webhookSent,
        webhook_status: webhookStatus,
        meta_conversion_sent: metaResult.sent,
        meta_conversion_status: metaResult.status,
        meta_event_id: payload.meta_event_id
      });
    } catch (error) {
      return jsonResponse(request, { error: String(error?.message || error) }, 500);
    }
  }
};

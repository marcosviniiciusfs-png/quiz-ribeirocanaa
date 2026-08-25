import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type LeadPayload = {
  lead_name: string;
  whatsapp: string;
  whatsapp_digits?: string;
  interest?: string;
  has_down_payment?: string;
  down_payment_value?: number;
  monthly_payment_value?: number;
  purchase_timeline?: string;
  source_url?: string;
  landing_domain?: string;
  user_agent?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
  fbclid?: string;
  fbp?: string;
  fbc?: string;
  meta_event_id?: string;
  raw_answers?: Record<string, unknown>;
};

async function sha256(value: string) {
  const data = new TextEncoder().encode(value.trim().toLowerCase());
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const DEFAULT_LEADS_WEBHOOK_URL = "https://webhook.simulead.com.br/webhook/5bf0f499-6f58-47f2-a92a-9586715e078c";

function appendIfPresent(params: URLSearchParams, key: string, value: unknown) {
  if (value === undefined || value === null || value === "") return;
  params.set(key, String(value));
}

async function sendLeadWebhook(payload: LeadPayload, whatsappDigits: string, metaEventId: string) {
  const webhookUrl = DEFAULT_LEADS_WEBHOOK_URL;

  const answers = payload.raw_answers || {};
  const webhookPayload = {
    evento: "lead_qualificado",
    origem: "Quiz Ribeiro",
    versao_payload: "1.0",
    enviado_em: new Date().toISOString(),
    lead: {
      nome: payload.lead_name,
      whatsapp: payload.whatsapp,
      whatsapp_apenas_numeros: whatsappDigits,
    },
    quiz: {
      qualificado: true,
      status: "qualified",
      interesse: payload.interest ?? null,
      possui_entrada: payload.has_down_payment ?? null,
      valor_entrada: payload.down_payment_value ?? null,
      faixa_entrada: answers.valorEntradaFaixa ?? null,
      valor_credito_desejado: answers.valorCredito ?? null,
      faixa_credito_desejada: answers.valorCreditoLabel ?? null,
      valor_parcela_mensal: payload.monthly_payment_value ?? null,
      prazo_de_compra: payload.purchase_timeline ?? null,
      respostas_completas: answers,
    },
    rastreamento: {
      utm_source: payload.utm_source ?? null,
      utm_medium: payload.utm_medium ?? null,
      utm_campaign: payload.utm_campaign ?? null,
      utm_content: payload.utm_content ?? null,
      utm_term: payload.utm_term ?? null,
      fbclid: payload.fbclid ?? null,
      fbp: payload.fbp ?? null,
      fbc: payload.fbc ?? null,
    },
    pagina: {
      url: payload.source_url ?? null,
      dominio: payload.landing_domain ?? null,
      user_agent: payload.user_agent ?? null,
    },
    meta: {
      event_id: metaEventId,
    },
  };

  const url = new URL(webhookUrl);
  const params = url.searchParams;

  appendIfPresent(params, "evento", webhookPayload.evento);
  appendIfPresent(params, "origem", webhookPayload.origem);
  appendIfPresent(params, "versao_payload", webhookPayload.versao_payload);
  appendIfPresent(params, "enviado_em", webhookPayload.enviado_em);
  appendIfPresent(params, "lead_nome", webhookPayload.lead.nome);
  appendIfPresent(params, "lead_whatsapp", webhookPayload.lead.whatsapp);
  appendIfPresent(params, "lead_whatsapp_apenas_numeros", webhookPayload.lead.whatsapp_apenas_numeros);
  appendIfPresent(params, "quiz_interesse", webhookPayload.quiz.interesse);
  appendIfPresent(params, "quiz_possui_entrada", webhookPayload.quiz.possui_entrada);
  appendIfPresent(params, "quiz_valor_entrada", webhookPayload.quiz.valor_entrada);
  appendIfPresent(params, "quiz_faixa_entrada", webhookPayload.quiz.faixa_entrada);
  appendIfPresent(params, "quiz_valor_credito_desejado", webhookPayload.quiz.valor_credito_desejado);
  appendIfPresent(params, "quiz_faixa_credito_desejada", webhookPayload.quiz.faixa_credito_desejada);
  appendIfPresent(params, "quiz_valor_parcela_mensal", webhookPayload.quiz.valor_parcela_mensal);
  appendIfPresent(params, "quiz_prazo_de_compra", webhookPayload.quiz.prazo_de_compra);
  appendIfPresent(params, "utm_source", webhookPayload.rastreamento.utm_source);
  appendIfPresent(params, "utm_medium", webhookPayload.rastreamento.utm_medium);
  appendIfPresent(params, "utm_campaign", webhookPayload.rastreamento.utm_campaign);
  appendIfPresent(params, "utm_content", webhookPayload.rastreamento.utm_content);
  appendIfPresent(params, "utm_term", webhookPayload.rastreamento.utm_term);
  appendIfPresent(params, "fbclid", webhookPayload.rastreamento.fbclid);
  appendIfPresent(params, "fbp", webhookPayload.rastreamento.fbp);
  appendIfPresent(params, "fbc", webhookPayload.rastreamento.fbc);
  appendIfPresent(params, "pagina_url", webhookPayload.pagina.url);
  appendIfPresent(params, "pagina_dominio", webhookPayload.pagina.dominio);
  appendIfPresent(params, "pagina_user_agent", webhookPayload.pagina.user_agent);
  appendIfPresent(params, "meta_event_id", webhookPayload.meta.event_id);
  appendIfPresent(params, "quiz_respostas_completas", JSON.stringify(webhookPayload.quiz.respostas_completas));
  appendIfPresent(params, "payload_json", JSON.stringify(webhookPayload));

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: { "User-Agent": "quiz-ribeiro/1.0" },
  });

  const responseBody = await response.text();

  if (!response.ok) {
    throw new Error(`Webhook respondeu ${response.status}: ${responseBody.slice(0, 500)}`);
  }

  return {
    configured: true,
    sent: true,
    status: response.status,
  };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const payload = await req.json() as LeadPayload;
    const whatsappDigits = String(payload.whatsapp_digits || payload.whatsapp || "").replace(/\D/g, "");

    if (!payload.lead_name || payload.lead_name.trim().length < 2 || whatsappDigits.length < 10) {
      return new Response(JSON.stringify({ error: "Invalid lead payload" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    const metaEventId = payload.meta_event_id || crypto.randomUUID();
    const leadRow = {
      ...payload,
      qualified: true,
      status: "qualified",
      whatsapp_digits: whatsappDigits,
      meta_event_id: metaEventId,
      raw_answers: payload.raw_answers || {},
    };

    const { data: inserted, error: insertError } = await supabase
      .from("quiz_leads")
      .upsert(leadRow, { onConflict: "meta_event_id" })
      .select("id, meta_event_id")
      .single();

    if (insertError) throw insertError;

    let webhookResult = { configured: false, sent: false } as {
      configured: boolean;
      sent: boolean;
      status?: number;
      error?: string;
    };

    try {
      webhookResult = await sendLeadWebhook(payload, whatsappDigits, metaEventId);
    } catch (webhookError) {
      webhookResult = {
        configured: true,
        sent: false,
        error: String(webhookError?.message || webhookError),
      };
    }

    const pixelId = Deno.env.get("META_PIXEL_ID");
    const accessToken = Deno.env.get("META_ACCESS_TOKEN");

    if (pixelId && accessToken) {
      const event = {
        event_name: "Lead",
        event_time: Math.floor(Date.now() / 1000),
        event_id: metaEventId,
        action_source: "website",
        event_source_url: payload.source_url,
        user_data: {
          ph: [await sha256(whatsappDigits)],
          fn: payload.lead_name ? [await sha256(payload.lead_name.split(" ")[0] || payload.lead_name)] : undefined,
          client_user_agent: payload.user_agent || req.headers.get("user-agent") || undefined,
          client_ip_address: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
          fbp: payload.fbp || undefined,
          fbc: payload.fbc || undefined,
        },
        custom_data: {
          content_name: "Quiz Hurtz Company",
          interest: payload.interest,
          has_down_payment: payload.has_down_payment,
          down_payment_value: payload.down_payment_value,
          down_payment_range: payload.raw_answers?.valorEntradaFaixa,
          monthly_payment_value: payload.monthly_payment_value,
          purchase_timeline: payload.purchase_timeline,
          requested_credit_value: payload.raw_answers?.valorCredito,
          requested_credit_range: payload.raw_answers?.valorCreditoLabel,
        },
      };

      const response = await fetch(`https://graph.facebook.com/v20.0/${pixelId}/events?access_token=${accessToken}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: [event] }),
      });
      const metaResult = await response.json();

      await supabase
        .from("quiz_leads")
        .update({
          meta_conversion_sent: response.ok,
          meta_conversion_response: metaResult,
          meta_conversion_error: response.ok ? null : JSON.stringify(metaResult),
        })
        .eq("id", inserted.id);
    }

    return new Response(JSON.stringify({
      ok: true,
      id: inserted.id,
      meta_event_id: inserted.meta_event_id,
      webhook_sent: webhookResult.sent,
      webhook_status: webhookResult.status,
    }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: String(error?.message || error) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

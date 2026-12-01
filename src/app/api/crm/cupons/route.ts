import { NextRequest, NextResponse } from "next/server";

import { exigirDono } from "@/lib/orgs";
import { cabecalhosPlanoDeControle } from "@/lib/plano-controle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * CUPONS DO CRM — SÓ O DONO (30/11/2026).
 *
 * GET  — lista os cupons do serviço de cobrança.
 * POST — cria cupom {codigo, plan_id, desconto_tipo, desconto, expira_em}.
 *
 * O cupom NÃO existe no Asaas: o serviço de cobrança cria um LINK DE PAGAMENTO
 * com o valor já descontado (externalReference "<plano>|<codigo>"), então o
 * plano continua sendo aplicado pelo webhook sem nenhuma mudança de doutrina.
 *
 * A credencial do plano de controle NÃO sai do servidor: o navegador só fala
 * com esta rota.
 */

function baseBilling(): string {
  // Só HTTPS: o billing é público (borda). Endereço interno não resolve fora da
  // rede do control plane e transformaria a tela em "inacessível" (EAI_AGAIN).
  return (
    [
      process.env.MIRAI_BILLING_URL,
      process.env.MIRAI_OIDC_ISSUER,
      "https://id.miraitohope.com",
    ].find((u) => Boolean(u) && /^https:\/\//i.test(String(u))) as string
  ).replace(/\/+$/, "");
}

function cabecalhos(): Record<string, string> {
  // Valor com caractere de controle (env copiado com \r) faz o fetch estourar
  // TypeError "invalid header value" — limpar antes evita erro sem explicação.
  const limpos: Record<string, string> = {};
  for (const [chave, valor] of Object.entries(cabecalhosPlanoDeControle())) {
    limpos[chave] = String(valor).replace(/[^\x20-\x7E]/g, "").trim();
  }
  return limpos;
}

/**
 * Chama o serviço de cobrança com UMA repetição.
 *
 * Por que (01/12/2026): o dono abriu a tela de cupons e leu só
 * "cobrança inacessível (TypeError)" — sem causa e sem endereço, impossível de
 * diagnosticar. O container de cobrança tinha sido reconstruído na noite
 * anterior, e uma queda de um segundo virou erro na cara dele.
 * Agora: erro curto de rede repete uma vez, e o que sobra vem com a causa e o
 * endereço. Erro que não diz onde doeu não é erro, é enigma.
 */
async function chamarBilling(
  caminho: string,
  init: { method?: string; body?: unknown } = {},
): Promise<{ ok: true; status: number; corpo: unknown } | { ok: false; mensagem: string }> {
  const base = baseBilling();
  const url = `${base}${caminho}`;
  let ultimo = "";
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    try {
      const r = await fetch(url, {
        method: init.method || "GET",
        headers: cabecalhos(),
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      });
      const texto = await r.text();
      let corpo: unknown = {};
      if (texto.trim()) {
        try {
          corpo = JSON.parse(texto);
        } catch {
          corpo = { detail: texto.slice(0, 200) };
        }
      }
      return { ok: true, status: r.status, corpo };
    } catch (e) {
      const erro = e as Error & { cause?: { code?: string; message?: string } };
      ultimo = `${erro.name}: ${erro.cause?.code || erro.cause?.message || erro.message}`;
      if (tentativa === 1) await new Promise((r) => setTimeout(r, 400));
    }
  }
  return { ok: false, mensagem: `cobrança inacessível em ${base} (${ultimo})` };
}

export async function GET(req: NextRequest) {
  const acesso = await exigirDono(req);
  if (!acesso.ok) return acesso.resposta;

  const r = await chamarBilling("/v1/billing/cupons");
  if (!r.ok) return NextResponse.json({ error: r.mensagem }, { status: 502 });
  if (r.status !== 200) {
    const d = r.corpo as { detail?: string };
    return NextResponse.json(
      { error: d?.detail || `cobrança respondeu ${r.status}` },
      { status: 502 },
    );
  }
  return NextResponse.json(r.corpo);
}

export async function POST(req: NextRequest) {
  const acesso = await exigirDono(req);
  if (!acesso.ok) return acesso.resposta;

  const corpo = (await req.json().catch(() => ({}))) as {
    codigo?: string;
    plan_id?: string;
    plan_ids?: string[];
    desconto_tipo?: string;
    desconto?: number;
    expira_em?: string;
    tipo?: string;
    libera_dias?: number | null;
    usos_max?: number | null;
  };

  // MULTI-PLANO (01/12/2026): a tela manda `plan_ids`. O `plan_id` sozinho
  // continua aceito para não quebrar chamada antiga.
  const planos = Array.isArray(corpo.plan_ids)
    ? corpo.plan_ids.map((p) => String(p || "").trim()).filter(Boolean)
    : corpo.plan_id
      ? [String(corpo.plan_id).trim()]
      : [];
  if (!planos.length) {
    return NextResponse.json({ error: "escolha pelo menos um plano" }, { status: 422 });
  }

  const r = await chamarBilling("/v1/billing/cupom", {
    method: "POST",
    body: {
      codigo: corpo.codigo,
      plan_ids: planos,
      desconto_tipo: corpo.desconto_tipo,
      desconto: corpo.desconto,
      expira_em: corpo.expira_em || null,
      tipo: corpo.tipo === "resgate" ? "resgate" : "link",
      libera_dias: corpo.libera_dias ?? null,
      usos_max: corpo.usos_max ?? null,
      criado_por: acesso.conta?.email || null,
    },
  });
  if (!r.ok) return NextResponse.json({ error: r.mensagem }, { status: 502 });

  const resposta = r.corpo as { detail?: string };
  if (r.status !== 200 && r.status !== 201) {
    return NextResponse.json(
      { error: resposta?.detail || `cobrança respondeu ${r.status}` },
      { status: r.status === 409 || r.status === 422 ? r.status : 502 },
    );
  }
  return NextResponse.json(resposta);
}
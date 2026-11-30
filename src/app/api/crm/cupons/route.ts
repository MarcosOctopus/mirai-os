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

export async function GET(req: NextRequest) {
  const acesso = await exigirDono(req);
  if (!acesso.ok) return acesso.resposta;

  try {
    const r = await fetch(`${baseBilling()}/v1/billing/cupons`, {
      headers: cabecalhos(),
      cache: "no-store",
    });
    const corpo = await r.json().catch(() => ({}));
    if (!r.ok) {
      return NextResponse.json(
        { error: corpo?.detail || `cobrança respondeu ${r.status}` },
        { status: 502 },
      );
    }
    return NextResponse.json(corpo);
  } catch (e) {
    return NextResponse.json(
      { error: `cobrança inacessível (${(e as Error).name})` },
      { status: 502 },
    );
  }
}

export async function POST(req: NextRequest) {
  const acesso = await exigirDono(req);
  if (!acesso.ok) return acesso.resposta;

  const corpo = (await req.json().catch(() => ({}))) as {
    codigo?: string;
    plan_id?: string;
    desconto_tipo?: string;
    desconto?: number;
    expira_em?: string;
  };

  try {
    const r = await fetch(`${baseBilling()}/v1/billing/cupom`, {
      method: "POST",
      headers: cabecalhos(),
      cache: "no-store",
      body: JSON.stringify({
        codigo: corpo.codigo,
        plan_id: corpo.plan_id,
        desconto_tipo: corpo.desconto_tipo,
        desconto: corpo.desconto,
        expira_em: corpo.expira_em || null,
        criado_por: acesso.conta?.email || null,
      }),
    });
    const resposta = await r.json().catch(() => ({}));
    if (!r.ok) {
      return NextResponse.json(
        { error: resposta?.detail || `cobrança respondeu ${r.status}` },
        { status: r.status === 409 || r.status === 422 ? r.status : 502 },
      );
    }
    return NextResponse.json(resposta);
  } catch (e) {
    return NextResponse.json(
      { error: `cobrança inacessível (${(e as Error).name})` },
      { status: 502 },
    );
  }
}
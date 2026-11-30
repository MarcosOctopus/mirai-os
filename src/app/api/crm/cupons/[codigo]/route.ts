import { NextRequest, NextResponse } from "next/server";

import { exigirDono } from "@/lib/orgs";
import { cabecalhosPlanoDeControle } from "@/lib/plano-controle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/crm/cupons/{codigo} — desliga o cupom (30/11/2026).
 *
 * Desativa o link NO GATEWAY além da linha aqui: só apagar do nosso banco deixaria
 * o link público vendendo com desconto para sempre. A desativação no gateway manda
 * o objeto inteiro (PUT parcial responde 200 e NÃO grava).
 */

function baseBilling(): string {
  return (
    [
      process.env.MIRAI_BILLING_URL,
      process.env.MIRAI_OIDC_ISSUER,
      "https://id.miraitohope.com",
    ].find((u) => Boolean(u) && /^https:\/\//i.test(String(u))) as string
  ).replace(/\/+$/, "");
}

function cabecalhos(): Record<string, string> {
  const limpos: Record<string, string> = {};
  for (const [chave, valor] of Object.entries(cabecalhosPlanoDeControle())) {
    limpos[chave] = String(valor).replace(/[^\x20-\x7E]/g, "").trim();
  }
  return limpos;
}

export async function POST(
  req: NextRequest,
  contexto: { params: Promise<{ codigo: string }> },
) {
  const acesso = await exigirDono(req);
  if (!acesso.ok) return acesso.resposta;

  const { codigo } = await contexto.params;
  if (!codigo) {
    return NextResponse.json({ error: "cupom não informado" }, { status: 422 });
  }

  try {
    const r = await fetch(
      `${baseBilling()}/v1/billing/cupom/${encodeURIComponent(codigo)}/desativar`,
      { method: "POST", headers: cabecalhos(), cache: "no-store" },
    );
    const corpo = await r.json().catch(() => ({}));
    if (!r.ok) {
      return NextResponse.json(
        { error: corpo?.detail || `cobrança respondeu ${r.status}` },
        { status: r.status === 404 ? 404 : 502 },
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
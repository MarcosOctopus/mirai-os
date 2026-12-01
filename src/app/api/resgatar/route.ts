import { NextRequest, NextResponse } from "next/server";

import { exigirConta } from "@/lib/orgs";
import { tenantPorEmail } from "@/lib/acesso-plano";
import { cabecalhosPlanoDeControle } from "@/lib/plano-controle";
import { lerVinculo } from "@/lib/vinculo-conta-mirai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * RESGATE DE CUPOM DE 100% (01/12/2026).
 *
 * POR QUE ESTA ROTA EXISTE: o gateway de pagamento cobra no mínimo R$ 5,00 (sem
 * exceção: boleto, Pix e cartão). Então um cupom de 100% não pode virar link de
 * pagamento — ele vira código de resgate, aplicado pelo plano de controle.
 *
 * QUEM É A PESSOA: vem da SESSÃO, nunca do corpo. O `tenant_id` é resolvido
 * aqui (vínculo local e, na falta, pelo e-mail no plano de controle). O
 * navegador manda só o código.
 *
 * O billing exige o segredo de admin nesta rota: quem fala com ele é o servidor.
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

async function chamarBilling(
  caminho: string,
  corpo: unknown,
): Promise<{ ok: true; status: number; corpo: unknown } | { ok: false; mensagem: string }> {
  const base = baseBilling();
  let ultimo = "";
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    try {
      const r = await fetch(`${base}${caminho}`, {
        method: "POST",
        headers: cabecalhos(),
        body: JSON.stringify(corpo),
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });
      const texto = await r.text();
      let json: unknown = {};
      if (texto.trim()) {
        try {
          json = JSON.parse(texto);
        } catch {
          json = { detail: texto.slice(0, 200) };
        }
      }
      return { ok: true, status: r.status, corpo: json };
    } catch (e) {
      const erro = e as Error & { cause?: { code?: string } };
      ultimo = `${erro.name}: ${erro.cause?.code || erro.message}`;
      if (tentativa === 1) await new Promise((r) => setTimeout(r, 400));
    }
  }
  return { ok: false, mensagem: `cobrança inacessível em ${base} (${ultimo})` };
}

export async function POST(req: NextRequest) {
  const conta = await exigirConta(req);
  if (!conta.ok) return conta.resposta;

  let corpo: { codigo?: string };
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ error: "corpo inválido" }, { status: 400 });
  }
  const codigo = String(corpo.codigo || "").trim().toUpperCase();
  if (codigo.length < 3) {
    return NextResponse.json({ error: "digite o código completo" }, { status: 422 });
  }

  // ── quem é a pessoa (nunca do corpo) ──────────────────────────────────────
  const id = Number(conta.conta.id || 0);
  const email = String(conta.conta.email || "").trim().toLowerCase();
  let tenantId = (id && lerVinculo(id)?.tenant_id) || "";
  if (!tenantId && email) tenantId = (await tenantPorEmail(email)) || "";
  if (!tenantId) {
    return NextResponse.json(
      {
        error:
          "sua conta ainda não tem organização no plano de controle, e sem ela não há o que liberar",
      },
      { status: 400 },
    );
  }

  const r = await chamarBilling("/v1/billing/resgatar", {
    codigo,
    tenant_id: tenantId,
    email,
  });
  if (!r.ok) return NextResponse.json({ error: r.mensagem }, { status: 502 });

  const resposta = r.corpo as {
    detail?: string;
    ok?: boolean;
    plano?: string;
    libera_ate?: string | null;
    sem_prazo?: boolean;
    plano_anterior?: string | null;
  };
  if (r.status !== 200) {
    return NextResponse.json(
      { error: resposta?.detail || `não deu para resgatar (${r.status})` },
      { status: r.status === 404 || r.status === 409 || r.status === 422 ? r.status : 502 },
    );
  }
  return NextResponse.json(resposta);
}

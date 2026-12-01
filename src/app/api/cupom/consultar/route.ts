import { NextRequest, NextResponse } from "next/server";

import { cabecalhosPlanoDeControle } from "@/lib/plano-controle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * CONSULTA DE CUPOM — PÚBLICA DE PROPÓSITO (01/12/2026).
 *
 * Por que existe: o dono foi à página de planos e não havia onde digitar o
 * código. O cupom só servia por dentro do app.
 *
 * Por que é pública: quem compra chega do anúncio SEM conta. Pedir login para
 * consultar um cupom é perder a venda na porta.
 *
 * O que ela NÃO faz:
 *   - não lista cupons: só responde por código EXATO (senão vira oráculo para
 *     descobrir códigos alheios);
 *   - não devolve o segredo: quem fala com o serviço de cobrança é este servidor;
 *   - não aplica nada: só informa preço e link. Aplicar plano é outra rota, com
 *     sessão.
 *
 * Freio de força bruta: 20 consultas por minuto por IP, na memória da instância.
 * Não é à prova de atacante distribuído, mas encarece o chute de código —
 * que é o ataque real aqui (código curto é adivinhável).
 */

const JANELA_MS = 60_000;
const TETO = 20;
const contagem = new Map<string, { n: number; desde: number }>();

function estourou(ip: string): boolean {
  const agora = Date.now();
  const atual = contagem.get(ip);
  if (!atual || agora - atual.desde > JANELA_MS) {
    contagem.set(ip, { n: 1, desde: agora });
    if (contagem.size > 5000) contagem.clear(); // freio de memória
    return false;
  }
  atual.n += 1;
  return atual.n > TETO;
}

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

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "sem-ip";
  if (estourou(ip)) {
    return NextResponse.json(
      { error: "muitas consultas seguidas. espere um minuto." },
      { status: 429 },
    );
  }

  let corpo: { codigo?: string; plan_ids?: string[] };
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ error: "corpo inválido" }, { status: 400 });
  }

  const codigo = String(corpo.codigo || "").trim().toUpperCase();
  if (codigo.length < 3) {
    return NextResponse.json({ error: "digite o código completo" }, { status: 422 });
  }

  const base = baseBilling();
  let ultimo = "";
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    try {
      const r = await fetch(`${base}/v1/billing/cupom/consultar`, {
        method: "POST",
        headers: cabecalhos(),
        body: JSON.stringify({ codigo, plan_ids: corpo.plan_ids || [] }),
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      });
      const texto = await r.text();
      const json = texto.trim() ? JSON.parse(texto) : {};
      if (r.status !== 200) {
        return NextResponse.json(
          { error: json?.detail || `não deu para conferir o cupom (${r.status})` },
          { status: [404, 409, 422, 429].includes(r.status) ? r.status : 502 },
        );
      }
      return NextResponse.json(json);
    } catch (e) {
      const erro = e as Error & { cause?: { code?: string } };
      ultimo = `${erro.name}: ${erro.cause?.code || erro.message}`;
      if (tentativa === 1) await new Promise((r) => setTimeout(r, 400));
    }
  }
  return NextResponse.json(
    { error: `não consegui conferir o cupom agora (${ultimo})` },
    { status: 502 },
  );
}

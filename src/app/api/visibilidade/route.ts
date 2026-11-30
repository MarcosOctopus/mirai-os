import { NextRequest, NextResponse } from "next/server";

import { exigirConta, exigirDono } from "@/lib/orgs";
import { estados, gravar, ITENS, type Estado } from "@/lib/visibilidade";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * VISIBILIDADE DOS ITENS — GET para quem está logado, POST só para o dono.
 *
 * GET  devolve o mapa {href: estado}. É público para quem tem sessão porque o
 *      menu de TODO usuário precisa saber o que esconder/marcar; não há segredo
 *      aqui (é o estado da vitrine, não dado de cliente).
 * POST é a escrita: `exigirDono()` + lista fechada de itens (`gravar` recusa href
 *      inventado). Não aceita estado arbitrário — só os três que existem.
 */
export async function GET(req: NextRequest) {
  // `ehDono` vem da SESSÃO, não da prop que cada página passa para a casca:
  // página que esquece a prop fazia o dono ser tratado como visitante e bater no
  // aviso de "em breve" no próprio app dele (medido 19/11/2026).
  const conta = await exigirConta(req);
  const ehDono = conta.ok ? Boolean(conta.conta.ehDono) : false;
  return NextResponse.json({ mapa: estados(), itens: ITENS, ehDono }, {
    headers: { "cache-control": "no-store" },
  });
}

export async function POST(req: NextRequest) {
  const trava = await exigirDono(req);
  if (!trava.ok) return trava.resposta;

  let corpo: { href?: string; estado?: string; itens?: Record<string, string> };
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ erro: "corpo inválido" }, { status: 400 });
  }

  const VALIDOS: Estado[] = ["publico", "em_breve", "oculto"];

  // ── MODO LOTE (30/11/2026) ────────────────────────────────────────────────
  // A tela do admin ganhou ações de grupo ("tudo em breve"), e fazer 20 POSTs
  // para uma decisão só deixava a lista no meio do caminho se um falhasse.
  // Aqui valida TUDO antes de gravar: ou aplica o lote inteiro, ou nada.
  if (corpo.itens && typeof corpo.itens === "object") {
    const pares = Object.entries(corpo.itens).map(([h, e]) => [h.trim(), e as Estado] as const);
    if (!pares.length) {
      return NextResponse.json({ erro: "nenhum item no lote" }, { status: 400 });
    }
    const ruim = pares.find(([h, e]) => !h || !VALIDOS.includes(e));
    if (ruim) {
      return NextResponse.json(
        { erro: `item inválido no lote: ${ruim[0] || "(sem href)"} → ${String(ruim[1])}` },
        { status: 400 },
      );
    }
    try {
      let mapa = estados();
      for (const [h, e] of pares) mapa = gravar(h, e);
      return NextResponse.json({ ok: true, mapa, aplicados: pares.length });
    } catch (e) {
      return NextResponse.json({ erro: (e as Error).message }, { status: 400 });
    }
  }

  const href = (corpo.href || "").trim();
  const estado = corpo.estado as Estado;
  if (!href || !VALIDOS.includes(estado)) {
    return NextResponse.json({ erro: "href e estado (publico|em_breve|oculto) obrigatórios" }, { status: 400 });
  }
  try {
    const mapa = gravar(href, estado);
    return NextResponse.json({ ok: true, mapa });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message }, { status: 400 });
  }
}
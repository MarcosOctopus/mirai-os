/**
 * POST /api/nutricao/rodar — o pulso da régua de nutrição.
 *
 * Chamado pelo cron do host — o gatilho REAL é /opt/data/scripts/nutricao-rodar.sh
 * (job dd442da21287, de hora em hora na janela). Este comentário citava um
 * scripts/nutricao-envia.sh que nunca existiu em nenhuma das 72 tarefas: foi
 * assim que a régua ficou dois dias sem gatilho nenhum. Sem sessão de navegador. A porta é o MESMO segredo do agendador (`x-agendador-segredo` vs
 * `AGENDADOR_SEGREDO`) — não inventei um terceiro segredo para a mesma função
 * de "o host pode chamar isto".
 *
 * Idempotente por construção: a régua só manda o passo que já venceu e que
 * ainda não foi enviado, e nunca dois no mesmo dia. Rodar dez vezes seguidas
 * não manda dez e-mails.
 *
 *   ?forcar=1        ignora a janela de horário (seg-sex 9h-18h). SÓ para teste.
 *   { "teste": "x@y" } envia o passo 0 na hora, para um endereço, sem inscrever
 *                      ninguém e sem mexer na régua. É como se confere o desenho.
 *                      Aceita { "passo": 0..4 } para conferir QUALQUER passo:
 *                      o dono, 02/12/2026, pediu todos os e-mails de teste no
 *                      e-mail dele. Sem isso só dava para ver o primeiro.
 */
import { NextRequest, NextResponse } from "next/server";

import { enviarEmail, correioConfigurado, remetenteDoIdioma } from "@/lib/email";
import { PASSOS, molduraDeTeste, rodarNutricao, textoPuroDeTeste, reguaDe } from "@/lib/nutricao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function autorizado(req: NextRequest): boolean {
  const esperado = (process.env.AGENDADOR_SEGREDO || "").trim();
  if (!esperado) return false;
  const recebido =
    req.headers.get("x-agendador-segredo") ||
    new URL(req.url).searchParams.get("segredo") ||
    "";
  return recebido === esperado;
}

export async function POST(req: NextRequest) {
  if (!autorizado(req)) {
    return NextResponse.json({ ok: false, erro: "não autorizado" }, { status: 401 });
  }

  const params = new URL(req.url).searchParams;
  const forcar = params.get("forcar") === "1";
  const corpo = (await req.json().catch(() => ({}))) as {
    teste?: string;
    idioma?: string;
    passo?: number;
  };

  // ── conferência do desenho: manda o passo 0 para um endereço só ──────────
  if (corpo.teste) {
    if (!correioConfigurado()) {
      return NextResponse.json({ ok: false, erro: "RESEND_API_KEY não configurada" }, { status: 503 });
    }
    const idioma = String(corpo.idioma || "pt").toLowerCase().startsWith("en") ? "en" : "pt";
    const regua = reguaDe(idioma);
    const pedido = Number.isFinite(corpo.passo) ? Number(corpo.passo) : 0;
    const p = regua.find((x) => x.id === pedido);
    if (!p) {
      return NextResponse.json(
        { ok: false, erro: `passo ${pedido} não existe (0 a ${regua.length - 1})` },
        { status: 400 },
      );
    }
    const de = remetenteDoIdioma(idioma);
    const r = await enviarEmail({
      para: corpo.teste,
      assunto: `[TESTE] ${p.assunto}`,
      html: molduraDeTeste(p, corpo.teste, idioma),
      texto: textoPuroDeTeste(p, corpo.teste, idioma),
      de,
      etiqueta: `nutricao:teste:${idioma}`,
    });
    return NextResponse.json(
      { ok: r.ok, de, para: corpo.teste, idioma, passo: p.id, id: r.ok ? r.id : undefined, erro: r.ok ? undefined : r.erro },
      { status: r.ok ? 200 : 502 },
    );
  }

  // ── a rodada de verdade ──────────────────────────────────────────────────
  try {
    const r = await rodarNutricao({ forcar });
    return NextResponse.json(r);
  } catch (erro) {
    return NextResponse.json(
      { ok: false, erro: (erro as Error)?.message || "erro na régua" },
      { status: 500 },
    );
  }
}

/** GET só diz se está de pé e configurado — não envia nada. */
export async function GET() {
  return NextResponse.json({
    ok: true,
    servico: "nutricao",
    passos: PASSOS.length,
    correio: correioConfigurado() ? "configurado" : "sem chave",
    de: remetenteDoIdioma("pt"),
  });
}

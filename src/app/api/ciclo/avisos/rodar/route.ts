/**
 * POST /api/ciclo/avisos/rodar — o pulso da régua do CICLO.
 *
 * Chamado pelo cron do host, junto com a régua de nutrição (mesmo segredo do
 * agendador, `x-agendador-segredo`). Sem sessão de navegador.
 *
 *   ?forcar=1            ignora a janela de horário (só teste)
 *   { "teste": "x@y" }   manda o aviso devido para um endereço, sem inscrever
 *                        ninguém e sem mexer no histórico do ciclo
 *
 * Idempotente: cada marco (d7/d3/d1/d0) sai uma vez por ciclo e por pessoa, e
 * nunca dois e-mails no mesmo dia somando as duas réguas.
 */
import { NextRequest, NextResponse } from "next/server";
import { rodarAvisosDoCiclo } from "@/lib/ciclo-avisos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function autorizado(req: NextRequest): boolean {
  const esperado = (process.env.AGENDADOR_SEGREDO || "").trim();
  if (!esperado) return false;
  const recebido =
    req.headers.get("x-agendador-segredo") || new URL(req.url).searchParams.get("segredo") || "";
  return recebido === esperado;
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    rota: "avisos do ciclo",
    marcos: ["d7", "d3", "d1", "d0"],
    janela: "seg-sex 9h-18h (São Paulo)",
  });
}

export async function POST(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ ok: false, erro: "não autorizado" }, { status: 401 });

  let corpo: Record<string, unknown> = {};
  try {
    corpo = (await req.json()) as Record<string, unknown>;
  } catch {
    corpo = {};
  }

  const forcar = new URL(req.url).searchParams.get("forcar") === "1";
  const teste = typeof corpo?.teste === "string" ? corpo.teste.trim() : "";

  try {
    const r = await rodarAvisosDoCiclo({ forcar, teste: teste || undefined });
    return NextResponse.json(r);
  } catch (e: unknown) {
    return NextResponse.json(
      { ok: false, erro: "falha ao rodar os avisos", detalhe: String((e as Error)?.message || e) },
      { status: 500 },
    );
  }
}
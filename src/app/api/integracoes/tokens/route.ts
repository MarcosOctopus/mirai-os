import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { exigirDono } from "@/lib/orgs";

import { resumoUsoTokens } from "@/lib/telemetria-tokens";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Consumo de tokens do Mirai — numeros REAIS, medidos por chamada.
 *
 * Devolve:
 *  - total geral (entrada, saida, total, chamadas);
 *  - quebra por provedor e por modelo;
 *  - recorte do mes corrente (UTC);
 *  - `medido: false` + `aviso` quando ainda nao ha nenhuma medicao.
 *
 * Sem dado => zeros (nunca valor estimado).
 */
export async function GET(req: NextRequest) {
  // SÓ O DONO. Não basta o middleware: a skill de escopo manda conferir os DOIS
  // lugares, porque rota isenta em um deles é rota aberta no dia em que o outro
  // mudar. Isto é telemetria da PLATAFORMA (provedores, modelos, custo), não dado
  // de conta — nenhuma conta de cliente tem o que fazer aqui.
  const dono = await exigirDono(req);
  if (!dono.ok) return dono.resposta;

  return NextResponse.json(resumoUsoTokens());
}

/**
 * GET /api/nutricao/status — quem está na régua e o que já recebeu.
 *
 * SÓ O DONO (defesa em profundidade: o middleware já fecha /api/admin, e aqui
 * confirmamos de novo). Devolve a lista + um resumo, para a tela não precisar
 * contar nada sozinha.
 */
import { NextRequest, NextResponse } from "next/server";

import { exigirDono } from "@/lib/orgs";
import { PASSOS, listarNutricao } from "@/lib/nutricao";
import { correioConfigurado, remetentePadrao, respostaPara } from "@/lib/email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const g = await exigirDono(req);
  if (!g.ok) return g.resposta;

  const linhas = listarNutricao();
  const resumo = {
    total: linhas.length,
    ativos: linhas.filter((l) => l.status === "ativo").length,
    concluidos: linhas.filter((l) => l.status === "concluido").length,
    parados: linhas.filter((l) => l.status === "parado").length,
    descadastraram: linhas.filter((l) => l.status === "descadastrou").length,
    envios: linhas.reduce((s, l) => s + (l.envios || 0), 0),
    correio: correioConfigurado() ? "configurado" : "sem chave",
    de: remetentePadrao(),
    respostas_para: respostaPara(),
  };

  return NextResponse.json({
    ok: true,
    resumo,
    regua: PASSOS.map((p) => ({ id: p.id, apos_dias: p.aposDias, assunto: p.assunto })),
    pessoas: linhas,
  });
}

/**
 * POST /api/ciclo/renovar-automatico/rodar — a virada automática do ciclo.
 *
 * Regra (dono, 02/12/2026): "renovação automática". Quando o ciclo acaba e o
 * pagamento existe, o ciclo novo abre sozinho, sem ninguém clicar.
 *
 * Como sabe que o pagamento existe: pergunta ao plano de controle
 * (`GET /v1/billing/assinatura?tenant_id=`), que já é quem confirma pagamento no
 * ecossistema. O app NUNCA cria assinatura nem cobra aqui — só LÊ e, se a
 * assinatura está ativa, abre o próximo ciclo.
 *
 * Em dúvida, NÃO renova: sem resposta, resposta estranha ou status desconhecido,
 * o ciclo fica como está (`aguardando_pagamento`) e o problema aparece no retorno
 * da rota, em vez de virar plano ligado de graça.
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/auth";
import { abrirCiclo, cicloAtual, contaDe, diasDoPlano, garantirTabelas, type Ciclo } from "@/lib/ciclo";
import { chamarPlanoDeControle, planoDeControleConfigurado } from "@/lib/plano-controle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUS_PAGOS = new Set(["ativa", "ativo", "active", "confirmed", "paid", "received", "paga"]);

function autorizado(req: NextRequest): boolean {
  const esperado = (process.env.AGENDADOR_SEGREDO || "").trim();
  if (!esperado) return false;
  const recebido =
    req.headers.get("x-agendador-segredo") || new URL(req.url).searchParams.get("segredo") || "";
  return recebido === esperado;
}

export async function POST(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ ok: false, erro: "não autorizado" }, { status: 401 });
  if (!planoDeControleConfigurado()) {
    return NextResponse.json({ ok: false, erro: "plano de controle não configurado neste app" }, { status: 503 });
  }

  const agora = new Date();
  garantirTabelas();
  const tenants = db()
    .prepare(`SELECT DISTINCT tenant_id FROM ciclos_cliente`)
    .all() as { tenant_id: string }[];

  const renovados: { tenant: string; dias: number; motivo: string }[] = [];
  const parados: { tenant: string; motivo: string }[] = [];

  for (const { tenant_id: tenantId } of tenants) {
    const atual = cicloAtual(tenantId, agora) as Ciclo | null;
    if (!atual) continue;
    const conta = contaDe(atual, agora);
    if (conta.restamDias > 0) continue; // ainda não acabou

    let status = "";
    let planId: string | null = atual.plan_id;
    try {
      const r = await chamarPlanoDeControle(`/v1/billing/assinatura?tenant_id=${encodeURIComponent(tenantId)}`, {
        method: "GET",
      });
      const corpo = (r.corpo || {}) as Record<string, any>;
      if (r.status >= 400) {
        parados.push({ tenant: tenantId, motivo: `plano de controle respondeu ${r.status}` });
        continue;
      }
      const assinatura = corpo?.assinatura || null;
      if (!assinatura) {
        parados.push({ tenant: tenantId, motivo: "sem assinatura no gateway (ciclo manual aguardando pagamento)" });
        continue;
      }
      status = String(assinatura.status || assinatura.state || "").toLowerCase();
      planId = String(assinatura.plan_id || assinatura.planId || planId || "") || null;
    } catch (e) {
      parados.push({ tenant: tenantId, motivo: `não consegui ler a assinatura: ${(e as Error)?.message || e}` });
      continue;
    }

    if (!STATUS_PAGOS.has(status)) {
      parados.push({ tenant: tenantId, motivo: `assinatura não está paga (status: ${status || "vazio"})` });
      continue;
    }

    try {
      abrirCiclo({
        tenantId,
        dias: diasDoPlano(planId),
        planId,
        origem: "pagamento",
        criadoPor: "renovação automática",
        observacao: `assinatura ${status} no gateway`,
      });
      renovados.push({ tenant: tenantId, dias: diasDoPlano(planId), motivo: "pagamento confirmado" });
    } catch (e) {
      parados.push({ tenant: tenantId, motivo: `falha ao abrir o ciclo: ${(e as Error)?.message || e}` });
    }
  }

  return NextResponse.json({ ok: true, hora: agora.toISOString(), renovados, parados });
}
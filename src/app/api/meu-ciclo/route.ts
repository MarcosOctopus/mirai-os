/**
 * Meu ciclo — o que o cliente vê do próprio relógio.
 *
 * GET  → o ciclo do tenant da pessoa (com o mesmo cálculo do admin)
 * POST → { acao: "pedir-pagamento" } quando o ciclo acabou e é hora de cadastrar o
 *        meio de pagamento (marca o pedido para a renovação automática pegar)
 *
 * Escopo: se a pessoa está numa organização (`mirai_escopo` = slug), o ciclo é o da
 * organização. No espaço pessoal, é o do tenant dela.
 */
import { NextRequest, NextResponse } from "next/server";
import { getUserById, verifyToken } from "@/lib/auth";
import { cicloAtual, contaDe, historico, marcarPagamentoPedido } from "@/lib/ciclo";
import { checkoutDoPlano } from "@/lib/planos-checkout";

export const dynamic = "force-dynamic";

async function pessoaDaSessao(req: NextRequest) {
  const token = req.cookies.get("token")?.value;
  if (!token) return null;
  const dados = (await verifyToken(token)) as { userId?: number; email?: string } | null;
  if (!dados?.userId) return null;
  return getUserById(dados.userId) as
    | { id: number; email: string; tenant_id?: string | null; platform_config?: string | null }
    | undefined;
}

/**
 * O tenant do ciclo é o do PLANO DE CONTROLE (`tnt_...`), que vive em
 * `users.platform_config.mirai.tenant_id` desde o vínculo da conta. Antes esta
 * função usava `users.tenant_id` (`mirai_usr_...`) e o slug da organização — nenhum
 * dos dois é a chave do ciclo, e o anel simplesmente não aparecia para o cliente.
 */
function tenantDaPessoa(req: NextRequest, pessoa: { tenant_id?: string | null; platform_config?: string | null }): string {
  try {
    const cfg = pessoa.platform_config ? (JSON.parse(pessoa.platform_config) as Record<string, any>) : {};
    const doPlano = String(cfg?.mirai?.tenant_id || "").trim();
    if (doPlano) return doPlano;
  } catch {
    /* configuração corrompida não pode derrubar o card: cai no resto */
  }
  const escopo = (req.cookies.get("mirai_escopo")?.value || "").trim();
  if (escopo && escopo !== "tudo" && !escopo.startsWith("pessoal-")) return escopo;
  return String(pessoa.tenant_id || "").trim();
}

export async function GET(req: NextRequest) {
  const pessoa = await pessoaDaSessao(req);
  if (!pessoa) return NextResponse.json({ ok: false, erro: "não autenticado" }, { status: 401 });

  const tenantId = tenantDaPessoa(req, pessoa);
  if (!tenantId) return NextResponse.json({ ok: true, ciclo: null, conta: null, motivo: "sem tenant" });

  const ciclo = cicloAtual(tenantId);
  const checkout = checkoutDoPlano(ciclo?.plan_id);
  return NextResponse.json({
    ok: true,
    tenant_id: tenantId,
    ciclo,
    conta: ciclo ? contaDe(ciclo) : null,
    historico: ciclo ? historico(tenantId, 6) : [],
    // onde pagar: o link do plano do ciclo; sem link, a lista de planos
    checkout: checkout
      ? { plan_id: checkout.plan_id, nome: checkout.nome, valor_reais: checkout.valor_reais, url: checkout.url, dias: checkout.dias }
      : null,
  });
}

export async function POST(req: NextRequest) {
  const pessoa = await pessoaDaSessao(req);
  if (!pessoa) return NextResponse.json({ ok: false, erro: "não autenticado" }, { status: 401 });

  let corpo: Record<string, unknown> = {};
  try {
    corpo = (await req.json()) as Record<string, unknown>;
  } catch {
    corpo = {};
  }
  if (String(corpo?.acao || "") !== "pedir-pagamento") {
    return NextResponse.json({ ok: false, erro: "ação desconhecida" }, { status: 400 });
  }

  const tenantId = tenantDaPessoa(req, pessoa);
  const ciclo = cicloAtual(tenantId);
  if (!ciclo) return NextResponse.json({ ok: false, erro: "sem ciclo aberto" }, { status: 404 });
  if (contaDe(ciclo).estado !== "aguardando_pagamento") {
    return NextResponse.json({ ok: false, erro: "o ciclo ainda está em andamento" }, { status: 409 });
  }

  marcarPagamentoPedido(ciclo.id);
  return NextResponse.json({
    ok: true,
    pedido: true,
    // a renovação automática pega a partir daqui; o endereço do checkout entra
    // quando a assinatura no gateway for ligada
    proximo_passo: "cadastrar meio de pagamento",
  });
}
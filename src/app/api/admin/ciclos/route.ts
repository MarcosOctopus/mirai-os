/**
 * Ciclo do cliente — leitura e escrita (só-dono; /api/admin já é barrado no middleware).
 *
 * GET  /api/admin/ciclos?tenant=...  → mapa de ciclos por tenant, ou um tenant com histórico
 * POST /api/admin/ciclos             → { acao: "abrir" | "renovar", tenant_id, dias?, plan_id? }
 *
 * Regra do dono: cliente posto à mão nasce com 30 dias; plano com duração própria
 * (60/90/365) usa a duração do plano. O cálculo do anel NÃO mora aqui — mora em
 * `lib/ciclo.ts`, para a tela do admin e a do cliente verem exatamente o mesmo número.
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/auth";
import { abrirCiclo, contaDe, cicloAtual, diasDoPlano, garantirTabelas, historico, type Ciclo } from "@/lib/ciclo";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const tenantId = (req.nextUrl.searchParams.get("tenant") || "").trim();
  try {
    garantirTabelas();
    if (tenantId) {
      const atual = cicloAtual(tenantId);
      return NextResponse.json({
        ok: true,
        tenant_id: tenantId,
        ciclo: atual,
        conta: atual ? contaDe(atual) : null,
        historico: historico(tenantId),
      });
    }

    // Todos os ciclos abertos: a tela de clientes cruza isso com a lista do plano de controle.
    const linhas = db()
      .prepare(`SELECT * FROM ciclos_cliente WHERE substituido_por IS NULL ORDER BY tenant_id, inicio DESC`)
      .all() as Ciclo[];

    const porTenant: Record<string, ReturnType<typeof contaDe>> = {};
    for (const c of linhas) {
      if (!porTenant[c.tenant_id]) porTenant[c.tenant_id] = contaDe(c);
    }
    return NextResponse.json({ ok: true, ciclos: porTenant });
  } catch (e: unknown) {
    return NextResponse.json(
      { ok: false, erro: "não consegui ler os ciclos", detalhe: String((e as Error)?.message || e) },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  let corpo: Record<string, unknown> = {};
  try {
    corpo = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, erro: "corpo inválido" }, { status: 400 });
  }

  const acao = String(corpo?.acao || "").trim();
  const tenantId = String(corpo?.tenant_id || corpo?.tenant || "").trim();
  if (!tenantId) return NextResponse.json({ ok: false, erro: "tenant_id obrigatório" }, { status: 400 });
  if (acao !== "abrir" && acao !== "renovar") {
    return NextResponse.json({ ok: false, erro: "ação desconhecida (abrir|renovar)" }, { status: 400 });
  }

  const planId = corpo?.plan_id ? String(corpo.plan_id) : null;
  const pedidos = Number(corpo?.dias);
  const dias = Number.isFinite(pedidos) && pedidos > 0 ? Math.min(Math.round(pedidos), 3650) : diasDoPlano(planId);
  const autor = (req.cookies.get("mirai_email")?.value || "").trim() || null;

  try {
    const ciclo = abrirCiclo({
      tenantId,
      dias,
      planId,
      origem: acao === "renovar" ? "renovacao" : "manual",
      criadoPor: autor,
      observacao: corpo?.observacao ? String(corpo.observacao).slice(0, 300) : null,
    });
    return NextResponse.json({ ok: true, ciclo, conta: contaDe(ciclo), historico: historico(tenantId) });
  } catch (e: unknown) {
    return NextResponse.json(
      { ok: false, erro: "não consegui abrir o ciclo", detalhe: String((e as Error)?.message || e) },
      { status: 500 },
    );
  }
}
import { NextRequest, NextResponse } from "next/server";

import { exigirDono } from "@/lib/orgs";
import { chamarPlanoDeControle, planoDeControleConfigurado } from "@/lib/plano-controle";
import { db } from "@/lib/auth";
import { espacoPorUsuario, tokensDoTenant, type EspacoUsado, type LeituraDeTokens } from "@/lib/consumo-cliente";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Rota da aba CLIENTES — SO O DONO (a trava por prefixo ja existe em
 * src/middleware.ts: OWNER_ONLY_API inclui /api/admin; aqui confirmamos de novo,
 * defesa em profundidade).
 *
 * Por que existe: a aba junta DUAS metades que vivem em bancos diferentes —
 *   (a) a conta no Mirai (`auth.db`: nome, e-mail, como a pessoa ENTRA —
 *       Google ou senha — e se o vinculo com o plano de controle ja foi feito);
 *   (b) o plano de controle (organizacao, produto, plano, add-ons, convite).
 *
 * GET — LISTA DE LISTAS (14/10/2026). A linha e a PESSOA, nao o par
 *       (pessoa, produto). Quem esta em dois produtos aparece UMA vez, e dentro
 *       dela fica a lista de onde ela esta — cada produto com a sua organizacao
 *       e o seu plano. O defeito medido antes: o dono aparecia duas vezes (CRM
 *       `saaso_pro` + Mirai `mirai_free`) como se fossem DUAS contas, quando
 *       e a mesma pessoa — "it's the same account". O e-mail e a chave.
 *       `semConta` = organizacoes onde ainda nao ha ninguem (o cliente novo, com
 *       o convite de pe) — quem tem membro no plano de controle aparece como
 *       pessoa, mesmo sem conta local.
 * POST — `criar_cliente`: cria a ORGANIZACAO + o convite do dono, sem inventar
 *        usuario nem senha. A conta nasce quando a pessoa entra: `garantir_espaco`
 *        acha o convite e a poe NESTE espaco, com o papel do convite.
 */

type ContaApp = {
  id: number;
  nome: string;
  email: string;
  entra_por: "Google" | "senha";
  tenant_local: string | null;
  vinculado: boolean;
  desde: string | null;
};

type OrgDoControle = {
  tenant_id: string;
  organizacao: string;
  produto: string;
  plano: string;
  papel: string | null;
  extras: string[];
  convite_email: string | null;
  membros: string[];
  desde: string | null;
  /** JSONB `limits` do plano, ja como numero (storage_gb, tokens_mes em milhoes). */
  limites?: Record<string, number>;
};

/** A linha da tela: UMA pessoa e a lista de onde ela esta. */
type Pessoa = {
  email: string;
  nome: string;
  /** Como entra no Mirai. Sem conta local, diz o que se sabe. */
  entra_por: string;
  conta_id: number | null;
  tenant_local: string | null;
  vinculado: boolean;
  desde: string | null;
  organizacoes: OrgDoControle[];
  /**
   * Organizacoes que ja existem com o convite de pe, mas sem ninguem dentro.
   * Convite pendente NAO e vinculo, mas tambem nao e ausencia: mostrar "Sem
   * vinculo" para quem ja foi convidado fazia o dono achar que o botao nao
   * funcionava e clicar de novo (medido: duas organizacoes para o mesmo e-mail).
   */
  convites: OrgDoControle[];
};

/** Pessoa que so existe no plano de controle (ou nem isso): o minimo para a linha. */
function pessoaVazia(email: string, nome?: string): Pessoa {
  return {
    email,
    nome: nome || email,
    entra_por: "sem conta no Mirai",
    conta_id: null,
    tenant_local: null,
    vinculado: false,
    desde: null,
    organizacoes: [],
    convites: [],
  };
}

function numeros(bruto?: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(bruto || {})) {
    const n = typeof v === "number" ? v : Number(v);
    if (Number.isFinite(n)) out[k] = n;
  }
  return out;
}

function orgDoAdmin(o: any, papel: string | null = null): OrgDoControle {
  return {
    tenant_id: o.tenant_id,
    organizacao: o.nome || o.tenant_id,
    produto: String(o.product_id || ""),
    plano: String(o.plan_id || ""),
    papel,
    extras: Array.isArray(o.capacidades_extras) ? o.capacidades_extras : [],
    convite_email: String(o.convite_email || "").toLowerCase() || null,
    membros: [],
    desde: o.desde || null,
    limites: numeros(o.limites),
  };
}

export async function GET(req: NextRequest) {
  const g = await exigirDono(req);
  if (!g.ok) return g.resposta;

  // ── (a) as contas do Mirai ─────────────────────────────────────
  const d = db();
  let cruas: any[] = [];
  try {
    cruas = d
      .prepare(
        "SELECT id, name, email, google_id, tenant_id, platform_config, created_at FROM users ORDER BY id",
      )
      .all() as any[];
  } finally {
    d.close();
  }

  const contas: ContaApp[] = cruas.map((r) => {
    let vinculo: any = null;
    try {
      vinculo = (JSON.parse(r.platform_config || "{}") || {}).mirai || null;
    } catch {
      vinculo = null;
    }
    return {
      id: r.id,
      nome: r.name || r.email,
      email: String(r.email || "").toLowerCase(),
      // Como a pessoa entra de verdade: conta criada pelo Google tem google_id;
      // as de senha, nao. E o que explica por que uma aparecia e outra nao.
      entra_por: r.google_id ? "Google" : "senha",
      tenant_local: r.tenant_id || null,
      vinculado: Boolean(vinculo?.tenant_id),
      desde: r.created_at || null,
    };
  });

  const semConta: OrgDoControle[] = [];
  let totalOrgs = 0;
  let aviso: string | undefined;

  if (!planoDeControleConfigurado()) {
    aviso = "O plano de controle não está configurado neste app — mostrando só as contas locais.";
    const pessoas: Pessoa[] = contas.map((c) => ({
      email: c.email,
      nome: c.nome,
      entra_por: c.entra_por,
      conta_id: c.id,
      tenant_local: c.tenant_local,
      vinculado: c.vinculado,
      desde: c.desde,
      organizacoes: [],
      convites: [],
    }));
    return NextResponse.json({
      ok: true,
      contas: contas.length,
      organizacoes: 0,
      aviso,
      pessoas,
      semConta: [],
      gerado_em: new Date().toISOString(),
    });
  }

  // ── (b) o plano de controle ───────────────────────────────────────
  const porEmail = new Map<string, Pessoa>();
  for (const c of contas) {
    // Uma conta local por e-mail (o mesmo e-mail em duas linhas de `users` nao
    // cria duas pessoas). O mais antigo fica.
    if (!porEmail.has(c.email)) {
      porEmail.set(c.email, {
        email: c.email,
        nome: c.nome,
        entra_por: c.entra_por,
        conta_id: c.id,
        tenant_local: c.tenant_local,
        vinculado: c.vinculado,
        desde: c.desde,
        organizacoes: [],
        convites: [],
      });
    }
  }

  const r = await chamarPlanoDeControle("/v1/admin/usuarios", { method: "GET" });
  const emailsPorTenant = new Map<string, string[]>();
  if (r.status !== 200) {
    aviso = `O plano de controle respondeu ${r.status} — mostrando só as contas locais.`;
  } else {
    const lista = (((r.corpo as any)?.usuarios || []) as any[]).filter(Boolean);
    totalOrgs = lista.length;
    for (const u of lista) {
      const email = String(u.email || "").toLowerCase();
      const tid = String(u.tenant_id || "");
      if (tid && email) emailsPorTenant.set(tid, [...(emailsPorTenant.get(tid) || []), email]);
      if (!email) continue;
      const org: OrgDoControle = {
        tenant_id: u.tenant_id,
        organizacao: u.tenant_nome || u.tenant_id,
        produto: String(u.product_id || ""),
        plano: String(u.plan_id || ""),
        papel: u.papel || null,
        extras: Array.isArray(u.capacidades_extras) ? u.capacidades_extras : [],
        convite_email: null,
        membros: [],
        desde: u.desde || null,
      };
      // A pessoa pode nao ter conta no Mirai (entra por outro produto, ou o
      // convite dela foi aceito num produto so). Ela ENTRA na lista assim mesmo:
      // e gente de verdade no plano de controle, e some-la seria esconder de quem
      // o dono cobra.
      const p = porEmail.get(email) || pessoaVazia(email, u.nome);
      p.organizacoes.push(org);
      porEmail.set(email, p);
    }
  }

  // ── organizacoes onde ainda nao ha NINGUEM ────────────────────────
  // Vem da lista de ORGANIZACOES, nao da de usuarios: o cliente recem-criado
  // (organizacao + convite, sem ninguem ter entrado) nao tem membro nenhum e
  // NAO aparece em /v1/admin/usuarios — era ele que sumia do painel.
  // Quem TEM membro ja esta representado como pessoa (mesmo sem conta local),
  // entao nao se repete aqui.
  const r2 = await chamarPlanoDeControle("/v1/admin/organizacoes", { method: "GET" });
  const limitesPorTenant = new Map<string, Record<string, number>>();
  if (r2.status === 200) {
    const todas = (((r2.corpo as any)?.organizacoes || []) as any[]).filter(Boolean);
    for (const o of todas) {
      const tid = String(o.tenant_id);
      limitesPorTenant.set(tid, numeros(o.limites));
      // Convite de pe vale SEMPRE: a organizacao pode ja ter gente dentro (o
      // dono) e mesmo assim ter convite aberto para outro — foi o caso medido,
      // Felipe convidado para a organizacao que o Raphael ja usava. Lendo o
      // convite so quando a organizacao estava VAZIA, o convite sumia da tela.
      const convidado = String(o.convite_email || "").toLowerCase();
      if (convidado) {
        const orgDoConvite = orgDoAdmin(o);
        const p = porEmail.get(convidado) || pessoaVazia(convidado);
        p.convites.push(orgDoConvite);
        porEmail.set(convidado, p);
      }

      const membros = emailsPorTenant.get(tid) || [];
      if (membros.length > 0) continue;

      // Sem membro e sem convite: organizacao realmente vazia.
      if (convidado) continue;
      semConta.push({ ...orgDoAdmin(o), membros });
    }
  }

  // O teto do plano (espaco em GB, tokens em milhoes) vem do plano de controle,
  // nao do catalogo carregado pelo navegador: plano pode mudar de limites.
  for (const p of porEmail.values()) {
    for (const o of p.organizacoes) {
      const lim = limitesPorTenant.get(String(o.tenant_id));
      if (lim) o.limites = lim;
    }
  }

  const pessoas = [...porEmail.values()].sort((a, b) => {
    // Sem conta local primeiro (sao os que pedem atencao), depois por nome.
    const fa = a.conta_id === null ? 0 : 1;
    const fb = b.conta_id === null ? 0 : 1;
    if (fa !== fb) return fa - fb;
    return a.nome.localeCompare(b.nome, "pt-BR");
  });

  // ── consumo (?consumo=1) ──────────────────────────────────────────
  // Duas leituras, cada uma com a sua fonte: tokens do medidor central
  // (`usage_events` pela rota de cota) e espaco da soma de `uploads.tamanho`.
  // A tela pede uma vez por carga; nao ha chamada por linha.
  const params = new URL(req.url).searchParams;
  let consumo:
    | {
        tokens: Record<string, LeituraDeTokens>;
        espaco: Record<string, EspacoUsado>;
      }
    | undefined;

  if (params.get("consumo") === "1") {
    const tenants = new Set<string>();
    for (const p of pessoas) {
      for (const o of p.organizacoes) if (o.tenant_id) tenants.add(o.tenant_id);
      for (const o of p.convites || []) if (o.tenant_id) tenants.add(o.tenant_id);
    }
    for (const o of semConta) if (o.tenant_id) tenants.add(o.tenant_id);

    const tokens: Record<string, LeituraDeTokens> = {};
    const lista = [...tenants];
    const LOTE = 6;
    for (let i = 0; i < lista.length; i += LOTE) {
      const fatia = lista.slice(i, i + LOTE);
      const lidos = await Promise.all(fatia.map((t) => tokensDoTenant(t)));
      fatia.forEach((t, k) => {
        tokens[t] = lidos[k];
      });
    }

    consumo = { tokens, espaco: espacoPorUsuario() };
  }

  return NextResponse.json({
    ok: true,
    contas: contas.length,
    organizacoes: totalOrgs,
    aviso,
    pessoas,
    semConta,
    consumo,
    gerado_em: new Date().toISOString(),
  });
}

export async function POST(req: NextRequest) {
  const g = await exigirDono(req);
  if (!g.ok) return g.resposta;

  const corpo = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const acao = String(corpo.acao || "").trim();
  if (acao !== "criar_cliente") {
    return NextResponse.json({ error: `acao desconhecida: ${acao}` }, { status: 400 });
  }

  const email = String(corpo.email || "").trim().toLowerCase();
  if (!email || !email.includes("@")) {
    return NextResponse.json({ error: "informe um e-mail válido" }, { status: 400 });
  }
  const produto = String(corpo.produto || "").trim();
  if (!produto) return NextResponse.json({ error: "informe o produto" }, { status: 400 });

  // O caminho de destino NAO vem do navegador, e o corpo e montado campo a
  // campo: nada de proxy aberto.
  const body: Record<string, unknown> = { email, product_id: produto };
  const nome = String(corpo.nome || "").trim();
  if (nome) body.nome = nome;
  const plano = String(corpo.plano || "").trim();
  if (plano) body.plano = plano;
  // PAPEL: a tela fala portugues ("dono", "admin", "membro") e a identidade so
  // aceita owner/admin/member. Sem esta traducao o cliente NUNCA nascia:
  // a identidade respondia 422 "papel invalido: dono" (medido 27/11/2026).
  const papel = String(corpo.papel || "").trim().toLowerCase();
  if (papel) {
    const PAPEL_PARA_ROLE: Record<string, string> = {
      dono: "owner",
      proprietario: "owner",
      owner: "owner",
      admin: "admin",
      administrador: "admin",
      membro: "member",
      member: "member",
    };
    const role = PAPEL_PARA_ROLE[papel];
    if (!role) {
      return NextResponse.json({ error: `papel inválido: ${papel}` }, { status: 400 });
    }
    body.role = role;
  }

  const r = await chamarPlanoDeControle("/v1/admin/organizacoes", { method: "POST", body });
  // O plano de controle explica o motivo em `detail` (FastAPI). Repassar isso como
  // `error` é o que faz a tela mostrar "papel inválido: dono" em vez de
  // "a rota respondeu 422" -- erro opaco custou uma tarde de diagnóstico.
  const cru = (r.corpo || {}) as Record<string, unknown>;
  if (r.status >= 400 && !cru.error) {
    const detalhe = cru.detail ?? cru.message;
    const texto = typeof detalhe === "string"
      ? detalhe
      : detalhe
        ? JSON.stringify(detalhe)
        : `a rota respondeu ${r.status}`;
    return NextResponse.json({ error: texto }, { status: r.status });
  }

  // ── RÉGUA DE NUTRIÇÃO (dono, 01/12/2026) ────────────────────────────────
  // Cliente criado entra na sequência de acompanhamento. Não é fatal: se a régua
  // falhar, o cliente existe do mesmo jeito e a tela não pode ficar sem resposta
  // por causa disso. Quem já estava na régua não reinicia (a inscrição é
  // idempotente de propósito — senão cada clique recomeçaria a sequência).
  if (r.status >= 200 && r.status < 300) {
    try {
      const { inscrever } = await import("@/lib/nutricao");
      const res = inscrever({ email, nome: nome || undefined, origem: "cliente-criado", produto });
      console.log(
        JSON.stringify({
          evento: "nutricao.inscricao",
          hora: new Date().toISOString(),
          email,
          entrou: res.inscrito,
          motivo: res.motivo || null,
        }),
      );
    } catch (e) {
      console.warn("[nutricao] não inscreveu:", e instanceof Error ? e.message : e);
    }
  }

  // ── CICLO DO CLIENTE (dono, 02/12/2026) ─────────────────────────────────
  // Cliente posto À MÃO nasce com 30 dias de ciclo. Não é fatal: se o ciclo não
  // abrir, o cliente existe do mesmo jeito — mas a tela avisa no log, porque plano
  // sem prazo é promessa sem data.
  if (r.status >= 200 && r.status < 300) {
    try {
      const tenantId = String(
        (cru.tenant_id as string) ||
          ((cru.organizacao as Record<string, unknown> | undefined)?.tenant_id as string) ||
          "",
      ).trim();
      if (tenantId) {
        const { abrirCiclo } = await import("@/lib/ciclo");
        abrirCiclo({
          tenantId,
          dias: 30,
          planId: plano || null,
          origem: "manual",
          criadoPor: "dono",
          observacao: "cliente criado à mão",
        });
        console.log(
          JSON.stringify({ evento: "ciclo.aberto", hora: new Date().toISOString(), tenant: tenantId, dias: 30 }),
        );
      } else {
        console.warn("[ciclo] cliente criado sem tenant_id na resposta — ciclo não aberto");
      }
    } catch (e) {
      console.warn("[ciclo] não abriu:", e instanceof Error ? e.message : e);
    }
  }

  return NextResponse.json(r.corpo as any, { status: r.status });
}

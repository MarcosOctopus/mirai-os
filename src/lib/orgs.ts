/**
 * Organizacoes (white-label) — quem ve o que.
 *
 * Regra do dono (01/10/2026): *"eu ponho uma organizacao; quem usa aquela
 * organizacao e um e-mail especifico do meu cliente; ele nao pode ter acesso
 * as outras organizacoes."*
 *
 *  - 1 e-mail = 1 organizacao (tabela `memberships`).
 *  - O dono da plataforma (MIRAI_OWNER_EMAIL, padrao a conta do Marcos) e o
 *    unico que atravessa organizacoes: ele cria a organizacao, amarra o e-mail
 *    do cliente e, se quiser, a credencial do CRM daquele cliente.
 *  - Sem vinculo => a conta nao ve dado de produto nenhum (nem consulta o MCP).
 */

import { NextRequest, NextResponse } from "next/server";

import { db, getUserById, verifyToken } from "./auth";

/**
 * OS E-MAILS DO DONO (correção 14/10/2026).
 *
 * O dono tem MAIS DE UMA identidade — a conta do Mirai e a do estúdio — e
 * entrar por qualquer uma delas tem de valer o mesmo. Antes só uma valia, e o
 * efeito medido foi cruel: na outra conta `ehDono` dava `false`, então o chat
 * NÃO consultava a Arca (a memória só desce para o dono) e a Mirai parecia
 * "esquecer" tudo o que já tinha sido feito. O defeito não era a memória: era
 * o reconhecimento de quem estava falando.
 *
 * `MIRAI_OWNER_EMAIL` aceita VÁRIOS e-mails separados por vírgula.
 */
export const OWNER_EMAILS: string[] = [
  ...(process.env.MIRAI_OWNER_EMAIL || "").split(","),
  "marcospaulonascimentoguimaraes@gmail.com",
  "marcos@speach.studio",
  // PATRICK (03/12/2026) — mesmas funcoes de admin do dono, a pedido dele.
  // Tem de ficar IGUAL a lista do src/middleware.ts.
  "patrickafb2020@gmail.com",
]
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

/** O e-mail principal (compatibilidade com quem já importava isto). */
export const OWNER_EMAIL =
  OWNER_EMAILS[0] || "marcospaulonascimentoguimaraes@gmail.com";

/**
 * Quem pode MUDAR PRECO / escrever plano.
 *
 * Constante explicita de proposito (contrato PLANOS-CONTRATO.md): trocar o dono
 * da plataforma (`OWNER_EMAIL`) no futuro nao pode dar carona para mexer em
 * preco. Escrita de plano (criar, editar preco/intervalo/ativo, trocar o
 * conjunto de capacidades, conceder/revogar add-on) exige ESTE e-mail.
 */
export const EMAIL_QUE_MUDA_PRECO = "marcospaulonascimentoguimaraes@gmail.com";

export type Organizacao = {
  id: string;
  nome: string;
  slug: string;
  cliente_email: string | null;
  saaso_org_id: string | null;
  saaso_token: string | null;
  criada_em?: string;
  atualizada_em?: string;
};

export type Conta = {
  id: number;
  nome: string;
  email: string;
  ehDono: boolean;
  /** A organização "principal" (compatibilidade: rotas antigas leem `conta.org`). */
  org: Organizacao | null;
  /**
   * TODAS as organizações da pessoa (20/11/2026).
   *
   * `conta.org` tem UM lugar só. Quem fundou duas empresas via, no seletor de
   * escopo, apenas uma — a segunda existia no banco e era inalcançável (medido:
   * Songmetrix aparecia, Pontocom Audio não). O seletor e a resolução de escopo
   * passam a ler esta lista.
   */
  orgs: (Organizacao & { papel: string })[];
};

function normaliza(email: string): string {
  return (email || "").trim().toLowerCase();
}

export function slugificar(texto: string): string {
  const s = (texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return s || "org";
}

// ─── Leitura ──────────────────────────────────────────────────────
export function orgPorId(id: string): Organizacao | null {
  const c = db();
  const r = c.prepare("SELECT * FROM organizations WHERE id = ?").get(id) as Organizacao | undefined;
  c.close();
  return r || null;
}

export function orgPorEmail(email: string): Organizacao | null {
  const c = db();
  // A pessoa pode estar em VÁRIAS organizações (chave (email, org_id)). `Conta.org`
  // é a organização "de casa" nesta requisição: a que ela ADMINISTRA, e na falta
  // dela a mais antiga. Ordem fixa = mesma resposta em toda chamada (antes, com
  // mais de uma linha, quem decide é o banco — e isso variava).
  const r = c
    .prepare(
      `SELECT o.* FROM memberships m
       JOIN organizations o ON o.id = m.org_id
       WHERE lower(m.email) = ?
       ORDER BY CASE m.papel WHEN 'dono' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, m.criada_em ASC
       LIMIT 1`,
    )
    .get(normaliza(email)) as Organizacao | undefined;
  c.close();
  return r || null;
}

/** TODAS as organizações de um e-mail (para o "minhas organizações"). */
export function orgsDoEmail(email: string): (Organizacao & { papel: string })[] {
  const c = db();
  const r = c
    .prepare(
      `SELECT o.*, m.papel AS papel FROM memberships m
       JOIN organizations o ON o.id = m.org_id
       WHERE lower(m.email) = ?
       ORDER BY CASE m.papel WHEN 'dono' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, o.nome`,
    )
    .all(normaliza(email)) as (Organizacao & { papel: string })[];
  c.close();
  return r;
}

/**
 * CARGO DO MEMBRO (dono, 02/12/2026): *"queria colocar na parte de membros a
 * categoria/cargo dele, para saber na hora de compartilhar se compartilho aquela
 * categoria inteira ou se só pra ele"*.
 *
 * Cargo é DIFERENTE de papel: `papel` é permissão (admin/membro, quem manda em
 * quê); `cargo` é a função da pessoa (Designer, Comercial, Sócio). Vive no
 * vínculo (organização + e-mail), então a mesma pessoa pode ser Designer numa
 * empresa e Sócia em outra.
 *
 * Migração ADITIVA e idempotente: nunca recria a tabela, nunca apaga vínculo.
 * Chamada preguiçosa (uma vez por processo) para banco que já existe entrar sem
 * passo manual.
 */
let cargoGarantido = false;
function garantirColunaCargo(): void {
  if (cargoGarantido) return;
  const c = db();
  try {
    const cols = c.prepare("PRAGMA table_info(memberships)").all() as { name: string }[];
    if (!cols.some((x) => x.name === "cargo")) {
      c.exec("ALTER TABLE memberships ADD COLUMN cargo TEXT");
    }
    cargoGarantido = true;
  } finally {
    c.close();
  }
}

export type Membro = { email: string; papel: string; cargo: string | null };

export function membrosDaOrg(orgId: string): Membro[] {
  garantirColunaCargo();
  const c = db();
  const r = c
    .prepare("SELECT email, papel, cargo FROM memberships WHERE org_id = ? ORDER BY email")
    .all(orgId) as Membro[];
  c.close();
  return r;
}

/**
 * QUEM ESTÁ NUMA CARGO — é isto que transforma "compartilhar com o time de
 * design" em concessões de verdade. A expansão acontece AQUI, no app: o motor de
 * concessão da Arca continua conhecendo só e-mail, um por um (decisão do dono,
 * 02/12/2026: o acesso fica congelado nas pessoas de hoje, e o painel mostra
 * nome por nome antes de confirmar).
 */
export function membrosPorCargo(orgId: string, cargo: string): Membro[] {
  return membrosDaOrg(orgId).filter(
    (m) => (m.cargo || "").trim().toLowerCase() === cargo.trim().toLowerCase(),
  );
}

/** As cargos em uso numa organização, com quantas pessoas cada uma tem. */
export function cargosDaOrg(orgId: string): { cargo: string; pessoas: number }[] {
  const mapa = new Map<string, number>();
  for (const m of membrosDaOrg(orgId)) {
    const c = (m.cargo || "").trim();
    if (!c) continue;
    mapa.set(c, (mapa.get(c) || 0) + 1);
  }
  return [...mapa.entries()]
    .map(([cargo, pessoas]) => ({ cargo, pessoas }))
    .sort((a, b) => b.pessoas - a.pessoas || a.cargo.localeCompare(b.cargo));
}

export function listarOrganizacoes(): (Organizacao & { membros: Membro[] })[] {
  const c = db();
  const orgs = c.prepare("SELECT * FROM organizations ORDER BY nome").all() as Organizacao[];
  c.close();
  return orgs.map((o) => ({ ...o, membros: membrosDaOrg(o.id) }));
}

// ─── Escrita (so o dono chega aqui) ───────────────────────────────
export function criarOrganizacao(dados: {
  nome: string;
  clienteEmail?: string | null;
  saasoOrgId?: string | null;
  saasoToken?: string | null;
}): Organizacao {
  const c = db();
  const agora = new Date().toISOString();
  const id = `org_${Date.now()}`;
  let slug = slugificar(dados.nome);
  const jaExiste = c.prepare("SELECT 1 FROM organizations WHERE slug = ?").get(slug);
  if (jaExiste) slug = `${slug}-${id.slice(-4)}`;
  c.prepare(
    `INSERT INTO organizations (id, nome, slug, cliente_email, saaso_org_id, saaso_token, criada_em, atualizada_em)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    dados.nome.trim(),
    slug,
    dados.clienteEmail ? normaliza(dados.clienteEmail) : null,
    dados.saasoOrgId || null,
    dados.saasoToken || null,
    agora,
    agora,
  );
  c.close();
  // Quem funda a empresa entra como ADMIN dela (gerencia os funcionarios).
  if (dados.clienteEmail) vincularEmail(dados.clienteEmail, id, "admin");
  return orgPorId(id) as Organizacao;
}

export function atualizarOrganizacao(
  id: string,
  dados: {
    nome?: string;
    clienteEmail?: string | null;
    saasoOrgId?: string | null;
    saasoToken?: string | null;
  },
): Organizacao | null {
  const org = orgPorId(id);
  if (!org) return null;
  const c = db();
  const campos: string[] = [];
  const valores: unknown[] = [];
  if (dados.nome !== undefined) {
    campos.push("nome = ?");
    valores.push(dados.nome.trim());
  }
  if (dados.clienteEmail !== undefined) {
    campos.push("cliente_email = ?");
    valores.push(dados.clienteEmail ? normaliza(dados.clienteEmail) : null);
  }
  if (dados.saasoOrgId !== undefined) {
    campos.push("saaso_org_id = ?");
    valores.push(dados.saasoOrgId || null);
  }
  if (dados.saasoToken !== undefined) {
    campos.push("saaso_token = ?");
    valores.push(dados.saasoToken || null);
  }
  campos.push("atualizada_em = ?");
  valores.push(new Date().toISOString());
  valores.push(id);
  c.prepare(`UPDATE organizations SET ${campos.join(", ")} WHERE id = ?`).run(...(valores as never[]));
  c.close();
  // Quem funda a empresa entra como ADMIN dela (gerencia os funcionarios).
  if (dados.clienteEmail) vincularEmail(dados.clienteEmail, id, "admin");
  return orgPorId(id);
}

/**
 * Vincula o e-mail a UMA organização.
 *
 * ATENÇÃO (20/11/2026): antes o vínculo era 1 por PESSOA (`memberships.email`
 * era a chave primária) — criar a segunda organização APAGAVA silenciosamente o
 * vínculo com a primeira. Com plano valendo por número de organizações
 * (básico 1 · intermediário 3 · profissional 10 · avançado 25), isso é
 * impossível. A chave passou a ser (email, org_id): a mesma pessoa pode estar em
 * várias organizações, com UM papel em cada.
 */
export function vincularEmail(
  email: string,
  orgId: string,
  papel = "membro",
  /**
   * `undefined` = NÃO MEXER no cargo (é o caso de quem só está garantindo o
   * vínculo). `null` = LIMPAR. Texto = definir.
   *
   * 🔴 A diferença entre "não mandou" e "mandou vazio" tem de existir. A
   * primeira versão disto usava `COALESCE(excluded.cargo, memberships.cargo)`
   * para não apagar cargo por acidente — e com isso criar cargo virou uma porta
   * de mão única: NÃO DAVA MAIS PARA LIMPAR um cargo. Achado pela prova de ponta
   * a ponta em 02/12/2026, não por leitura de código.
   */
  cargo?: string | null,
): void {
  garantirColunaCargo();
  const c = db();
  const agora = new Date().toISOString();
  if (cargo === undefined) {
    c.prepare(
      `INSERT INTO memberships (email, org_id, papel, criada_em) VALUES (?, ?, ?, ?)
       ON CONFLICT(email, org_id) DO UPDATE SET papel = excluded.papel`,
    ).run(normaliza(email), orgId, papel, agora);
  } else {
    c.prepare(
      `INSERT INTO memberships (email, org_id, papel, cargo, criada_em) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(email, org_id) DO UPDATE SET
         papel = excluded.papel,
         cargo = excluded.cargo`,
    ).run(normaliza(email), orgId, papel, (cargo || "").trim().slice(0, 40) || null, agora);
  }
  c.close();
}

/**
 * Papel de um e-mail NA EMPRESA (organizacao): 'dono' (dono da plataforma),
 * 'admin' (dono da empresa — gerencia os funcionarios) ou 'membro' (funcionario).
 */
export function papelNaOrg(email: string, orgId?: string | null): string | null {
  const c = db();
  if (orgId) {
    const v = c
      .prepare("SELECT papel FROM memberships WHERE lower(email) = ? AND org_id = ?")
      .get(normaliza(email), orgId) as { papel: string } | undefined;
    c.close();
    return v?.papel ?? null;
  }
  // Sem organização explícita: vale o papel MAIS FORTE da pessoa (quem é admin
  // em alguma organização não pode ser tratado como visitante em nenhuma).
  const linhas = c
    .prepare("SELECT papel FROM memberships WHERE lower(email) = ?")
    .all(normaliza(email)) as { papel: string }[];
  c.close();
  const ordem = ["dono", "admin", "membro", "cliente"];
  for (const p of ordem) if (linhas.some((l) => l.papel === p)) return p;
  return linhas[0]?.papel ?? null;
}

/** Quem manda NA EMPRESA: o dono da plataforma ou o admin daquela organizacao. */
export function ehAdminDaOrg(conta: Conta): boolean {
  if (conta.ehDono) return true;
  const p = papelNaOrg(conta.email, conta.org?.id ?? null);
  return p === "admin" || p === "dono";
}

/** Organizacao a que o e-mail ja pertence (para nao "roubar" gente de outra empresa). */
export function orgDoEmail(email: string): string | null {
  const c = db();
  // Com o vínculo agora sendo (email, org), a resposta "de qual organização é"
  // precisa ser determinística: primeiro onde a pessoa ADMINISTRA, depois a mais
  // antiga. É o mesmo critério de `orgPorEmail`.
  const v = c
    .prepare(
      `SELECT org_id FROM memberships WHERE lower(email) = ?
       ORDER BY CASE papel WHEN 'dono' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, criada_em ASC
       LIMIT 1`,
    )
    .get(normaliza(email)) as { org_id: string } | undefined;
  c.close();
  return v?.org_id ?? null;
}

/** Tira o e-mail da empresa — so se ele for DESTA empresa. */
export function removerMembro(email: string, orgId: string): boolean {
  const c = db();
  const r = c
    .prepare("DELETE FROM memberships WHERE lower(email) = ? AND org_id = ?")
    .run(normaliza(email), orgId);
  c.close();
  return Number((r as { changes?: number }).changes ?? 0) > 0;
}

export function desvincularEmail(email: string): void {
  const c = db();
  c.prepare("DELETE FROM memberships WHERE lower(email) = ?").run(normaliza(email));
  c.close();
}

// ─── Sessao ───────────────────────────────────────────────────────
export async function contaDaRequisicao(req: NextRequest): Promise<Conta | null> {
  const doHeader = req.headers.get("authorization");
  const token =
    (doHeader?.startsWith("Bearer ") ? doHeader.slice(7) : null) ||
    req.cookies.get("token")?.value ||
    null;
  if (!token) return null;
  const payload = await verifyToken(token);
  if (!payload) return null;
  const user = getUserById(payload.userId) as
    | { id: number; name: string; email: string; role?: string }
    | null;
  if (!user) return null;
  const email = normaliza(user.email);
  // Qualquer identidade do dono vale (ver OWNER_EMAILS). O papel `owner` no
  // banco continua valendo como segunda porta.
  const ehDono = OWNER_EMAILS.includes(email) || user.role === "owner";
  // O dono tambem tem organizacao propria (a dele) — so atravessa as outras.
  return {
    id: user.id,
    nome: user.name,
    email,
    ehDono,
    org: orgPorEmail(email),
    orgs: orgsDoEmail(email),
  };
}

/**
 * A conta pelo ID, sem requisição — para quem só tem o número (as ferramentas
 * do chat recebem `userId`). Mesma régua de `ehDono` da `contaDaRequisicao`:
 * uma única definição de "quem é o dono", senão as duas divergem.
 */
export function contaPorId(userId: number): Conta | null {
  const user = getUserById(userId) as
    | { id: number; name: string; email: string; role?: string }
    | null;
  if (!user) return null;
  const email = normaliza(user.email);
  return {
    id: user.id,
    nome: user.name,
    email,
    ehDono: OWNER_EMAILS.includes(email) || user.role === "owner",
    org: orgPorEmail(email),
    orgs: orgsDoEmail(email),
  };
}

export async function exigirConta(
  req: NextRequest,
): Promise<{ ok: true; conta: Conta } | { ok: false; resposta: NextResponse }> {
  const conta = await contaDaRequisicao(req);
  if (!conta) {
    return { ok: false, resposta: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { ok: true, conta };
}

/** So o dono da plataforma: telas e rotas internas (Sistema, pipeline, config...). */
export async function exigirDono(
  req: NextRequest,
): Promise<{ ok: true; conta: Conta } | { ok: false; resposta: NextResponse }> {
  const r = await exigirConta(req);
  if (!r.ok) return r;
  if (!r.conta.ehDono) {
    return { ok: false, resposta: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return r;
}

/**
 * Credencial do CRM (MCP do Saaso) da organizacao da conta.
 * Sem vinculo => sem token => nada e consultado.
 */
export function credencialSaasoDaConta(conta: Conta): { orgId: string; token: string } | null {
  const org = conta.org;
  if (!org?.saaso_token) return null;
  return { orgId: org.saaso_org_id || org.slug, token: org.saaso_token };
}

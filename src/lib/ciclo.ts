/**
 * O ciclo do cliente — o relógio que anda entre um pagamento e o próximo.
 *
 * Por que existe (02/12/2026, pedido do dono): a tela de clientes mostrava plano e
 * `desde`, mas ninguém sabia QUANDO o plano acaba. Plano sem prazo é promessa sem
 * data. O ciclo é o registro que responde três perguntas: começou quando, dura
 * quanto, falta quanto.
 *
 * Onde mora: `data/auth.db`, tabela `ciclos_cliente`. Fica no app, não no plano de
 * controle, de propósito — plano e entitlement continuam sendo do plano de
 * controle; prazo de uso é registro operacional nosso, e mudar prazo não pode
 * exigir mexer no serviço que faz login do ecossistema inteiro.
 *
 * Regra do dono: cliente posto À MÃO nasce com 30 dias. Plano com duração própria
 * (60, 90, 365) usa a duração do plano.
 */
import { db } from "@/lib/auth";

/** Sem plano que diga outra coisa, o ciclo é de 30 dias. */
export const DIAS_PADRAO = 30;

/** Duração por plano conhecido. Chave em minúsculas, sem acento. */
const DIAS_POR_PLANO: Record<string, number> = {
  mensal: 30,
  mes: 30,
  bimestral: 60,
  bimestre: 60,
  trimestral: 90,
  trimestre: 90,
  semestral: 180,
  semestre: 180,
  anual: 365,
  ano: 365,
};

export type OrigemCiclo = "manual" | "renovacao" | "ajuste" | "pagamento";

export type Ciclo = {
  id: number;
  tenant_id: string;
  inicio: string; // ISO UTC
  dias: number;
  plan_id: string | null;
  origem: OrigemCiclo;
  criado_por: string | null;
  criado_em: string;
  observacao: string | null;
  /** Quando pedimos o meio de pagamento (só ciclo manual chega aqui). */
  pagamento_pedido_em: string | null;
  substituido_por: number | null;
};

export type EstadoCiclo = "em_curso" | "atencao" | "aguardando_pagamento" | "encerrado";

export type ContaDoCiclo = {
  ciclo: Ciclo;
  inicio: Date;
  fim: Date;
  dias: number;
  /** Dias corridos desde o início (fracionário). */
  decorrido: number;
  /** 0 a 100 — quanto do ciclo já passou. */
  pct: number;
  /** Dias inteiros que restam, para cima. 0 quando acabou. */
  restamDias: number;
  /** Horas que restam, para cima. 0 quando acabou. */
  restamHoras: number;
  estado: EstadoCiclo;
};

export function garantirTabelas(): void {
  const d = db();
  d.exec(`
    CREATE TABLE IF NOT EXISTS ciclos_cliente (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id TEXT NOT NULL,
      inicio TEXT NOT NULL,
      dias INTEGER NOT NULL,
      plan_id TEXT,
      origem TEXT NOT NULL DEFAULT 'manual',
      criado_por TEXT,
      criado_em TEXT NOT NULL,
      observacao TEXT,
      pagamento_pedido_em TEXT,
      substituido_por INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_ciclos_tenant ON ciclos_cliente (tenant_id, inicio);

    CREATE TABLE IF NOT EXISTS ciclos_avisos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ciclo_id INTEGER NOT NULL,
      tenant_id TEXT NOT NULL,
      marco TEXT NOT NULL,
      email TEXT NOT NULL,
      enviado_em TEXT NOT NULL,
      ok INTEGER NOT NULL DEFAULT 1,
      erro TEXT,
      UNIQUE (ciclo_id, marco, email)
    );
    CREATE INDEX IF NOT EXISTS idx_avisos_tenant ON ciclos_avisos (tenant_id, enviado_em);
  `);
}

/** Duração em dias a partir do id/nome do plano. Nome desconhecido = 30.
 *
 * Aceita três pistas, na ordem: nome de intervalo conhecido (`bimestral` → 60),
 * um número escrito no próprio id/nome (`mirai_60dias`, `plano-90-dias`), e o
 * padrão de 30. O dono cria o plano que quiser no catálogo — se ele escrever a
 * duração no nome, o ciclo obedece sem precisar de código novo.
 */
export function diasDoPlano(planId?: string | null): number {
  const bruto = String(planId || "").toLowerCase();
  for (const [chave, dias] of Object.entries(DIAS_POR_PLANO)) {
    if (bruto.includes(chave)) return dias;
  }
  const escrito = bruto.match(/(\d{1,3})\s*(d\b|dia|dias|day|days)/);
  if (escrito) {
    const n = Number(escrito[1]);
    if (Number.isFinite(n) && n > 0 && n <= 3650) return n;
  }
  return DIAS_PADRAO;
}

export function abrirCiclo(dados: {
  tenantId: string;
  dias?: number;
  planId?: string | null;
  origem?: OrigemCiclo;
  criadoPor?: string | null;
  inicio?: Date;
  observacao?: string | null;
}): Ciclo {
  garantirTabelas();
  const d = db();
  const inicio = (dados.inicio || new Date()).toISOString();
  const dias = Math.max(1, Math.round(dados.dias ?? diasDoPlano(dados.planId)));
  const criadoEm = new Date().toISOString();

  const anterior = d
    .prepare(`SELECT id FROM ciclos_cliente WHERE tenant_id = ? AND substituido_por IS NULL ORDER BY inicio DESC, id DESC LIMIT 1`)
    .get(dados.tenantId) as { id: number } | undefined;

  const info = d
    .prepare(
      `INSERT INTO ciclos_cliente (tenant_id, inicio, dias, plan_id, origem, criado_por, criado_em, observacao)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      dados.tenantId,
      inicio,
      dias,
      dados.planId ?? null,
      dados.origem ?? "manual",
      dados.criadoPor ?? null,
      criadoEm,
      dados.observacao ?? null,
    );

  const novoId = Number(info.lastInsertRowid);
  if (anterior?.id) {
    d.prepare(`UPDATE ciclos_cliente SET substituido_por = ? WHERE id = ?`).run(novoId, anterior.id);
  }
  return d.prepare(`SELECT * FROM ciclos_cliente WHERE id = ?`).get(novoId) as Ciclo;
}

/** O ciclo que vale agora: o mais recente que já começou e não foi substituído. */
export function cicloAtual(tenantId: string, agora = new Date()): Ciclo | null {
  if (!tenantId) return null;
  garantirTabelas();
  const d = db();
  const linha = d
    .prepare(
      `SELECT * FROM ciclos_cliente
        WHERE tenant_id = ? AND substituido_por IS NULL AND inicio <= ?
        ORDER BY inicio DESC, id DESC LIMIT 1`,
    )
    .get(tenantId, agora.toISOString()) as Ciclo | undefined;
  return linha ?? null;
}

export function historico(tenantId: string, limite = 12): Ciclo[] {
  garantirTabelas();
  const d = db();
  return d
    .prepare(`SELECT * FROM ciclos_cliente WHERE tenant_id = ? ORDER BY inicio DESC, id DESC LIMIT ?`)
    .all(tenantId, limite) as Ciclo[];
}

export function contaDe(c: Ciclo, agora = new Date()): ContaDoCiclo {
  const inicio = new Date(c.inicio);
  const fim = new Date(inicio.getTime() + c.dias * 86_400_000);
  const total = fim.getTime() - inicio.getTime();
  const passado = Math.min(Math.max(agora.getTime() - inicio.getTime(), 0), total);
  const pct = total > 0 ? (passado / total) * 100 : 100;
  const restanteMs = Math.max(fim.getTime() - agora.getTime(), 0);
  const restamDias = Math.ceil(restanteMs / 86_400_000);
  const restamHoras = Math.ceil(restanteMs / 3_600_000);

  let estado: EstadoCiclo = "em_curso";
  if (restanteMs <= 0) estado = c.origem === "manual" && !c.pagamento_pedido_em ? "aguardando_pagamento" : "encerrado";
  else if (restamDias <= 7) estado = "atencao";

  return {
    ciclo: c,
    inicio,
    fim,
    dias: c.dias,
    decorrido: passado / 86_400_000,
    pct: Math.round(pct * 10) / 10,
    restamDias,
    restamHoras,
    estado,
  };
}

export function marcarPagamentoPedido(cicloId: number): void {
  garantirTabelas();
  db()
    .prepare(`UPDATE ciclos_cliente SET pagamento_pedido_em = ? WHERE id = ? AND pagamento_pedido_em IS NULL`)
    .run(new Date().toISOString(), cicloId);
}

/** Quem já recebeu algum e-mail de ciclo neste marco? (evita repetir) */
export function avisoJaEnviado(cicloId: number, marco: string, email: string): boolean {
  garantirTabelas();
  const linha = db()
    .prepare(`SELECT id FROM ciclos_avisos WHERE ciclo_id = ? AND marco = ? AND email = ?`)
    .get(cicloId, marco, email.toLowerCase()) as { id: number } | undefined;
  return Boolean(linha);
}

export function registrarAviso(dados: {
  cicloId: number;
  tenantId: string;
  marco: string;
  email: string;
  ok: boolean;
  erro?: string;
}): void {
  garantirTabelas();
  db()
    .prepare(
      `INSERT OR REPLACE INTO ciclos_avisos (ciclo_id, tenant_id, marco, email, enviado_em, ok, erro)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      dados.cicloId,
      dados.tenantId,
      dados.marco,
      dados.email.toLowerCase(),
      new Date().toISOString(),
      dados.ok ? 1 : 0,
      dados.erro ?? null,
    );
}
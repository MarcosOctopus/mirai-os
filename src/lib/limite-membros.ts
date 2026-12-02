import { OWNER_EMAILS } from "./orgs";
import { planosDoProdutoMirai, usuariosDoControle, type LimiteOrganizacoes } from "./limite-organizacoes";

/**
 * QUANTOS MEMBROS O PLANO PERMITE (dono, 02/12/2026):
 * *"vamos colocar cada plano com número limitado de membros, começando no mais
 * baixo com 3 e ir subindo gradual até chegar a 50."*
 *
 * Escada: free 1 · básico 3 · intermediário 10 · profissional 25 · avançado 50.
 *
 * POR QUE ISTO EXISTE. O medidor de custo do ecossistema é por ESPAÇO
 * (`usage_events.tenant_id`), e a franquia de tokens TRAVA no teto. Então um
 * membro a mais não custa dinheiro: o que acontece é a franquia do dono acabar
 * mais rápido. O teto de membros não é proteção de margem, é previsibilidade:
 * sem ele, um Básico recebe o time inteiro e a IA do espaço seca no primeiro dia,
 * sem ninguém ter avisado a pessoa antes.
 *
 * A FONTE É O PLANO DE CONTROLE (`plans.limits.membros`), nunca uma tabela
 * inventada aqui — mesma régua do limite de organizações, inclusive no
 * comportamento: plano que pisca ou campo ausente = `null` = SEM TETO (falha
 * aberta). Derrubar a entrada de gente porque o controle não respondeu seria pior
 * do que um teto frouxo por alguns minutos.
 */

export type LimiteMembros = LimiteOrganizacoes;

/** Teto de membros do plano `mirai` de um e-mail (o de quem paga a organização). */
export async function limiteDeMembros(email: string): Promise<LimiteMembros> {
  const alvo = (email || "").trim().toLowerCase();
  const [planos, usuarios] = await Promise.all([planosDoProdutoMirai(), usuariosDoControle()]);
  const linha = usuarios.find((u) => u.email === alvo);
  const plano = planos.find((p) => p.plan_id === linha?.plan_id) ?? null;
  const bruto = plano?.limites?.membros;
  const total = typeof bruto === "number" && bruto >= 0 ? bruto : null;
  return { planId: plano?.plan_id ?? null, plano: plano?.nome ?? null, total };
}

/**
 * O teto que vale para UMA organização.
 *
 * A âncora é o DONO DA ORGANIZAÇÃO (`cliente_email`, quem a criou e paga), não
 * quem está clicando: um admin convidado não aumenta o teto da empresa usando o
 * plano dele.
 *
 * 🔴 A ISENÇÃO É DA ORGANIZAÇÃO, NÃO DE QUEM CLICA (corrigido 02/12/2026). A
 * primeira versão liberava o teto sempre que o DONO DA PLATAFORMA fosse quem
 * clicava — e isso deixava a empresa do CLIENTE sem teto nenhum quando ele mexia
 * nela. O dono não é medido nas organizações DELE; na do cliente, vale o plano do
 * cliente, que é quem paga. Sem plano declarado (ou dono da plataforma como
 * pagador), `total: null` = sem teto conhecido.
 */
export async function limiteDeMembrosDaOrg(org: {
  cliente_email: string | null;
} | null): Promise<LimiteMembros> {
  const dono = (org?.cliente_email || "").trim().toLowerCase();
  if (!dono || OWNER_EMAILS.includes(dono)) return { planId: null, plano: null, total: null };
  return limiteDeMembros(dono);
}

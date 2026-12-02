/**
 * Onde o cliente paga — a ponte entre o PLANO DO CICLO e o checkout que já existe.
 *
 * O link de pagamento NÃO mora aqui: a fonte única é `planos-do-os.ts` (o mesmo
 * link que a LP e o botão "Assinar" do app usam). Este arquivo só responde a
 * pergunta que faltava: dado o plano de um ciclo, para onde mando a pessoa pagar?
 *
 * Escrito em 02/12/2026, depois de eu ter duplicado os quatro links aqui — dois
 * lugares com o mesmo endereço de cobrança é como se descobre, meses depois, que
 * uma tela cobra num link e outra no link velho.
 *
 * ATENÇÃO: existe um link ANTIGO de cupom ainda ATIVO no gateway
 * (`mirai_basico|LINK50`, o básico pela metade). Ele não é usado por ninguém aqui.
 * Desativá-lo é decisão do dono, no painel do Asaas.
 *
 * Regra: plano sem link conhecido NÃO inventa endereço. A tela e o e-mail caem na
 * lista de planos, que é verdadeira.
 */
import { PLANOS_DO_OS, planoDoOs } from "@/lib/planos-do-os";

/** Duração do ciclo por plano. Os quatro planos vivos são mensais = 30 dias.
 *  Se o dono criar um plano de outra duração, escreva os dias no próprio id/nome
 *  (ex.: `mirai_60dias`) que `diasDoPlano` obedece — ou ajuste aqui. */
const DIAS_POR_PLANO: Record<string, number> = {
  mirai_basico: 30,
  mirai_intermediario: 30,
  mirai_profissional: 30,
  mirai_avancado: 30,
};

export type CheckoutDoPlano = {
  plan_id: string;
  nome: string;
  valor_reais: number;
  url: string;
  dias: number;
};

/** O checkout do plano de um ciclo, quando o plano é vendido pelo app. */
export function checkoutDoPlano(planId?: string | null): CheckoutDoPlano | null {
  const alvo = String(planId || "").trim().toLowerCase();
  if (!alvo) return null;
  const plano = planoDoOs(alvo);
  if (!plano?.link) return null;
  return {
    plan_id: plano.id,
    nome: plano.nome,
    valor_reais: plano.valorCentavos / 100,
    url: plano.link,
    dias: DIAS_POR_PLANO[plano.id] ?? 30,
  };
}

/** Todos os planos compráveis, para a tela que lista opções. */
export function planosCompraveis(): CheckoutDoPlano[] {
  return PLANOS_DO_OS.map((p) => ({
    plan_id: p.id,
    nome: p.nome,
    valor_reais: p.valorCentavos / 100,
    url: p.link,
    dias: DIAS_POR_PLANO[p.id] ?? 30,
  }));
}

/** Para onde mandar quem precisa pagar. Sem checkout do plano, a lista de planos. */
export function enderecoDePagamento(planId?: string | null): string {
  return checkoutDoPlano(planId)?.url || "/planos";
}
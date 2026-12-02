/**
 * Onde o cliente paga — o link de checkout de cada plano.
 *
 * Os planos já existem no plano de controle e os links já existem no Asaas
 * (`GET /v3/paymentLinks`, ciclo MONTHLY). O que faltava era o app saber QUAL link
 * corresponde a QUAL plano — sem isso, o fim do ciclo não tinha para onde mandar
 * quem quer continuar.
 *
 * Isto NÃO é segredo: link de pagamento é endereço público. Ainda assim ele mora no
 * servidor e só sai na resposta de quem está logado — não vai para bundle de página
 * pública nem para e-mail de quem não é cliente.
 *
 * Regra: `externalReference` do link é o `plan_id`. Um plano sem link (ou com link
 * desativado) NÃO inventa endereço — a tela manda para a lista de planos e diz que
 * aquele plano ainda não tem checkout.
 *
 * ATENÇÃO (medido 02/12/2026): existe um link ANTIGO de cupom ainda ATIVO no
 * gateway, `mirai_basico|LINK50`, vendendo o básico pela metade. Ele NÃO entra aqui.
 * Desativar esse link é decisão do dono, no painel do Asaas.
 */
export type PlanoCheckout = {
  plan_id: string;
  nome: string;
  valor_reais: number;
  url: string;
  intervalo: string;
  /** Dias de ciclo que este plano concede. */
  dias: number;
  ativo: boolean;
};

export const CHECKOUTS: PlanoCheckout[] = [
  {
    plan_id: "mirai_basico",
    nome: "Básico",
    valor_reais: 49.9,
    url: "https://www.asaas.com/000/c/jyms6hbwp6zvi1vp",
    intervalo: "mensal",
    dias: 30,
    ativo: true,
  },
  {
    plan_id: "mirai_intermediario",
    nome: "Intermediário",
    valor_reais: 99.9,
    url: "https://www.asaas.com/000/c/8qgb2i05elsthyjb",
    intervalo: "mensal",
    dias: 30,
    ativo: true,
  },
  {
    plan_id: "mirai_profissional",
    nome: "Profissional",
    valor_reais: 250,
    url: "https://www.asaas.com/000/c/nq18pw49mq2rno4x",
    intervalo: "mensal",
    dias: 30,
    ativo: true,
  },
  {
    plan_id: "mirai_avancado",
    nome: "Avançado",
    valor_reais: 500,
    url: "https://www.asaas.com/000/c/jbnrnzq7r204n0jm",
    intervalo: "mensal",
    dias: 30,
    ativo: true,
  },
];

/** O checkout de um plano, quando existir e estiver ativo. */
export function checkoutDoPlano(planId?: string | null): PlanoCheckout | null {
  const alvo = String(planId || "").trim().toLowerCase();
  if (!alvo) return null;
  const achado = CHECKOUTS.find((p) => p.plan_id === alvo && p.ativo);
  return achado || null;
}

/** Dias de ciclo que o plano concede; 30 quando o plano não é conhecido aqui. */
export function diasDoPlanoConhecido(planId?: string | null): number {
  return checkoutDoPlano(planId)?.dias || 30;
}

/** Para onde mandar quem precisa pagar. Sem checkout do plano, a lista de planos. */
export function enderecoDePagamento(planId?: string | null): string {
  return checkoutDoPlano(planId)?.url || "/planos";
}
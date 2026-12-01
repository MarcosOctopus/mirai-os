/**
 * A PORTEIRA DE PLANO DO PRODUTO INTEIRO.
 *
 * Dono, 24/11/2026: *"todos os planos o cara só consiga usar qualquer coisa
 * depois que ele pagar"*. Antes disto o único lugar que olhava plano era o
 * Arquiteto: qualquer conta criada usava chat, acervo e projetos de graça.
 *
 * A RÉGUA (escolhida pelo dono no mesmo dia): bloqueia quem NÃO tem plano
 * nenhum do OS. Quem já tem plano concedido — pago ou dado à mão pelo dono —
 * continua entrando. Ou seja, o que libera é a CAPACIDADE, e capacidade só
 * existe em plano do produto `mirai` (o `free` e planos de outro produto, como
 * `saaso_incluso`, não têm nenhuma).
 *
 * POR QUE CAPACIDADE E NÃO "assinatura paga": quem concede plano à mão hoje é o
 * dono, pela tela de admin; exigir assinatura do Asaas derrubaria as contas que
 * ele já liberou. A cobrança liga a capacidade — ela nunca é a régua em si.
 *
 * FALHA ABERTA SÓ QUANDO NÃO DÁ PARA PERGUNTAR: se o plano de controle estiver
 * fora, negar trancaria quem PAGA (e o dono) por um tropeço de rede. Um
 * aproveitador não consegue derrubar o serviço para se liberar; uma cliente
 * pagante trancada fora, sim, é dano. Então: indisponível → passa, com registro.
 * Ausência de plano (que é uma resposta de verdade) → nega.
 */
import type { Conta } from "@/lib/orgs";
import { lerVinculo } from "@/lib/vinculo-conta-mirai";
import { capacidadesDoTenant, chamarPlanoDeControle } from "@/lib/plano-controle";

/**
 * SEM VÍNCULO GRAVADO, PERGUNTA PELO E-MAIL.
 *
 * Medido em 24/11/2026: 13 contas no app, 11 com o vínculo gravado e 2 sem
 * (`platform_config.mirai`). As duas sem vínculo também não têm plano nenhum no
 * plano de controle — então fechar está certo para elas. Mas a regra do dono é
 * não derrubar quem TEM plano, e vínculo local é coisa que pode falhar de ser
 * criada (o cadastro segue funcionando quando o plano de controle pisca). Por
 * isso: antes de fechar por falta de vínculo, pergunta pelo e-mail. Achou plano
 * do produto `mirai`? Usa aquele tenant. Não achou? Aí sim é conta sem plano.
 */
export async function tenantPorEmail(email: string): Promise<string | null> {
  if (!email) return null;
  const alvo = email.trim().toLowerCase();
  try {
    const r = await chamarPlanoDeControle("/v1/admin/usuarios", { method: "GET" });
    if (r.status === 200) {
      const lista = (((r.corpo as { usuarios?: unknown[] })?.usuarios || []) as Array<
        Record<string, unknown>
      >);
      const achado = lista.find(
        (u) =>
          String(u.email || "").toLowerCase() === alvo &&
          (!u.product_id || String(u.product_id) === "mirai"),
      );
      const tid = achado && (achado.tenant_id || achado.tenant);
      if (typeof tid === "string" && tid) return tid;
    }

    /* ── O CONVIDADO QUE AINDA NÃO TEM CONTA (01/12/2026) ──────────────────
     *
     * Dono: *"quero selecionar o plano dele pra quando ele entrar não aparecer
     * mais a página de planos, já que selecionei um plano"*.
     *
     * O plano estava lá, certo e ativo — e mesmo assim a pessoa caía na tabela
     * de preços. Motivo: `/v1/admin/usuarios` só lista quem JÁ TEM CONTA. O
     * cliente que o dono acabou de adicionar ainda não tem — a conta dele nasce
     * no primeiro acesso. Então a busca não achava ninguém e o app concluía
     * "esta conta não tem plano", fechando o acesso de quem o dono já liberou.
     *
     * A verdade sobre convidado mora na ORGANIZAÇÃO, no campo `convite_email`
     * (é ele que a tela de clientes mostra: "convite para <e-mail>"). Então,
     * quando a lista de usuários não resolver, procura aqui — mesma régua:
     * produto `mirai` e o e-mail batendo exatamente.
     *
     * Se houver mais de uma organização para o mesmo e-mail (o dono adicionou o
     * cliente mais de uma vez, e cada tentativa cria uma), PREFERE a que tem
     * plano: é a que o dono escolheu e enxergou na tela.
     */
    const ro = await chamarPlanoDeControle("/v1/admin/organizacoes", { method: "GET" });
    if (ro.status !== 200) return null;
    const orgs = (((ro.corpo as { organizacoes?: unknown[] })?.organizacoes || []) as Array<
      Record<string, unknown>
    >).filter(
      (o) =>
        String(o.convite_email || "").toLowerCase() === alvo &&
        (!o.product_id || String(o.product_id) === "mirai"),
    );
    const comPlano = orgs.find((o) => String(o.plan_id || "").trim());
    const tid = (comPlano || orgs[0])?.tenant_id;
    return typeof tid === "string" && tid ? tid : null;
  } catch {
    return null;
  }
}

export type MotivoPlano =
  | "dono"                  // dono da plataforma: entra sempre
  | "plano"                 // tem plano do OS (pago ou concedido à mão)
  | "sem_plano"             // resposta de verdade: não tem capacidade nenhuma
  | "sem_vinculo"           // conta sem vínculo no plano de controle (= sem plano)
  | "controle_indisponivel"; // não deu para perguntar -> passa, com registro

export type DecisaoPlano = {
  permitido: boolean;
  motivo: MotivoPlano;
  /** capacidades efetivas, quando deu para ler. */
  capacidades?: string[];
  detalhe?: string;
};

/** O que caracteriza "tem plano do OS": a capacidade de conversa do produto,
 *  ou qualquer capacidade nossa. Plano de outro produto não libera o OS. */
export function capacidadesLiberam(capacidades: string[]): boolean {
  return (
    capacidades.includes("ai.chat") ||
    capacidades.some((c) => c.startsWith("mirai."))
  );
}

/** Cache curto por organização: a porteira roda em toda abertura de tela e não
 *  pode virar uma enxurrada de chamadas ao plano de controle. */
const CACHE_MS = 60_000;
const cache = new Map<string, { em: number; d: DecisaoPlano }>();

function doCache(tenantId: string): DecisaoPlano | null {
  const c = cache.get(tenantId);
  if (!c) return null;
  if (Date.now() - c.em > CACHE_MS) {
    cache.delete(tenantId);
    return null;
  }
  return c.d;
}

/** Decide se ESTA conta pode usar o produto. Nunca lança. */
export async function decidirAcessoPlano(conta: Conta): Promise<DecisaoPlano> {
  if (conta.ehDono) return { permitido: true, motivo: "dono" };

  let tenantId = lerVinculo(conta.id)?.tenant_id || "";
  if (!tenantId) {
    // O vínculo local é conveniência; a verdade está no plano de controle.
    tenantId = (await tenantPorEmail(conta.email)) || "";
  }
  if (!tenantId) {
    // Resposta de verdade: esta conta não tem plano nenhum do OS. Fecha.
    return {
      permitido: false,
      motivo: "sem_vinculo",
      detalhe: "conta sem vínculo e sem plano no plano de controle",
    };
  }

  const guardado = doCache(tenantId);
  if (guardado) return guardado;

  try {
    const r = await capacidadesDoTenant(tenantId);
    if (!r.ok) {
      /* DUAS COISAS DIFERENTES caem aqui e não podem ter o mesmo destino:
         (a) o plano de controle RESPONDEU que esta organização não existe — é
             resposta de verdade, não falha: a conta não tem plano. Fecha.
         (b) o plano de controle não respondeu (rede/status) — não é ausência de
             plano; quem paga não pode ficar fora por um tropeço de rede. Passa,
             com registro. */
      const semOrganizacao = /não encontrada|sem organiza/i.test(r.erro || "");
      if (!semOrganizacao) {
        console.warn("[plano] plano de controle indisponível:", r.erro);
        return { permitido: true, motivo: "controle_indisponivel", detalhe: r.erro };
      }
      const fechado: DecisaoPlano = {
        permitido: false,
        motivo: "sem_plano",
        detalhe: r.erro,
      };
      cache.set(tenantId, { em: Date.now(), d: fechado });
      return fechado;
    }
    const libera = capacidadesLiberam(r.capacidades);
    const d: DecisaoPlano = {
      permitido: libera,
      motivo: libera ? "plano" : "sem_plano",
      capacidades: r.capacidades,
    };
    cache.set(tenantId, { em: Date.now(), d });
    return d;
  } catch (e) {
    console.warn(
      "[plano] falha ao consultar o plano de controle:",
      e instanceof Error ? e.message : e,
    );
    return {
      permitido: true,
      motivo: "controle_indisponivel",
      detalhe: e instanceof Error ? e.message : "falha ao consultar",
    };
  }
}

/**
 * AS CAPACIDADES EFETIVAS DA CONTA — uma porta só, com cache.
 *
 * É o que a porteira POR FERRAMENTA usa (`@/lib/porteira-ferramenta`): o painel
 * marca o que cada plano entrega e a rota obedece. Devolve `null` quando não deu
 * para perguntar (aí quem decide é quem chamou — para ferramenta de uso, passa).
 */
export async function capacidadesDaConta(conta: Conta): Promise<string[] | null> {
  let tenantId = lerVinculo(conta.id)?.tenant_id || "";
  if (!tenantId) tenantId = (await tenantPorEmail(conta.email)) || "";
  if (!tenantId) return []; // resposta de verdade: conta sem plano
  const guardado = doCache(tenantId);
  if (guardado?.capacidades) return guardado.capacidades;
  try {
    const r = await capacidadesDoTenant(tenantId);
    if (!r.ok) {
      const semOrganizacao = /não encontrada|sem organiza/i.test(r.erro || "");
      if (semOrganizacao) return [];
      console.warn("[plano] capacidades indisponíveis:", r.erro);
      return null;
    }
    return r.capacidades;
  } catch (e) {
    console.warn("[plano] falha ao ler capacidades:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Texto curto para a tela, sem jargão. */
export function recadoDoBloqueio(motivo: MotivoPlano): string {
  switch (motivo) {
    case "sem_vinculo":
      return "Sua conta ainda não tem plano ativo. Escolha um plano para liberar o MIRAI OS.";
    case "sem_plano":
      return "Seu plano atual não inclui o MIRAI OS. Escolha um plano para liberar o acesso.";
    default:
      return "Escolha um plano para usar o MIRAI OS.";
  }
}

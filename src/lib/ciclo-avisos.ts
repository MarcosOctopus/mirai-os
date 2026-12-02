/**
 * Avisos do ciclo — a régua que avisa antes do fim.
 *
 * Pedido do dono (02/12/2026): "a régua de nutrição tem que ir avisando". A régua
 * existente é de ONBOARDING (5 passos desde o cadastro) e não sabe de prazo. Esta é
 * a régua do CICLO: avisa quando faltam 7, 3 e 1 dia, e avisa no dia em que acabou
 * — que é quando pedimos o meio de pagamento.
 *
 * Regras herdadas da régua de nutrição, de propósito:
 *   · só segunda a sexta, 9h às 18h de São Paulo;
 *   · no máximo UM e-mail por pessoa por dia (as duas réguas somam);
 *   · quem já recebeu aquele marco naquele ciclo não recebe de novo (UNIQUE no banco).
 *
 * Nada aqui bloqueia nada: aviso é aviso. Quem bloqueia é a política do plano, e ela
 * não mora neste arquivo.
 */
import { enviarEmail, correioConfigurado } from "@/lib/email";
import { db } from "@/lib/auth";
import { contaDe, cicloAtual, garantirTabelas, registrarAviso, avisoJaEnviado, type ContaDoCiclo } from "@/lib/ciclo";
import { checkoutDoPlano } from "@/lib/planos-checkout";

const APP = (process.env.APP_URL || "https://app.miraiassistant.com").replace(/\/+$/, "");

const MARCA = "#FF751F";
const TEXTO = "#F5F5F7";
const CORPO = "#9A9AA2";
const FUNDO = "#000000";
const CARTAO = "#0D0D0F";
const BORDA = "#26262A";
const FRACO = "#6B6B72";

export type Marco = "d7" | "d3" | "d1" | "d0";

export const MARCOS: Record<Marco, { assunto: string; titulo: string; paragrafos: string[]; botao: string }> = {
  d7: {
    assunto: "Seu ciclo termina em 7 dias",
    titulo: "Faltam 7 dias",
    paragrafos: [
      "Seu período de uso está chegando ao fim. Nada muda agora: você segue com tudo funcionando.",
      "Se quiser continuar sem interrupção, é só deixar o meio de pagamento cadastrado. A renovação passa a ser automática e você não precisa lembrar de nada.",
    ],
    botao: "Ver meu ciclo",
  },
  d3: {
    assunto: "Faltam 3 dias para o fim do seu ciclo",
    titulo: "Faltam 3 dias",
    paragrafos: [
      "Seu ciclo termina nesta semana. O que você construiu continua aqui, no seu acervo.",
      "Cadastrando o pagamento agora, a virada é sem intervalo: o plano segue ligado no dia seguinte ao fim.",
    ],
    botao: "Cadastrar pagamento",
  },
  d1: {
    assunto: "Seu ciclo termina amanhã",
    titulo: "Termina amanhã",
    paragrafos: [
      "Amanhã é o último dia deste ciclo. Sem meio de pagamento cadastrado, o período não renova sozinho.",
      "Leva menos de dois minutos. Depois disso, a renovação passa a acontecer sem você pensar nisso.",
    ],
    botao: "Cadastrar pagamento",
  },
  d0: {
    assunto: "Seu ciclo terminou — vamos renovar?",
    titulo: "Ciclo encerrado",
    paragrafos: [
      "Seu ciclo de uso terminou hoje. Seu acervo e seus dados continuam intactos.",
      "Para seguir de onde parou, cadastre o meio de pagamento: a renovação é automática a partir do próximo ciclo.",
    ],
    botao: "Renovar agora",
  },
};

function htmlDoAviso(marco: Marco, email: string, conta: ContaDoCiclo): string {
  const m = MARCOS[marco];
  const fim = conta.fim.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
  const plano = checkoutDoPlano(conta.ciclo.plan_id);
  // O botão leva ao checkout do PLANO do ciclo. Só cai na lista de planos quando
  // aquele plano não tem link — nunca se inventa endereço de pagamento.
  const link = plano ? plano.url : `${APP}/planos`;
  const linhaDoPlano = plano
    ? `Plano ${plano.nome} · R$ ${plano.valor_reais.toFixed(2).replace(".", ",")} por ${plano.dias} dias`
    : "";
  const saida = `${APP}/descadastrar?e=${encodeURIComponent(email)}`;

  const paragrafos = m.paragrafos
    .map(
      (p, i) =>
        `<p style="margin:0 0 14px;font-size:${i === 0 ? "16.5px" : "15.5px"};line-height:1.65;color:${
          i === 0 ? "#B8B8BE" : CORPO
        };font-family:Poppins,Arial,sans-serif;">${p}</p>`,
    )
    .join("");

  return `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:0;background:${FUNDO};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${FUNDO};">
   <tr><td align="center" style="padding:36px 16px;">
    <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;">
     <tr><td style="padding-bottom:22px;">
       <span style="font-family:Poppins,Arial,sans-serif;font-size:15px;font-weight:600;color:${TEXTO};letter-spacing:.02em;">Mirai</span>
     </td></tr>
     <tr><td style="background:${CARTAO};border:1px solid ${BORDA};border-radius:22px;padding:30px 28px;">
      <p style="margin:0 0 8px;font-family:Poppins,Arial,sans-serif;font-size:10px;letter-spacing:.18em;text-transform:uppercase;color:${FRACO};">ciclo · ${fim}</p>
      <h1 style="margin:0 0 18px;font-family:Poppins,Arial,sans-serif;font-size:23px;line-height:1.25;font-weight:600;color:${TEXTO};">${m.titulo}</h1>
      ${paragrafos}
      <p style="margin:24px 0 0;">
        <a href="${link}" style="display:inline-block;background:${MARCA};color:#0A0A0B;text-decoration:none;font-family:Poppins,Arial,sans-serif;font-weight:600;font-size:14px;padding:13px 22px;border-radius:12px;">${m.botao}</a>
      </p>
      ${
        linhaDoPlano
          ? `<p style="margin:12px 0 0;font-family:Poppins,Arial,sans-serif;font-size:12.5px;color:${CORPO};">${linhaDoPlano}</p>`
          : ""
      }
      <p style="margin:22px 0 0;font-family:Poppins,Arial,sans-serif;font-size:12px;line-height:1.6;color:${FRACO};">
        Você recebeu este e-mail porque tem uma conta no Mirai. O ciclo é seu: ${conta.dias} dias, começou em ${conta.inicio.toLocaleDateString("pt-BR")}.
      </p>
    </td></tr>
    <tr><td style="padding-top:18px;font-family:Poppins,Arial,sans-serif;font-size:11px;color:${FRACO};">
      <a href="${saida}" style="color:${FRACO};text-decoration:underline;">Não quero mais receber avisos</a>
    </td></tr>
   </table>
  </td></tr>
  </table></body></html>`;
}

function textoDoAviso(marco: Marco, conta: ContaDoCiclo): string {
  const m = MARCOS[marco];
  return [
    m.titulo,
    "",
    ...m.paragrafos,
    "",
    `Ciclo: ${conta.dias} dias, começou em ${conta.inicio.toLocaleDateString("pt-BR")} e termina em ${conta.fim.toLocaleDateString("pt-BR")}.`,
    `${APP}/dashboard`,
  ].join("\n");
}

/** Qual marco está devido agora para este ciclo (ou nenhum). */
export function marcoDevido(conta: ContaDoCiclo): Marco | null {
  if (conta.restamDias <= 0) return "d0";
  if (conta.restamDias <= 1) return "d1";
  if (conta.restamDias <= 3) return "d3";
  if (conta.restamDias <= 7) return "d7";
  return null;
}

/** O e-mail de quem responde pela organização: o dono do espaço.
 *
 * A chave do ciclo é o tenant do PLANO DE CONTROLE (`tnt_...`), que não existe em
 * nenhuma coluna própria deste banco: ele vive dentro de `users.platform_config`
 * (JSON). A primeira versão procurava por `organizations.slug` e `users.tenant_id`,
 * que são outras chaves — resultado: todo aviso era pulado por "sem e-mail".
 */
function emailDoTenant(tenantId: string): string | null {
  try {
    const d = db();

    // 1. o vínculo da conta guarda o tenant do plano de controle no JSON
    const porVinculo = d
      .prepare(
        `SELECT email FROM users
          WHERE platform_config LIKE ? AND email IS NOT NULL AND email <> ''
          ORDER BY (role = 'owner') DESC, id ASC LIMIT 1`,
      )
      .get(`%"tenant_id":"${tenantId}"%`) as { email?: string } | undefined;
    if (porVinculo?.email) return porVinculo.email;

    // 2. tolerância a JSON com espaço depois dos dois-pontos
    const porVinculoEspaco = d
      .prepare(
        `SELECT email FROM users
          WHERE platform_config LIKE ? AND email IS NOT NULL AND email <> ''
          ORDER BY (role = 'owner') DESC, id ASC LIMIT 1`,
      )
      .get(`%"tenant_id": "${tenantId}"%`) as { email?: string } | undefined;
    if (porVinculoEspaco?.email) return porVinculoEspaco.email;

    // 3. chaves antigas, quando o tenant coincidia com o slug ou com o id do usuário
    const porCliente = d
      .prepare(`SELECT cliente_email FROM organizations WHERE slug = ? LIMIT 1`)
      .get(tenantId) as { cliente_email?: string } | undefined;
    if (porCliente?.cliente_email) return porCliente.cliente_email;

    const porTenant = d
      .prepare(`SELECT email FROM users WHERE tenant_id = ? ORDER BY (role = 'owner') DESC, id ASC LIMIT 1`)
      .get(tenantId) as { email?: string } | undefined;
    return porTenant?.email || null;
  } catch {
    return null;
  }
}

/** Já saiu algum e-mail para esta pessoa hoje? (as duas réguas somam) */
function jaRecebeuHoje(email: string, hojeISO: string): boolean {
  try {
    const d = db();
    const dia = hojeISO.slice(0, 10);
    const a = d
      .prepare(`SELECT 1 FROM nutricao_envios WHERE email = ? AND enviado_em LIKE ? LIMIT 1`)
      .get(email, `${dia}%`);
    if (a) return true;
    const b = d
      .prepare(`SELECT 1 FROM ciclos_avisos WHERE email = ? AND enviado_em LIKE ? AND ok = 1 LIMIT 1`)
      .get(email.toLowerCase(), `${dia}%`);
    return Boolean(b);
  } catch {
    return false;
  }
}

export type ResultadoAvisos = {
  ok: boolean;
  janela: string;
  correio: boolean;
  ciclos: number;
  enviados: { tenant: string; email: string; marco: Marco }[];
  pulados: { tenant: string; motivo: string }[];
};

export async function rodarAvisosDoCiclo(opcoes: { forcar?: boolean; teste?: string } = {}): Promise<ResultadoAvisos> {
  garantirTabelas();
  const { dentroDaJanela } = await import("@/lib/nutricao");
  const agora = new Date();
  const janela = dentroDaJanela(agora);
  const base: ResultadoAvisos = {
    ok: true,
    janela: janela.pode ? "aberta" : `fechada (${janela.porque})`,
    correio: correioConfigurado(),
    ciclos: 0,
    enviados: [],
    pulados: [],
  };

  if (!opcoes.teste && !janela.pode && !opcoes.forcar) {
    return { ...base, pulados: [{ tenant: "*", motivo: "fora da janela de envio" }] };
  }

  // Tenants com ciclo aberto. Se `teste` for um endereço, ele recebe o aviso que
  // estiver devido em QUALQUER ciclo — é o pulso de prova, não inscreve ninguém.
  const tenants = new Set<string>();
  if (opcoes.teste) {
    for (const t of (db().prepare(`SELECT DISTINCT tenant_id FROM ciclos_cliente`).all() as { tenant_id: string }[])) {
      tenants.add(t.tenant_id);
    }
  } else {
    for (const t of (db().prepare(`SELECT DISTINCT tenant_id FROM ciclos_cliente`).all() as { tenant_id: string }[])) {
      tenants.add(t.tenant_id);
    }
  }
  base.ciclos = tenants.size;

  for (const tenantId of tenants) {
    const ciclo = cicloAtual(tenantId, agora);
    if (!ciclo) continue;
    const conta = contaDe(ciclo, agora);
    const marco = marcoDevido(conta);
    if (!marco) continue;

    const email = opcoes.teste || emailDoTenant(tenantId);
    if (!email) {
      base.pulados.push({ tenant: tenantId, motivo: "sem e-mail responsável" });
      continue;
    }
    if (!opcoes.teste && avisoJaEnviado(ciclo.id, marco, email)) continue;
    if (!opcoes.teste && jaRecebeuHoje(email, agora.toISOString())) {
      base.pulados.push({ tenant: tenantId, motivo: "já recebeu e-mail hoje" });
      continue;
    }
    if (!base.correio) {
      base.pulados.push({ tenant: tenantId, motivo: "correio não configurado" });
      continue;
    }

    const m = MARCOS[marco];
    const r = await enviarEmail({
      para: email,
      assunto: m.assunto,
      html: htmlDoAviso(marco, email, conta),
      texto: textoDoAviso(marco, conta),
    });

    if (!opcoes.teste) registrarAviso({ cicloId: ciclo.id, tenantId, marco, email, ok: r.ok, erro: r.ok ? undefined : r.erro });

    // O id do provedor é o que permite responder "chegou?" depois. Sem ele, um envio
    // de prova não deixa rastro e a única resposta possível é "acho que saiu".
    console.log(
      JSON.stringify({
        evento: "ciclo.enviado",
        hora: new Date().toISOString(),
        tenant: tenantId,
        email,
        marco,
        prova: Boolean(opcoes.teste),
        ok: r.ok,
        resend_id: r.ok ? r.id : null,
        erro: r.ok ? null : r.erro,
      }),
    );

    if (r.ok) base.enviados.push({ tenant: tenantId, email, marco });
    else base.pulados.push({ tenant: tenantId, motivo: `envio falhou: ${r.erro}` });
  }

  return base;
}
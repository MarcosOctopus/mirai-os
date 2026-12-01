/**
 * A REGRA DE NUTRIÇÃO — a sequência de e-mails de quem entra no MIRAI OS.
 *
 * Dono, 01/12/2026: *"fazer a regra de nutrição"*. É isto: uma sequência curta,
 * com prazo, que para sozinha. Não é newsletter (essa é o Mapa Paper) e não é
 * disparo em massa: é acompanhamento de quem foi convidado.
 *
 * ─── A RÉGUA ───────────────────────────────────────────────────────────────
 *
 *   0. Na hora    — "seu acesso está de pé" (o que é, como entrar)
 *   1. +1 dia     — primeiros passos (ligar o OS no Claude/ChatGPT)
 *   2. +3 dias    — a Arca: a memória que não se perde
 *   3. +7 dias    — o que dá para automatizar
 *   4. +14 dias   — como está sendo (e a porta para falar com gente)
 *
 * Depois do 5º, a pessoa sai da régua sozinha (status `concluido`). NADA de
 * sequência infinita: quem recebe cinco e-mails úteis confia; quem recebe vinte
 * marca como spam e derruba o domínio para todo mundo.
 *
 * ─── QUANDO NÃO SE MANDA ───────────────────────────────────────────────────
 *
 *   · quem pediu para parar (`descadastrou`)
 *   · quem já parou por outro motivo (virou cliente pagante, pediu pausa)
 *   · quem já recebeu ALGUMA coisa hoje (nunca dois no mesmo dia)
 *   · fora da janela: segunda a sexta, 9h às 18h de São Paulo. E-mail de
 *     madrugada e de domingo parece robô e queima o remetente.
 *
 * ─── O ESTADO MORA NO BANCO DO APP ─────────────────────────────────────────
 *
 * Duas tabelas em `data/auth.db` (`nutricao` e `nutricao_envios`), criadas na
 * primeira chamada. Guardar o ENVIO é o que permite responder "o que o Daniel
 * recebeu?" sem depender do painel do Resend.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/auth";
import { enviarEmail, correioConfigurado, remetentePadrao } from "@/lib/email";

const APP = (process.env.APP_URL || "https://app.miraiassistant.com").replace(/\/+$/, "");

/** Assinatura dos links de saída (descadastro). Não é senha; é só para o link não
 *  poder ser forjado para outra pessoa. */
function segredoLinks(): string {
  return (process.env.MIRAI_LINK_SECRET || process.env.JWT_SECRET || "mirai-nutricao").trim();
}

export function tokenDescadastro(email: string): string {
  return createHmac("sha256", segredoLinks()).update(email.trim().toLowerCase()).digest("hex").slice(0, 24);
}

export function confereToken(email: string, token: string): boolean {
  const esperado = tokenDescadastro(email);
  const a = Buffer.from(esperado);
  const b = Buffer.from(String(token || ""));
  return a.length === b.length && timingSafeEqual(a, b);
}

// ─── A SEQUÊNCIA ────────────────────────────────────────────────────────────

export type Passo = {
  id: number;
  /** dias corridos desde a inscrição para este passo poder sair */
  aposDias: number;
  assunto: string;
  chamada: string;      // pré-cabeçalho (aparece no preview da caixa de entrada)
  titulo: string;
  paragrafos: string[];
  cta?: { rotulo: string; url: string };
  /** linha fina no fim, quando o passo não tem botão */
  nota?: string;
};

export const PASSOS: Passo[] = [
  {
    id: 0,
    aposDias: 0,
    assunto: "Sua Arca está pronta",
    chamada: "Sua conta foi criada. Entre com este e-mail para acessar a sua Arca.",
    titulo: "Sua Arca está pronta.",
    paragrafos: [
      "Sua conta no MIRAI OS foi criada. A Arca é onde o que você conversa, decide e produz fica guardado, e volta quando você precisa.",
      "Troque de modelo. Continue de onde parou.",
    ],
    cta: { rotulo: "Entrar no MIRAI OS", url: `${APP}/login` },
    // O bloco "Acesso" (que já vem no desenho) explica como entrar; nota própria
    // aqui seria repetir a mesma coisa duas vezes no mesmo e-mail.
  },
  {
    id: 1,
    aposDias: 1,
    assunto: "Ligando o MIRAI OS no Claude ou no ChatGPT",
    chamada: "Cinco minutos e ele passa a ter a sua memória.",
    titulo: "Primeiros passos",
    paragrafos: [
      "O jeito mais rápido de sentir a diferença: ligar o MIRAI OS no assistente que você já usa. Aí ele deixa de começar do zero em cada conversa.",
      "Na tela de Primeiros passos está o caminho, com o endereço e o token para colar. Vale fazer uma vez e esquecer que existe.",
      "Se travar em algum ponto, responda este e-mail. Ele cai na minha caixa, não em um robô.",
    ],
    cta: { rotulo: "Ver os primeiros passos", url: `${APP}/boas-vindas` },
  },
  {
    id: 2,
    aposDias: 3,
    assunto: "A memória que não se perde",
    chamada: "O que a Arca guarda por você.",
    titulo: "A Arca",
    paragrafos: [
      "Pense na última vez que você explicou a mesma coisa duas vezes para uma ferramenta. A Arca existe para acabar com isso.",
      "Ela guarda o que você escreve, organiza por assunto e devolve o contexto certo na hora certa. Quanto mais você usa, mais afiada fica.",
      "Tudo fica no seu espaço. O que é seu continua sendo seu.",
    ],
    cta: { rotulo: "Abrir a Arca", url: `${APP}/dashboard/arca` },
  },
  {
    id: 3,
    aposDias: 7,
    assunto: "Três coisas que dá para automatizar esta semana",
    chamada: "Tarefas repetitivas que param de custar o seu tempo.",
    titulo: "O que dá para automatizar",
    paragrafos: [
      "A parte chata do trabalho costuma ser sempre a mesma: procurar o que já foi decidido, resumir o que chegou, avisar quem precisa saber.",
      "Três começos que dão resultado rápido: reunir o que já foi conversado sobre um cliente antes de falar com ele; transformar uma conversa longa em nota organizada; e manter o que muda toda semana atualizado sem você reescrever.",
      "Me diga qual dessas três dói mais no seu dia que eu monto a primeira com você.",
    ],
    cta: { rotulo: "Começar pela Arca", url: `${APP}/dashboard/arca` },
  },
  {
    id: 4,
    aposDias: 14,
    assunto: "Como está sendo?",
    chamada: "Duas semanas. Quero saber o que funcionou e o que não.",
    titulo: "Como está sendo?",
    paragrafos: [
      "Passaram duas semanas desde que a sua conta foi criada. Esse é o momento em que eu mais aprendo com quem usa.",
      "Uma pergunta só: o que está na sua frente hoje que o MIRAI OS ainda não resolveu?",
      "Responda este e-mail com a sua resposta. É leitura minha, e cada resposta dessas já mudou alguma coisa aqui dentro.",
    ],
    nota: "Este é o último e-mail da sequência. Depois dele eu não volto a escrever sem você pedir.",
  },
];

/** Prazo total da régua (para marcar quem concluiu). */
export const ULTIMO_PASSO = PASSOS[PASSOS.length - 1];

// ─── TABELAS ────────────────────────────────────────────────────────────────

function garantirTabelas(d: ReturnType<typeof db>) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS nutricao (
      email TEXT PRIMARY KEY,
      nome TEXT,
      produto TEXT DEFAULT 'mirai',
      origem TEXT,
      iniciado_em TEXT NOT NULL,
      passo INTEGER DEFAULT -1,
      status TEXT DEFAULT 'ativo',
      parado_em TEXT,
      parado_motivo TEXT
    );
    CREATE TABLE IF NOT EXISTS nutricao_envios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      passo INTEGER NOT NULL,
      assunto TEXT,
      resend_id TEXT,
      status TEXT,
      erro TEXT,
      enviado_em TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_nutricao_status ON nutricao(status);
    CREATE INDEX IF NOT EXISTS idx_nutricao_envios_email ON nutricao_envios(email, passo);
  `);
}

// ─── INSCRIÇÃO E PARADA ─────────────────────────────────────────────────────

/**
 * Põe a pessoa na régua. Idempotente: quem já está não reinicia (senão todo
 * login recomeçaria a sequência, e o passo 0 chegaria três vezes).
 * Quem foi parado e volta a ser inscrito precisa de decisão humana — não
 * ressuscitamos sozinhos alguém que pediu para parar.
 */
export function inscrever(dados: {
  email: string;
  nome?: string;
  origem?: string;
  produto?: string;
}): { inscrito: boolean; motivo?: string } {
  const email = String(dados.email || "").trim().toLowerCase();
  if (!email || !email.includes("@")) return { inscrito: false, motivo: "e-mail inválido" };

  const d = db();
  try {
    garantirTabelas(d);
    const ja = d.prepare("SELECT status FROM nutricao WHERE email = ?").get(email) as
      | { status: string }
      | undefined;
    if (ja) return { inscrito: false, motivo: `já está na régua (${ja.status})` };
    d.prepare(
      "INSERT INTO nutricao (email, nome, produto, origem, iniciado_em, passo, status) VALUES (?,?,?,?,?,-1,'ativo')",
    ).run(
      email,
      String(dados.nome || "").trim() || null,
      String(dados.produto || "mirai"),
      String(dados.origem || "manual"),
      new Date().toISOString(),
    );
    return { inscrito: true };
  } finally {
    d.close();
  }
}

/** Tira da régua. `motivo` fica no registro (descadastrou, virou cliente, pausa). */
export function parar(email: string, motivo: string): boolean {
  const alvo = String(email || "").trim().toLowerCase();
  const d = db();
  try {
    garantirTabelas(d);
    const r = d
      .prepare(
        "UPDATE nutricao SET status = ?, parado_em = ?, parado_motivo = ? WHERE email = ? AND status = 'ativo'",
      )
      .run(motivo === "descadastrou" ? "descadastrou" : "parado", new Date().toISOString(), motivo, alvo);
    return r.changes > 0;
  } finally {
    d.close();
  }
}

// ─── JANELA DE ENVIO ────────────────────────────────────────────────────────

/** São Paulo é UTC-3 o ano inteiro (o Brasil não usa mais horário de verão). */
function emSaoPaulo(agora: Date) {
  const sp = new Date(agora.getTime() - 3 * 3600 * 1000);
  return { dia: sp.getUTCDay(), hora: sp.getUTCHours() }; // 0 = domingo
}

/** Segunda a sexta, 9h às 18h. Fora disso, espera. */
export function dentroDaJanela(agora = new Date()): { pode: boolean; porque?: string } {
  const { dia, hora } = emSaoPaulo(agora);
  if (dia === 0 || dia === 6) return { pode: false, porque: "fim de semana" };
  if (hora < 9 || hora >= 18) return { pode: false, porque: "fora do horário (9h às 18h)" };
  return { pode: true };
}

// ─── O MOTOR ────────────────────────────────────────────────────────────────

export type ResultadoRodada = {
  ok: boolean;
  quando: string;
  janela: string;
  avaliados: number;
  enviados: { email: string; passo: number; id?: string }[];
  falhas: { email: string; passo: number; erro: string }[];
  parados: string[];
  recado?: string;
};

/** Quantos e-mails cabem numa rodada. Freio de mão: se algo der errado, o
 *  estrago é pequeno e o provedor não nos queima. */
const LOTE = 25;

/**
 * Roda a régua uma vez. Chamada por cron (ver `scripts/nutricao-envia.sh`).
 * `forcar` ignora a janela de horário — só para teste, nunca para o cron.
 */
export async function rodarNutricao(
  opcoes: { agora?: Date; limite?: number; forcar?: boolean } = {},
): Promise<ResultadoRodada> {
  const agora = opcoes.agora || new Date();
  const janela = dentroDaJanela(agora);
  const base: ResultadoRodada = {
    ok: true,
    quando: agora.toISOString(),
    janela: janela.pode ? "aberta" : `fechada (${janela.porque})`,
    avaliados: 0,
    enviados: [],
    falhas: [],
    parados: [],
  };

  if (!correioConfigurado()) {
    return { ...base, ok: false, recado: "RESEND_API_KEY não configurada — nada enviado" };
  }
  if (!janela.pode && !opcoes.forcar) {
    return { ...base, recado: "fora da janela de envio, nada a fazer" };
  }

  const d = db();
  let ativos: { email: string; nome: string | null; iniciado_em: string; passo: number }[] = [];
  try {
    garantirTabelas(d);
    ativos = d
      .prepare("SELECT email, nome, iniciado_em, passo FROM nutricao WHERE status = 'ativo'")
      .all() as typeof ativos;
  } finally {
    d.close();
  }
  base.avaliados = ativos.length;
  if (!ativos.length) return { ...base, recado: "ninguém na régua" };

  const hoje = agora.toISOString().slice(0, 10);

  for (const pessoa of ativos.slice(0, opcoes.limite || LOTE)) {
    const dias = Math.floor(
      (agora.getTime() - new Date(pessoa.iniciado_em).getTime()) / 86_400_000,
    );

    // Qual é o próximo passo devido?
    const proximo = PASSOS.find((p) => p.id > pessoa.passo && dias >= p.aposDias);
    if (!proximo) {
      // Já recebeu tudo: sai da régua sozinho.
      if (pessoa.passo >= ULTIMO_PASSO.id) {
        const dd = db();
        try {
          garantirTabelas(dd);
          dd.prepare("UPDATE nutricao SET status='concluido', parado_em=?, parado_motivo='sequência completa' WHERE email=?").run(
            agora.toISOString(),
            pessoa.email,
          );
        } finally {
          dd.close();
        }
        base.parados.push(pessoa.email);
      }
      continue;
    }

    // Já recebeu algo hoje? Não repete.
    const dv = db();
    let recebeuHoje = false;
    try {
      garantirTabelas(dv);
      recebeuHoje = Boolean(
        dv
          .prepare("SELECT 1 FROM nutricao_envios WHERE email = ? AND substr(enviado_em,1,10) = ? AND status='enviado'")
          .get(pessoa.email, hoje),
      );
    } finally {
      dv.close();
    }
    if (recebeuHoje) continue;

    // ── envio ────────────────────────────────────────────────────────────
    const html = moldura(proximo, pessoa.email);
    const texto = textoPuro(proximo, pessoa.email);
    const r = await enviarEmail({
      para: pessoa.email,
      assunto: proximo.assunto,
      html,
      texto,
      etiqueta: `nutricao:passo${proximo.id}`,
    });

    const dd = db();
    try {
      garantirTabelas(dd);
      dd.prepare(
        "INSERT INTO nutricao_envios (email, passo, assunto, resend_id, status, erro, enviado_em) VALUES (?,?,?,?,?,?,?)",
      ).run(
        pessoa.email,
        proximo.id,
        proximo.assunto,
        r.ok ? r.id : null,
        r.ok ? "enviado" : "falhou",
        r.ok ? null : r.erro,
        agora.toISOString(),
      );
      if (r.ok) {
        dd.prepare("UPDATE nutricao SET passo = ?, nome = COALESCE(nome, ?) WHERE email = ?").run(
          proximo.id,
          pessoa.nome,
          pessoa.email,
        );
        console.log(
          JSON.stringify({
            evento: "nutricao.enviado",
            hora: agora.toISOString(),
            email: pessoa.email,
            passo: proximo.id,
            resend_id: r.id,
          }),
        );
      }
    } finally {
      dd.close();
    }

    if (r.ok) base.enviados.push({ email: pessoa.email, passo: proximo.id, id: r.id });
    else base.falhas.push({ email: pessoa.email, passo: proximo.id, erro: r.erro });
  }

  return base;
}

// ─── VISÃO PARA A TELA ──────────────────────────────────────────────────────

export type LinhaNutricao = {
  email: string;
  nome: string | null;
  iniciado_em: string;
  passo: number;
  status: string;
  ultimo_envio: string | null;
  envios: number;
};

export function listarNutricao(): LinhaNutricao[] {
  const d = db();
  try {
    garantirTabelas(d);
    return d
      .prepare(
        `SELECT n.email, n.nome, n.iniciado_em, n.passo, n.status,
                (SELECT MAX(enviado_em) FROM nutricao_envios e WHERE e.email = n.email AND e.status='enviado') AS ultimo_envio,
                (SELECT COUNT(*) FROM nutricao_envios e WHERE e.email = n.email AND e.status='enviado') AS envios
           FROM nutricao n ORDER BY n.iniciado_em DESC`,
      )
      .all() as LinhaNutricao[];
  } finally {
    d.close();
  }
}

// ─── O DESENHO DO E-MAIL ────────────────────────────────────────────────────

/**
 * O DESENHO DO E-MAIL — o do dono (01/12/2026).
 *
 * O dono desenhou este e-mail e mandou o HTML. Ele é a lei do visual: fundo
 * preto, cartão #111 com borda #333, laranja #EE7D3A só no acento, Unbounded no
 * título e Poppins no corpo (com JetBrains Mono nas etiquetas). O que muda por
 * passo é o conteúdo: o rótulo do cabeçalho, o título, os parágrafos, o botão.
 *
 * O QUE NÃO SE PERDE DE VISTA (armadilhas de e-mail que este desenho já resolve):
 *   · tabela + `role="presentation"` (Outlook não entende flex/grid);
 *   · `v:roundrect` comentado só para o Outlook desenhar o botão;
 *   · preheader invisível, para a caixa de entrada mostrar a chamada e não o
 *     começo do HTML;
 *   · fonte de sistema como rede (Arial) quando a webfont não carrega;
 *   · largura 600 com versão de 100% no celular.
 *
 * A LOGO mora no app (`APP/email/mirai-logo.png`), porque o domínio do site
 * ainda não serve a pasta `/email/` (dava 404). Quando ela existir nos dois
 * lugares, basta trocar a constante LOGO.
 */
const LOGO = `${APP}/email/mirai-logo.png`;

/** O rótulo do cabeçalho de cada passo: "01 — Bem-vindo". */
const ROTULOS = ["Bem-vindo", "Primeiros passos", "A Arca", "Automatizar", "Como está sendo"];

/** Fonte da marca, com Arial de rede (alguns clientes não baixam webfont). */
const FONTE_TITULO = "Unbounded,'Poppins',Arial,sans-serif";
const FONTE_TEXTO = "Poppins,Arial,sans-serif";
const FONTE_MONO = "'JetBrains Mono',ui-monospace,Menlo,Consolas,monospace";

function moldura(p: Passo, email: string): string {
  const linkSaida = `${APP}/descadastrar?e=${encodeURIComponent(email)}&t=${tokenDescadastro(email)}`;
  const etiqueta = `${String(p.id + 1).padStart(2, "0")} — ${ROTULOS[p.id] || p.titulo}`;

  const paragrafos = p.paragrafos
    .map(
      (t) =>
        `<p style="margin:16px 0 0 0;font-family:${FONTE_TEXTO};font-size:16px;line-height:26px;color:#A7A7A7;">${t}</p>`,
    )
    .join("\n              ");

  const nota = p.nota
    ? `
            <p style="margin:20px 0 0 0;font-family:${FONTE_TEXTO};font-size:13px;line-height:21px;color:#646464;">${p.nota}</p>`
    : "";

  const cta = p.cta
    ? `
        <!-- CTA -->
        <tr>
          <td class="px" style="padding:32px 48px ${p.id === 0 ? "40px" : "44px"} 48px;">
            <table role="presentation" class="btn-full" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="border-radius:14px;background:#EE7D3A;">
                  <!--[if mso]>
                  <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${p.cta.url}" style="height:52px;v-text-anchor:middle;width:260px;" arcsize="27%" stroke="f" fillcolor="#EE7D3A">
                    <w:anchorlock/>
                    <center style="color:#FFFFFF;font-family:Arial,sans-serif;font-size:16px;font-weight:bold;">${p.cta.rotulo}</center>
                  </v:roundrect>
                  <![endif]-->
                  <!--[if !mso]><!-->
                  <a href="${p.cta.url}" target="_blank" style="display:inline-block;padding:17px 28px;border-radius:14px;background:#EE7D3A;font-family:${FONTE_TEXTO};font-size:16px;line-height:18px;font-weight:600;color:#FFFFFF;">
                    ${p.cta.rotulo}
                  </a>
                  <!--<![endif]-->
                </td>
              </tr>
            </table>
            <p style="margin:28px 0 0 0;font-family:${FONTE_TEXTO};font-size:12px;line-height:19px;color:#646464;">
              Se o botão não abrir, copie o link:<br>
              <a href="${p.cta.url}" style="color:#EE7D3A;word-break:break-all;">${p.cta.url}</a>
            </p>
          </td>
        </tr>`
    : "";

  /* O bloco de ACESSO é do primeiro e-mail: é ele que explica como entrar.
     Nos passos seguintes a pessoa já entrou — repetir vira ruído. */
  const acesso =
    p.id === 0
      ? `
        <!-- Divisória -->
        <tr><td style="padding:0;"><div style="height:1px;background:#333333;font-size:0;line-height:0;">&nbsp;</div></td></tr>

        <!-- Acesso -->
        <tr>
          <td class="px" style="padding:32px 48px 44px 48px;">
            <p style="margin:0 0 16px 0;font-family:${FONTE_MONO};font-size:11px;font-weight:500;letter-spacing:1.5px;text-transform:uppercase;color:#646464;">
              Acesso
            </p>

            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td width="20" valign="top" style="width:20px;padding-top:9px;"><div style="width:6px;height:6px;background:#EE7D3A;font-size:0;line-height:0;">&nbsp;</div></td>
                <td style="padding-bottom:10px;font-family:${FONTE_TEXTO};font-size:15px;line-height:24px;color:#F9F9F9;">
                  Entre com <span style="color:#F9F9F9;font-weight:600;">${email}</span>. É por ele que seu acesso é reconhecido.
                </td>
              </tr>
              <tr>
                <td width="20" valign="top" style="width:20px;padding-top:9px;"><div style="width:6px;height:6px;border:1px solid #646464;font-size:0;line-height:0;">&nbsp;</div></td>
                <td style="font-family:${FONTE_TEXTO};font-size:15px;line-height:24px;color:#A7A7A7;">
                  Ainda sem senha? Use “Esqueci minha senha” na tela de entrada.
                </td>
              </tr>
            </table>
          </td>
        </tr>`
      : "";

  return `<!DOCTYPE html>
<html lang="pt-BR" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no, url=no">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${p.titulo}</title>
<!--[if !mso]><!-->
<link href="https://fonts.googleapis.com/css2?family=Unbounded:wght@500&family=Poppins:wght@400;600&family=JetBrains+Mono:wght@500&display=swap" rel="stylesheet">
<!--<![endif]-->
<!--[if mso]>
<noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
<style>table,td,div,h1,p,a,span{font-family:Arial,Helvetica,sans-serif!important;}</style>
<![endif]-->
<style>
  :root { color-scheme: dark; supported-color-schemes: dark; }
  body { margin:0; padding:0; width:100%!important; background:#000000; -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; }
  table { border-collapse:collapse; mso-table-lspace:0; mso-table-rspace:0; }
  a { text-decoration:none; }
  a[x-apple-data-detectors] { color:inherit!important; text-decoration:none!important; }
  u + #body a { color:inherit; text-decoration:none; }
  @media screen and (max-width:620px) {
    .container { width:100%!important; }
    .px { padding-left:24px!important; padding-right:24px!important; }
    .h1 { font-size:28px!important; line-height:32px!important; }
    .hide-m { display:none!important; }
    .btn-full { width:100%!important; }
    .btn-full a { display:block!important; text-align:center!important; }
  }
</style>
</head>
<body id="body" style="margin:0;padding:0;background:#000000;">

<!-- Preheader -->
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#000000;opacity:0;">
  ${p.chamada}
  &#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;
</div>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#000000;">
<tr><td align="center" style="padding:48px 12px;">

  <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
  <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;">

    <!-- Cabeçalho -->
    <tr>
      <td class="px" style="padding:0 8px 20px 8px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td valign="middle">
              <a href="${APP}" target="_blank" style="display:inline-block;">
                <img src="${LOGO}" width="132" height="26" alt="MIRAI" style="display:block;width:132px;height:26px;border:0;outline:none;font-family:Arial,sans-serif;font-size:20px;font-weight:bold;letter-spacing:3px;color:#F9F9F9;">
              </a>
            </td>
            <td class="hide-m" align="right" valign="middle" style="font-family:${FONTE_MONO};font-size:11px;font-weight:500;letter-spacing:1.5px;text-transform:uppercase;color:#646464;">
              MIRAI OS · ${String(p.id + 1).padStart(2, "0")}/${String(PASSOS.length).padStart(2, "0")}
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <!-- Cartão -->
    <tr><td>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;background:#111111;border:1px solid #333333;border-radius:24px;">
        <tr>
          <td class="px" style="padding:48px 48px 0 48px;">

            <!-- Eyebrow com marcador quadrado -->
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td width="8" valign="middle" style="width:8px;"><div style="width:8px;height:8px;background:#EE7D3A;font-size:0;line-height:0;">&nbsp;</div></td>
                <td valign="middle" style="padding-left:12px;font-family:${FONTE_MONO};font-size:13px;font-weight:500;letter-spacing:1.8px;text-transform:uppercase;color:#EE7D3A;">
                  ${etiqueta}
                </td>
              </tr>
            </table>

            <h1 class="h1" style="margin:24px 0 0 0;font-family:${FONTE_TITULO};font-size:34px;line-height:38px;font-weight:500;letter-spacing:-0.7px;color:#F9F9F9;">
              ${p.titulo}
            </h1>

            <div style="padding-bottom:${p.cta ? "0" : "44px"};">
              ${paragrafos}${nota}
            </div>
          </td>
        </tr>${cta}${acesso}
      </table>
    </td></tr>

    <!-- Rodapé -->
    <tr>
      <td class="px" style="padding:28px 8px 0 8px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td valign="top" style="font-family:${FONTE_TEXTO};font-size:12px;line-height:20px;color:#646464;">
              Você recebeu este e-mail porque foi convidado para o MIRAI OS.<br>
              <a href="${linkSaida}" style="color:#A7A7A7;text-decoration:underline;">Não quero mais receber</a>
            </td>
            <td class="hide-m" align="right" valign="top" style="font-family:${FONTE_MONO};font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:#646464;">
              <a href="${APP}" style="color:#646464;">app.miraiassistant.com</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>

  </table>
  <!--[if mso]></td></tr></table><![endif]-->

</td></tr></table>
</body>
</html>`;
}

/** Versão em texto puro — para quem não abre HTML e para os filtros de spam. */
function textoPuro(p: Passo, email: string): string {
  const link = `${APP}/descadastrar?e=${encodeURIComponent(email)}&t=${tokenDescadastro(email)}`;
  return [
    "MIRAI OS",
    "",
    p.titulo.toUpperCase(),
    "",
    ...p.paragrafos,
    ...(p.cta ? ["", `${p.cta.rotulo}: ${p.cta.url}`] : []),
    ...(p.nota ? ["", p.nota] : []),
    "",
    "---",
    "Você recebeu este e-mail porque foi convidado para o MIRAI OS.",
    `Não quero mais receber: ${link}`,
  ].join("\n");
}

/* O DESENHO TAMBÉM SERVE PARA CONFERIR (dono, 01/12/2026).
 * A rota `/api/nutricao/rodar` manda o passo 0 para UM endereço, só para ver
 * como chega — sem inscrever ninguém na régua. Para isso ela precisa do mesmo
 * desenho, então estas duas portas existem. O link de descadastro sai de
 * verdade: quem receber o teste pode clicar e conferir que funciona. */
export function molduraDeTeste(p: Passo, email: string): string {
  return moldura(p, email);
}
export function textoPuroDeTeste(p: Passo, email: string): string {
  return textoPuro(p, email);
}

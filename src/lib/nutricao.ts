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
import { enviarEmail, correioConfigurado, remetenteDoIdioma } from "@/lib/email";
import { limparVicio } from "@/lib/limpar-vicio";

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
    chamada: "Sua conta foi criada. Entre com este e-mail.",
    titulo: "Sua Arca está pronta.",
    paragrafos: [
      "Sua conta no MIRAI OS está de pé. A Arca é onde o que você escreve, decide e produz fica guardado e volta quando você precisa.",
      "Troque de modelo. Continue de onde parou.",
    ],
    cta: { rotulo: "Entrar no MIRAI OS", url: `${APP}/login` },
  },
  {
    id: 1,
    aposDias: 1,
    assunto: "Ligar o MIRAI OS no que você já usa",
    chamada: "Cinco minutos, e ele passa a ter a sua memória.",
    titulo: "Primeiros passos",
    paragrafos: [
      "O jeito mais rápido de sentir a diferença é ligar o MIRAI OS no assistente que você já usa. Assim ele para de começar do zero a cada conversa.",
      "Na tela de Primeiros passos estão o endereço e o token para colar. Você faz uma vez e esquece que existe.",
      "Travou em algum ponto? Responda este e-mail. Ele cai na minha caixa, não em um robô.",
    ],
    cta: { rotulo: "Ver os primeiros passos", url: `${APP}/boas-vindas` },
  },
  {
    id: 2,
    aposDias: 3,
    assunto: "O que a Arca guarda",
    chamada: "A memória que não se perde.",
    titulo: "O que a Arca guarda",
    paragrafos: [
      "A Arca guarda o que você escreve, separa por assunto e devolve o contexto certo quando você volta ao tema.",
      "O ganho é não explicar duas vezes a mesma coisa para a mesma ferramenta.",
      "Tudo fica no seu espaço.",
    ],
    cta: { rotulo: "Abrir a Arca", url: `${APP}/dashboard/arca` },
  },
  {
    id: 3,
    aposDias: 7,
    assunto: "O que dá para automatizar esta semana",
    chamada: "Três tarefas que param de custar tempo.",
    titulo: "Três tarefas que param de custar tempo",
    paragrafos: [
      "Juntar o que já foi conversado sobre um cliente antes de falar com ele.",
      "Transformar uma conversa longa em nota organizada.",
      "Manter atualizado o que muda toda semana, sem você reescrever.",
      "Me diga qual dessas três pesa mais no seu dia e eu monto a primeira com você.",
    ],
    cta: { rotulo: "Começar pela Arca", url: `${APP}/dashboard/arca` },
  },
  {
    id: 4,
    aposDias: 14,
    assunto: "Como está indo?",
    chamada: "Duas semanas de uso. Quero saber o que funcionou.",
    titulo: "Como está indo?",
    paragrafos: [
      "Passaram duas semanas desde que a sua conta foi criada.",
      "O que está na sua frente hoje que o MIRAI OS ainda não resolveu?",
      "Responda este e-mail. A leitura é minha, e cada resposta dessas já mudou alguma coisa aqui dentro.",
    ],
    nota: "Este é o último e-mail da sequência. Depois dele eu não escrevo de novo sem você pedir.",
  },
];

/**
 * A MESMA RÉGUA EM INGLÊS (dono, 01/12/2026: "miraiassistant.com pra gringo").
 *
 * Não é tradução automática: é a mesma sequência escrita para quem lê em inglês.
 * Quem define o idioma é o cadastro da pessoa (`nutricao.idioma`), e é ele que
 * escolhe também de qual domínio o e-mail sai.
 */
export const PASSOS_EN: Passo[] = [
  {
    id: 0,
    aposDias: 0,
    assunto: "Your Ark is ready",
    chamada: "Your account is ready. Sign in with this email.",
    titulo: "Your Ark is ready.",
    paragrafos: [
      "Your MIRAI OS account is up. The Ark is where what you write, decide and produce stays saved, and comes back when you need it.",
      "Switch models. Pick up where you left off.",
    ],
    cta: { rotulo: "Open MIRAI OS", url: `${APP}/login` },
  },
  {
    id: 1,
    aposDias: 1,
    assunto: "Connect MIRAI OS to what you already use",
    chamada: "Five minutes, and it gets your memory.",
    titulo: "First steps",
    paragrafos: [
      "The fastest way to feel the difference is to connect MIRAI OS to the assistant you already use. That way it stops starting from scratch every conversation.",
      "The First steps screen has the address and the token to paste. You do it once and forget it exists.",
      "Stuck somewhere? Reply to this email. It lands in my inbox, not a robot.",
    ],
    cta: { rotulo: "See the first steps", url: `${APP}/boas-vindas` },
  },
  {
    id: 2,
    aposDias: 3,
    assunto: "What the Ark keeps",
    chamada: "The memory that does not get lost.",
    titulo: "What the Ark keeps",
    paragrafos: [
      "The Ark keeps what you write, sorts it by subject and brings back the right context when you return to the topic.",
      "The gain is not explaining the same thing twice to the same tool.",
      "All of it stays in your space.",
    ],
    cta: { rotulo: "Open the Ark", url: `${APP}/dashboard/arca` },
  },
  {
    id: 3,
    aposDias: 7,
    assunto: "What you can automate this week",
    chamada: "Three tasks that stop costing you time.",
    titulo: "Three tasks that stop costing you time",
    paragrafos: [
      "Pulling together what was already said about a client before you talk to them.",
      "Turning a long conversation into an organized note.",
      "Keeping the weekly moving parts updated without rewriting them.",
      "Tell me which of the three weighs most on your day and I will set up the first one with you.",
    ],
    cta: { rotulo: "Start with the Ark", url: `${APP}/dashboard/arca` },
  },
  {
    id: 4,
    aposDias: 14,
    assunto: "How is it going?",
    chamada: "Two weeks in. I want to know what worked.",
    titulo: "How is it going?",
    paragrafos: [
      "It has been two weeks since your account was created.",
      "What is in front of you today that MIRAI OS still does not solve?",
      "Reply to this email. I read every answer myself, and each one has already changed something here.",
    ],
    nota: "This is the last email in the sequence. After this one I will not write again unless you ask.",
  },
];

/** A régua certa para o idioma de quem recebe. */
export function reguaDe(idioma: string): Passo[] {
  return String(idioma || "").toLowerCase().startsWith("en") ? PASSOS_EN : PASSOS;
}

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
      idioma TEXT DEFAULT 'pt',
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

  // Coluna nova em tabela que já existe (o dono já tem gente na régua).
  // Sem esta linha o INSERT com idioma quebraria só em produção, onde a tabela
  // nasceu antes da coluna.
  try {
    d.exec("ALTER TABLE nutricao ADD COLUMN idioma TEXT DEFAULT 'pt'");
  } catch {
    // já existe
  }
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
  /** "pt" (padrão) ou "en". Decide o texto e de qual domínio o e-mail sai. */
  idioma?: string;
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
    const idioma = String(dados.idioma || "pt").toLowerCase().startsWith("en") ? "en" : "pt";
    d.prepare(
      "INSERT INTO nutricao (email, nome, produto, origem, iniciado_em, passo, status, idioma) VALUES (?,?,?,?,?,-1,'ativo',?)",
    ).run(
      email,
      String(dados.nome || "").trim() || null,
      String(dados.produto || "mirai"),
      String(dados.origem || "manual"),
      new Date().toISOString(),
      idioma,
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
  let ativos: { email: string; nome: string | null; iniciado_em: string; passo: number; idioma: string | null }[] = [];
  try {
    garantirTabelas(d);
    ativos = d
      .prepare("SELECT email, nome, iniciado_em, passo, idioma FROM nutricao WHERE status = 'ativo'")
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

    // Qual é o próximo passo devido? A régua é a do idioma da pessoa.
    const regua = reguaDe(pessoa.idioma || "pt");
    const ultimo = regua[regua.length - 1];
    const proximo = regua.find((p) => p.id > pessoa.passo && dias >= p.aposDias);
    if (!proximo) {
      // Já recebeu tudo: sai da régua sozinho.
      if (pessoa.passo >= ultimo.id) {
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
    const idioma = pessoa.idioma || "pt";
    const html = moldura(proximo, pessoa.email, idioma);
    const texto = textoPuro(proximo, pessoa.email, idioma);
    const r = await enviarEmail({
      para: pessoa.email,
      assunto: limparVicio(proximo.assunto),
      html,
      texto,
      de: remetenteDoIdioma(idioma),
      etiqueta: `nutricao:passo${proximo.id}:${idioma}`,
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
  idioma: string | null;
  ultimo_envio: string | null;
  envios: number;
};

export function listarNutricao(): LinhaNutricao[] {
  const d = db();
  try {
    garantirTabelas(d);
    return d
      .prepare(
        `SELECT n.email, n.nome, n.iniciado_em, n.passo, n.status, n.idioma,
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

/**
 * A MOLDURA DO E-MAIL — o desenho do dono, refinado para o padrão do app
 * (01/12/2026).
 *
 * O desenho dele deu a ESTRUTURA, e ela fica: fundo preto, cartão, etiqueta com
 * marcador, título grande, botão na marca, bloco de acesso, rodapé. O que subiu
 * de nível foi o acabamento, e cada escolha tem razão:
 *
 *   · FIO DE LUZ NO TOPO DO CARTÃO (3px na marca). É o mesmo gesto do app
 *     ("aresta de luz"), e resolve o problema do cartão preto sobre fundo preto:
 *     sem ele a caixa não existe, só um vazio com borda.
 *   · UMA COR, vinda do app: #FF751F (`--dash-brandHi`). O desenho usava
 *     #EE7D3A, um laranja avulso.
 *   · POPPINS em tudo, porque no app a display (Unbounded) é reservada aos
 *     números grandes. Título em Poppins 600, corpo em Poppins.
 *   · ESCALA DE TEXTO COM DOIS PESOS DE LEITURA: o primeiro parágrafo é a
 *     abertura e vem mais claro (#B8B8BE); os seguintes são apoio (#9A9AA2).
 *     Antes tudo tinha o mesmo tom, e o olho não sabia onde entrar.
 *   · O BLOCO DE ACESSO virou PAINEL (#131316 com borda), não texto solto com
 *     quadradinhos: informação que a pessoa vai usar merece superfície própria.
 *   · ASSINATURA. Quem escreve é gente ("responda este e-mail, ele cai na minha
 *     caixa"), então o e-mail termina assinado. E-mail sem assinatura é o que
 *     mais parece disparo automático.
 *   · ARMADILHAS DE E-MAIL preservadas do desenho dele: tabela com
 *     `role="presentation"`, `v:roundrect` para o Outlook desenhar o botão,
 *     preheader invisível, Arial de rede quando a webfont não carrega, e
 *     largura 600 que vira 100% no celular.
 *
 * O TEXTO passa pelo filtro da casa (`limparVicio`); o HTML NUNCA, porque o
 * filtro mexe em pontuação e quebraria as URLs.
 */
const COR = "#FF751F";           // --dash-brandHi (tema escuro do app)
const TEXTO = "#F5F5F7";
const ABERTURA = "#B8B8BE";
const CORPO = "#9A9AA2";
const FRACO = "#5E5E66";
const ROTULO = "#6B6B72";
const FUNDO = "#000000";
const CARTAO = "#0D0D0F";
const PAINEL = "#131316";
const BORDA = "#26262A";
const FONTE = "Poppins,Arial,Helvetica,sans-serif";

/** O rótulo do cabeçalho de cada passo: "01 · Bem-vindo". */
const ROTULOS_PT = ["Bem-vindo", "Primeiros passos", "A Arca", "Automatizar", "Como está indo"];
const ROTULOS_EN = ["Welcome", "First steps", "The Ark", "Automate", "How is it going"];

/** Textos fixos da moldura, por idioma. */
const TEXTOS = {
  pt: {
    html: "pt-BR",
    acesso: "Acesso",
    acesso1: (e: string) =>
      `Entre com <strong style="color:${TEXTO};font-weight:600;">${e}</strong>. É por ele que seu acesso é reconhecido.`,
    acesso2: "Ainda sem senha? Use \"Esqueci minha senha\" na tela de entrada.",
    copiar: "Se o botão não abrir, copie o link:",
    motivo: "Você recebeu este e-mail porque foi convidado para o MIRAI OS.",
    sair: "Não quero mais receber",
    assinatura: "Mirai",
    cargo: "MIRAI OS",
  },
  en: {
    html: "en",
    acesso: "Access",
    acesso1: (e: string) =>
      `Sign in with <strong style="color:${TEXTO};font-weight:600;">${e}</strong>. That is how your access is recognized.`,
    acesso2: "No password yet? Use \"Forgot my password\" on the sign in screen.",
    copiar: "If the button does not open, copy the link:",
    motivo: "You received this email because you were invited to MIRAI OS.",
    sair: "I do not want to receive this",
    assinatura: "Mirai",
    cargo: "MIRAI OS",
  },
} as const;

type Idioma = "pt" | "en";

function textospor(idioma: string) {
  return String(idioma || "").toLowerCase().startsWith("en") ? TEXTOS.en : TEXTOS.pt;
}

function moldura(p: Passo, email: string, idioma: string = "pt"): string {
  const t = textospor(idioma);
  const idiomaOk: Idioma = t === TEXTOS.en ? "en" : "pt";
  const rotulos = idiomaOk === "en" ? ROTULOS_EN : ROTULOS_PT;
  const linkSaida = `${APP}/descadastrar?e=${encodeURIComponent(email)}&t=${tokenDescadastro(email)}`;
  const etiqueta = `${String(p.id + 1).padStart(2, "0")} · ${rotulos[p.id] || p.titulo}`;
  const total = String(reguaDe(idiomaOk).length).padStart(2, "0");

  /* O primeiro parágrafo é abertura; os demais são apoio. Dois tons, e o olho
     entra pelo lugar certo. */
  const paragrafos = p.paragrafos
    .map((x, idx) => {
      const cor = idx === 0 ? ABERTURA : CORPO;
      const tam = idx === 0 ? "16.5px" : "15.5px";
      const altura = idx === 0 ? "27px" : "26px";
      return `<p style="margin:${idx === 0 ? "20px" : "14px"} 0 0 0;font-family:${FONTE};font-size:${tam};line-height:${altura};color:${cor};">${limparVicio(x)}</p>`;
    })
    .join("\n                ");

  const nota = p.nota
    ? `
                <p style="margin:18px 0 0 0;font-family:${FONTE};font-size:13px;line-height:21px;color:${FRACO};">${limparVicio(p.nota)}</p>`
    : "";

  const cta = p.cta
    ? `
          <!-- Botão -->
          <tr>
            <td class="px" style="padding:30px 44px 0 44px;">
              <table role="presentation" class="btn-full" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="border-radius:12px;background:${COR};">
                    <!--[if mso]>
                    <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${p.cta.url}" style="height:52px;v-text-anchor:middle;width:250px;" arcsize="24%" stroke="f" fillcolor="${COR}">
                      <w:anchorlock/>
                      <center style="color:#FFFFFF;font-family:Arial,sans-serif;font-size:15px;font-weight:bold;">${p.cta.rotulo}</center>
                    </v:roundrect>
                    <![endif]-->
                    <!--[if !mso]><!-->
                    <a href="${p.cta.url}" target="_blank" style="display:inline-block;padding:17px 30px;border-radius:12px;background:${COR};font-family:${FONTE};font-size:15px;line-height:18px;font-weight:600;letter-spacing:0.2px;color:#FFFFFF;">
                      ${p.cta.rotulo}
                    </a>
                    <!--<![endif]-->
                  </td>
                </tr>
              </table>
              <p style="margin:22px 0 0 0;font-family:${FONTE};font-size:11.5px;line-height:19px;color:${FRACO};">
                ${t.copiar}<br>
                <a href="${p.cta.url}" style="color:${COR};word-break:break-all;">${p.cta.url}</a>
              </p>
            </td>
          </tr>`
    : "";

  /* O bloco de ACESSO é do primeiro e-mail: é ele que explica como entrar.
     Nos passos seguintes a pessoa já entrou, repetir vira ruído. */
  const acesso =
    p.id === 0
      ? `
          <!-- Acesso (painel próprio) -->
          <tr>
            <td class="px" style="padding:26px 44px 0 44px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PAINEL};border:1px solid ${BORDA};border-radius:14px;">
                <tr>
                  <td style="padding:20px 22px;">
                    <p style="margin:0 0 14px 0;font-family:${FONTE};font-size:10.5px;font-weight:600;letter-spacing:2px;text-transform:uppercase;color:${ROTULO};">
                      ${t.acesso}
                    </p>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td width="18" valign="top" style="width:18px;padding-top:9px;"><div style="width:5px;height:5px;background:${COR};font-size:0;line-height:0;">&nbsp;</div></td>
                        <td style="padding-bottom:9px;font-family:${FONTE};font-size:14.5px;line-height:23px;color:${ABERTURA};">
                          ${t.acesso1(email)}
                        </td>
                      </tr>
                      <tr>
                        <td width="18" valign="top" style="width:18px;padding-top:9px;"><div style="width:5px;height:5px;border:1px solid ${ROTULO};font-size:0;line-height:0;">&nbsp;</div></td>
                        <td style="font-family:${FONTE};font-size:14.5px;line-height:23px;color:${CORPO};">
                          ${t.acesso2}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>`
      : "";

  return `<!DOCTYPE html>
<html lang="${t.html}" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no, url=no">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${limparVicio(p.titulo)}</title>
<!--[if !mso]><!-->
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600&display=swap" rel="stylesheet">
<!--<![endif]-->
<!--[if mso]>
<noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
<style>table,td,div,h1,p,a,span{font-family:Arial,Helvetica,sans-serif!important;}</style>
<![endif]-->
<style>
  :root { color-scheme: dark; supported-color-schemes: dark; }
  body { margin:0; padding:0; width:100%!important; background:${FUNDO}; -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; }
  table { border-collapse:collapse; mso-table-lspace:0; mso-table-rspace:0; }
  a { text-decoration:none; }
  a[x-apple-data-detectors] { color:inherit!important; text-decoration:none!important; }
  u + #body a { color:inherit; text-decoration:none; }
  img { -ms-interpolation-mode:bicubic; }
  @media screen and (max-width:620px) {
    .container { width:100%!important; }
    .px { padding-left:24px!important; padding-right:24px!important; }
    .h1 { font-size:26px!important; line-height:34px!important; }
    .hide-m { display:none!important; }
    .btn-full { width:100%!important; }
    .btn-full a { display:block!important; text-align:center!important; }
  }
</style>
</head>
<body id="body" style="margin:0;padding:0;background:${FUNDO};">

<!-- Preheader: é o que a caixa de entrada mostra antes de abrir -->
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${FUNDO};opacity:0;">
  ${limparVicio(p.chamada)}
  &#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;
</div>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${FUNDO};">
<tr><td align="center" style="padding:40px 12px;">

  <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
  <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;">

    <!-- Cabeçalho: marca à esquerda, posição na sequência à direita -->
    <tr>
      <td class="px" style="padding:0 4px 18px 4px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td valign="middle" width="140">
              <a href="${APP}" target="_blank" style="display:inline-block;">
                <img src="${LOGO}" width="126" height="25" alt="MIRAI" style="display:block;width:126px;height:25px;border:0;outline:none;font-family:Arial,sans-serif;font-size:18px;font-weight:bold;letter-spacing:3px;color:${TEXTO};">
              </a>
            </td>
            <td class="hide-m" align="right" valign="middle" style="font-family:${FONTE};font-size:10.5px;font-weight:500;letter-spacing:2px;text-transform:uppercase;color:${ROTULO};">
              MIRAI OS&nbsp;&nbsp;·&nbsp;&nbsp;${String(p.id + 1).padStart(2, "0")}/${total}
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <!-- Cartão -->
    <tr><td>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;background:${CARTAO};border:1px solid ${BORDA};border-radius:20px;">
        <!-- fio de luz na marca: sem ele o cartão preto some no fundo preto -->
        <tr><td style="height:3px;background:${COR};font-size:0;line-height:0;border-radius:20px 20px 0 0;">&nbsp;</td></tr>
        <tr>
          <td class="px" style="padding:38px 44px 0 44px;">

            <!-- Etiqueta: marcador quadrado + posição -->
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td width="6" valign="middle" style="width:6px;"><div style="width:6px;height:6px;background:${COR};font-size:0;line-height:0;">&nbsp;</div></td>
                <td valign="middle" style="padding-left:10px;font-family:${FONTE};font-size:11px;font-weight:600;letter-spacing:2.2px;text-transform:uppercase;color:${COR};">
                  ${etiqueta}
                </td>
              </tr>
            </table>

            <h1 class="h1" style="margin:18px 0 0 0;font-family:${FONTE};font-size:30px;line-height:38px;font-weight:600;letter-spacing:-0.5px;color:${TEXTO};">
              ${limparVicio(p.titulo)}
            </h1>

                ${paragrafos}${nota}
          </td>
        </tr>${cta}${acesso}

        <!-- Assinatura: quem escreve é gente -->
        <tr>
          <td class="px" style="padding:30px 44px 38px 44px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td width="28" valign="top" style="width:28px;padding-top:2px;"><div style="width:22px;height:1px;background:${COR};font-size:0;line-height:0;">&nbsp;</div></td>
                <td style="font-family:${FONTE};font-size:14.5px;line-height:20px;color:${TEXTO};font-weight:600;">
                  ${t.assinatura}<br>
                  <span style="font-size:10px;font-weight:500;letter-spacing:2px;text-transform:uppercase;color:${ROTULO};">${t.cargo}</span>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </td></tr>

    <!-- Rodapé -->
    <tr>
      <td class="px" style="padding:24px 4px 0 4px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td valign="top" style="font-family:${FONTE};font-size:11.5px;line-height:19px;color:${FRACO};">
              ${t.motivo}<br>
              <a href="${linkSaida}" style="color:${ROTULO};text-decoration:underline;">${t.sair}</a>
            </td>
            <td class="hide-m" align="right" valign="top" style="font-family:${FONTE};font-size:10px;letter-spacing:1.5px;text-transform:uppercase;color:${FRACO};">
              <a href="${APP}" style="color:${FRACO};">app.miraiassistant.com</a>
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

/** Versão em texto puro, para quem não abre HTML e para os filtros de spam. */
function textoPuro(p: Passo, email: string, idioma: string = "pt"): string {
  const t = textospor(idioma);
  const link = `${APP}/descadastrar?e=${encodeURIComponent(email)}&t=${tokenDescadastro(email)}`;
  return [
    "MIRAI OS",
    "",
    limparVicio(p.titulo).toUpperCase(),
    "",
    ...p.paragrafos.map((x) => limparVicio(x)),
    ...(p.cta ? ["", `${p.cta.rotulo}: ${p.cta.url}`] : []),
    ...(p.nota ? ["", limparVicio(p.nota)] : []),
    "",
    "---",
    t.assinatura,
    t.cargo,
    "",
    t.motivo,
    `${t.sair}: ${link}`,
  ].join("\n");
}

/* O DESENHO TAMBÉM SERVE PARA CONFERIR (dono, 01/12/2026).
 * A rota `/api/nutricao/rodar` manda o passo 0 para UM endereço, só para ver
 * como chega — sem inscrever ninguém na régua. Para isso ela precisa do mesmo
 * desenho, então estas duas portas existem. O link de descadastro sai de
 * verdade: quem receber o teste pode clicar e conferir que funciona. */
export function molduraDeTeste(p: Passo, email: string, idioma: string = "pt"): string {
  return moldura(p, email, idioma);
}
export function textoPuroDeTeste(p: Passo, email: string, idioma: string = "pt"): string {
  return textoPuro(p, email, idioma);
}

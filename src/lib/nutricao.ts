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
    assunto: "Seu acesso ao MIRAI OS está de pé",
    chamada: "A porta abriu. O que fazer nos próximos cinco minutos.",
    titulo: "Bem-vindo ao MIRAI OS",
    paragrafos: [
      "Sua conta foi criada e o seu espaço também. Aqui dentro você tem uma Arca: um lugar onde o que você conversa, decide e produz fica guardado e volta quando você precisa.",
      "Não é um chat a mais. É um sistema operacional: a inteligência fica, lembra e trabalha junto com você ao longo do tempo.",
      "Entre com o mesmo e-mail deste convite. É por ele que o seu acesso é reconhecido.",
    ],
    cta: { rotulo: "Entrar no MIRAI OS", url: `${APP}/login` },
    nota: "Se a senha ainda não existe, use \"Esqueci minha senha\" na tela de entrada.",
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

/** Fundo escuro, luz contida, laranja no acento. Igual ao produto. */
function moldura(p: Passo, email: string): string {
  const link = `${APP}/descadastrar?e=${encodeURIComponent(email)}&t=${tokenDescadastro(email)}`;
  const botao = p.cta
    ? `<tr><td style="padding:8px 0 4px">
         <a href="${p.cta.url}" style="display:inline-block;background:#FF751F;color:#0B0B0D;text-decoration:none;font-weight:600;font-size:15px;padding:13px 26px;border-radius:999px">${p.cta.rotulo}</a>
       </td></tr>`
    : "";
  const nota = p.nota
    ? `<tr><td style="padding:14px 0 0;color:#8A8A93;font-size:13px;line-height:1.6">${p.nota}</td></tr>`
    : "";

  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${p.titulo}</title></head>
<body style="margin:0;padding:0;background:#0B0B0D">
<div style="display:none;font-size:1px;color:#0B0B0D;max-height:0;overflow:hidden">${p.chamada}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0B0B0D;padding:32px 16px">
<tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#131317;border:1px solid #23232A;border-radius:18px">
    <tr><td style="padding:34px 32px 0">
      <div style="color:#FF751F;font-size:12px;letter-spacing:.16em;text-transform:uppercase;font-weight:600">MIRAI OS</div>
      <h1 style="margin:14px 0 0;color:#F5F5F7;font-size:25px;line-height:1.25;font-weight:600">${p.titulo}</h1>
    </td></tr>
    <tr><td style="padding:20px 32px 0">
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%">
        ${p.paragrafos
          .map(
            (t) =>
              `<tr><td style="padding:0 0 16px;color:#C9C9D1;font-size:15px;line-height:1.7">${t}</td></tr>`,
          )
          .join("")}
        ${botao}
        ${nota}
      </table>
    </td></tr>
    <tr><td style="padding:28px 32px 30px">
      <div style="border-top:1px solid #23232A;padding-top:18px;color:#6E6E78;font-size:12px;line-height:1.7">
        Você recebeu este e-mail porque foi convidado para o MIRAI OS.<br>
        <a href="${link}" style="color:#8A8A93;text-decoration:underline">Não quero mais receber</a>
      </div>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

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
    `---`,
    `Remetente: ${remetentePadrao()}`,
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

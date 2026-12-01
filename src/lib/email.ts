/**
 * O CORREIO DO MIRAI OS — envio de e-mail pelo Resend.
 *
 * Dono, 01/12/2026: *"coloca um resend tbm pra mandar emails e fazer a regra de
 * nutrição"*. Este é o cano. Quem decide O QUE mandar é `@/lib/nutricao`.
 *
 * POR QUE SEM BIBLIOTECA: o Resend é uma API REST de um endpoint só
 * (`POST /emails`). Trazer o pacote npm para isto seria mais uma dependência
 * para envelhecer num app que sobe por build. `fetch` faz o mesmo e não tem
 * versão para atualizar.
 *
 * A CHAVE NUNCA SAI DAQUI: lida do ambiente do servidor, usada no cabeçalho e
 * nunca devolvida, logada ou serializada. Quem chamar recebe `{ok, id, erro}`.
 *
 * A chave em uso é do tipo "só enviar" (restricted): ela NÃO lista domínios nem
 * lê contatos, e é assim que deve ser. Se um dia precisar listar, é outra chave.
 */

const RESEND = "https://api.resend.com";

/** Remetente padrão. O domínio precisa estar verificado no Resend. */
export function remetentePadrao(): string {
  const cru =
    (process.env.EMAIL_FROM || "").trim() ||
    (process.env.RESEND_FROM_EMAIL || "").trim() ||
    "Mirai <nao-responda@miraitohope.com>";
  // O NOME QUE APARECE NA CAIXA DE ENTRADA (dono, 01/12/2026).
  // O endereço de envio tem de estar num domínio VERIFICADO no Resend — hoje é o
  // do Mapa Paper, porque `miraiassistant.com(.br)` ainda não foi verificado lá
  // (a API recusa com 403 "domain is not verified"). O nome, porém, é livre:
  // quem recebe lê "MIRAI OS" sem que o produto dependa da verificação.
  // Quando o domínio do Mirai for verificado, basta trocar EMAIL_FROM e tirar
  // EMAIL_NOME — nada muda no código.
  const nome = (process.env.EMAIL_NOME || "").trim() || "MIRAI OS";
  const dentro = cru.match(/<([^>]+)>/);
  const endereco = (dentro ? dentro[1] : cru).trim();
  return `${nome} <${endereco}>`;
}

/**
 * O REMETENTE DE CADA IDIOMA (dono, 01/12/2026: "miraiassistant.com pra gringo
 * e .com.br pra brasileiro").
 *
 * ATENÇÃO, ISTO AINDA NÃO PODE VALER: o Resend só entrega por domínio
 * VERIFICADO, e hoje só o do Mapa Paper está. Mandar de `@miraiassistant.com`
 * agora devolve 403 `domain is not verified`. Por isso o interruptor:
 * verificado o domínio no Resend (resend.com/domains + os registros de DNS),
 * basta `EMAIL_DOMINIO_PROPRIO=1` no ambiente e o endereço passa a ser o do
 * Mirai, sem tocar em código.
 */
export function remetenteDoIdioma(idioma: string): string {
  const en = String(idioma || "").toLowerCase().startsWith("en");
  const endereco = en ? "ola@miraiassistant.com" : "ola@miraiassistant.com.br";
  if ((process.env.EMAIL_DOMINIO_PROPRIO || "").trim() === "1") {
    return `MIRAI OS <${endereco}>`;
  }
  return remetentePadrao();
}

/** Endereço puro (sem nome), para quando só o e-mail importa. */
export function enderecoRemetente(): string {
  const cru =
    (process.env.EMAIL_FROM || "").trim() ||
    (process.env.RESEND_FROM_EMAIL || "").trim() ||
    "nao-responda@miraitohope.com";
  const dentro = cru.match(/<([^>]+)>/);
  return (dentro ? dentro[1] : cru).trim();
}

/** Para onde as respostas voltam (a caixa de gente de verdade, não a de disparo). */
export function respostaPara(): string {
  return (process.env.EMAIL_RESPOSTA || "").trim() || "marcospaulonascimentoguimaraes@gmail.com";
}

export type ResultadoEnvio =
  | { ok: true; id: string }
  | { ok: false; erro: string; status?: number };

export type Email = {
  para: string;
  assunto: string;
  html: string;
  /** versão em texto puro — quem não abre HTML (e alguns filtros) leem esta. */
  texto?: string;
  responderPara?: string;
  de?: string;
  /** rótulo para o log: nunca vai para o provedor. */
  etiqueta?: string;
};

/** Configurado? Sem isto a tela e a régua dizem a verdade em vez de falhar mudo. */
export function correioConfigurado(): boolean {
  return Boolean((process.env.RESEND_API_KEY || "").trim());
}

/**
 * Envia UM e-mail. Nunca lança: devolve o motivo.
 *
 * Retentativa: só em falha de rede/5xx e apenas UMA vez. Um 4xx (chave errada,
 * domínio não verificado, destinatário inválido) não melhora repetindo — repetir
 * só gasta o freio do provedor.
 */
export async function enviarEmail(e: Email): Promise<ResultadoEnvio> {
  const chave = (process.env.RESEND_API_KEY || "").trim();
  if (!chave) return { ok: false, erro: "RESEND_API_KEY não configurada neste app" };
  if (!e.para || !e.para.includes("@")) return { ok: false, erro: `destinatário inválido: ${e.para}` };

  const corpo = {
    from: e.de || remetentePadrao(),
    to: [e.para],
    subject: e.assunto,
    html: e.html,
    ...(e.texto ? { text: e.texto } : {}),
    reply_to: e.responderPara || respostaPara(),
  };

  let ultimo = "";
  let ultimoStatus: number | undefined;

  for (let t = 1; t <= 2; t++) {
    try {
      const r = await fetch(`${RESEND}/emails`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${chave}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(corpo),
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });

      const texto = await r.text();
      let d: Record<string, unknown> = {};
      try {
        d = texto ? (JSON.parse(texto) as Record<string, unknown>) : {};
      } catch {
        d = { cru: texto.slice(0, 300) };
      }

      if (r.ok && typeof d.id === "string") {
        return { ok: true, id: d.id };
      }

      ultimo = String(d.message || d.error || d.cru || `HTTP ${r.status}`);
      ultimoStatus = r.status;

      // 4xx não melhora repetindo.
      if (r.status >= 400 && r.status < 500) break;
    } catch (err) {
      ultimo = err instanceof Error ? err.message : "falha de rede";
      if (t === 1) await new Promise((r) => setTimeout(r, 800));
    }
  }

  console.warn(
    `[email] falhou${e.etiqueta ? ` (${e.etiqueta})` : ""} para ${e.para}: ${ultimo}`,
  );
  return { ok: false, erro: ultimo, status: ultimoStatus };
}

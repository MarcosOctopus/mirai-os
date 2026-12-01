"use client";

/**
 * /boas-vindas — ONBOARDING INTERATIVO DA ARCA (30/11/2026).
 *
 * Pedido do dono: "quando ela entra para ativar a conta, ensinando como ligar no
 * Claude ou no GPT, ou um prompt pra pedir aos agentes dele adicionar, e avisar
 * e mostrar o que ele consegue fazer e as vantagens".
 *
 * Cinco passos, cada um com uma ação só:
 *   1. o que é a Arca (sem promessa que não se cumpre)
 *   2. onde a pessoa quer ligar (Claude, ChatGPT, outro agente)
 *   3. como ligar, com o endereço real e o prompt pronto pra copiar
 *   4. o que ela pode fazer depois de ligada (as 21 ferramentas, por grupo)
 *   5. ativar a conta
 *
 * HONESTIDADE DE PROJETO: esta tela NÃO sabe se a pessoa conectou de verdade, e
 * não finge saber. O botão "testar" faz o SERVIDOR bater no MCP da Arca e mostra
 * o que voltou (no ar + descoberta de login). Quem confirma a conexão é a própria
 * pessoa, no botão do passo 5.
 *
 * Endereço: vem de /api/boas-vindas (mesmo ARCA_PUBLIC_URL do OAuth da Arca).
 */

import { useCallback, useEffect, useState } from "react";
import Shell from "@/components/dash/Shell";

type Registro = { email: string; inicio_em: string; passos: string[]; ativado_em?: string };
type Saude = { url: string; endpoint: string; no_ar: boolean; oauth: boolean; detalhe: string };

const URL_PADRAO = "https://arca.miraitohope.com/mcp";

const AGENTES = [
  {
    id: "claude",
    nome: "Claude",
    linha: "Conector personalizado, com login pelo Google",
    passos: [
      "Abra o Claude e vá em Configurações, depois Conectores.",
      "Clique em Adicionar conector personalizado.",
      "Nome: Arca. Endereço: cole o link abaixo.",
      "Clique em Conectar. Ele abre uma janela pedindo aprovação.",
      "Entre com a mesma conta Google que você usa aqui e autorize.",
    ],
    nota: "O nome do menu muda conforme a versão do Claude. Se não achar Conectores, procure por Connectors ou MCP.",
    precisaPrompt: false,
  },
  {
    id: "chatgpt",
    nome: "ChatGPT",
    linha: "Requer o modo de conectores ligado na conta",
    passos: [
      "Abra o ChatGPT e vá em Configurações, depois Conectores.",
      "Ligue o modo de desenvolvedor, que é onde ficam os conectores personalizados.",
      "Adicione um servidor MCP e cole o link abaixo.",
      "Autorize com a mesma conta Google que você usa aqui.",
    ],
    nota: "Em algumas contas esse menu aparece como Apps conectados. É o mesmo lugar.",
    precisaPrompt: false,
  },
  {
    id: "outro",
    nome: "Outro agente",
    linha: "Cursor, Cline, n8n, ou qualquer cliente MCP",
    passos: [
      "Cole o pedido abaixo no seu agente.",
      "Ele adiciona o servidor e lista as ferramentas sozinho.",
      "Quando pedir login, entre com a mesma conta Google que você usa aqui.",
    ],
    nota: "Serve para qualquer cliente que fale MCP por HTTP.",
    precisaPrompt: true,
  },
] as const;

const PODERES = [
  {
    titulo: "Achar o que você já sabe",
    itens: [
      ["buscar_acervo", "procura por palavra no acervo inteiro"],
      ["buscar_por_significado", "acha pelo sentido, mesmo com outras palavras"],
      ["buscar_memoria", "recupera o que já foi decidido e aprendido"],
      ["ler_nota", "abre a nota inteira, com o caminho"],
      ["listar_arquivos", "mostra o que existe numa pasta"],
    ],
  },
  {
    titulo: "Guardar sem sair da conversa",
    itens: [
      ["subir_arquivo", "sobe PDF, contrato ou proposta direto"],
      ["salvar_aprendizado", "transforma a conversa em nota do acervo"],
      ["registrar_decisao", "grava a decisão com contexto"],
      ["atualizar_aprendizado", "corrige ou completa uma nota existente"],
    ],
  },
  {
    titulo: "Organizar",
    itens: [
      ["mover_nota", "muda a nota de pasta"],
      ["renomear_nota", "renomeia sem perder o histórico"],
      ["excluir_nota", "manda para a lixeira, com volta"],
    ],
  },
  {
    titulo: "Ler suas fontes",
    itens: [
      ["drive_ler e drive_buscar", "lê e procura dentro do seu Drive"],
      ["github_ler e github_buscar", "lê código e procura nos repositórios"],
      ["github_issues", "traz as tarefas abertas"],
    ],
  },
] as const;

const VANTAGENS = [
  "A resposta vem com a fonte: o caminho da nota que sustentou aquilo.",
  "O contexto não recomeça do zero a cada conversa nova.",
  "Uma pergunta atravessa tudo que você já escreveu, não só o documento aberto.",
  "Cada empresa tem o próprio espaço. O acervo de um cliente não aparece no outro.",
  "O que a IA guarda fica no seu espaço, não dentro de um chat perdido.",
];

function copiar(texto: string): Promise<boolean> {
  try {
    return navigator.clipboard.writeText(texto).then(
      () => true,
      () => false,
    );
  } catch {
    return Promise.resolve(false);
  }
}

export default function BoasVindasPage() {
  const [passo, setPasso] = useState(0);
  const [registro, setRegistro] = useState<Registro | null>(null);
  const [endpoint, setEndpoint] = useState(URL_PADRAO);
  const [agente, setAgente] = useState<string>("claude");
  const [saude, setSaude] = useState<Saude | null>(null);
  const [testando, setTestando] = useState(false);
  const [copiado, setCopiado] = useState("");
  const [erro, setErro] = useState("");

  const TOTAL = 5;

  const enviar = useCallback(async (corpo: Record<string, unknown>) => {
    const r = await fetch("/api/boas-vindas", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corpo),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d?.erro || `falhou (${r.status})`);
    return d as { ok: boolean; registro: Registro };
  }, []);

  useEffect(() => {
    fetch("/api/boas-vindas", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setRegistro(d.registro || null);
        setEndpoint(d.arca?.endpoint || URL_PADRAO);
        const vistos = Array.isArray(d.registro?.passos) ? d.registro.passos : [];
        // retoma de onde parou, sem pular o que ainda não foi visto
        const ordem = ["boas-vindas", "escolher", "conectar", "poderes", "ativar"];
        const ultimo = ordem.reduce((acc, p, i) => (vistos.includes(p) ? Math.max(acc, i) : acc), 0);
        setPasso(ultimo);
      })
      .catch(() => setErro("não consegui ler seu progresso agora"));
  }, []);

  const marcarPasso = useCallback(
    async (nome: string) => {
      try {
        const d = await enviar({ passo: nome });
        setRegistro(d.registro);
      } catch {
        // o avanço da tela não depende do registro; só fica sem memória
      }
    },
    [enviar],
  );

  async function irPara(destino: number, nome?: string) {
    if (nome) await marcarPasso(nome);
    setPasso(Math.max(0, Math.min(TOTAL - 1, destino)));
    setErro("");
  }

  async function testar() {
    setTestando(true);
    setErro("");
    try {
      const r = await fetch("/api/boas-vindas?teste=1", { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d?.erro || "o teste não rodou");
      setSaude(d.saude || null);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setTestando(false);
    }
  }

  async function copiarTexto(chave: string, texto: string) {
    const ok = await copiar(texto);
    if (ok) {
      setCopiado(chave);
      setTimeout(() => setCopiado(""), 2200);
    } else {
      setErro("o navegador não deixou copiar. Selecione o texto e copie na mão.");
    }
  }

  async function ativar() {
    try {
      const d = await enviar({ passo: "ativar" });
      setRegistro(d.registro);
      setPasso(4);
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  const escolhido = AGENTES.find((a) => a.id === agente) || AGENTES[0];
  const promptAgente = `Adicione um servidor MCP remoto no meu ambiente e deixe ele disponível para as próximas conversas.

Servidor: ${endpoint}
Transporte: HTTP (streamable), protocolo JSON-RPC 2.0
Autenticação: OAuth 2.1 com descoberta automática (o próprio servidor informa o endereço de login). Quando pedir autorização, abra a janela e entre com a minha conta Google.
Nome para exibir: Arca.

Depois de conectar, liste as ferramentas que esse servidor expõe e me mostre apenas o nome e uma linha de descrição de cada uma. Não invente ferramenta que não apareceu na lista.`;

  return (
    <Shell titulo="Primeiros passos">
      <div className="mx-auto flex w-full max-w-[880px] flex-col gap-5 px-1 py-2">
        {/* progresso */}
        <div className="flex items-center gap-2">
          {Array.from({ length: TOTAL }).map((_, i) => (
            <div
              key={i}
              className={`h-[3px] flex-1 rounded-full transition-colors ${
                i < passo ? "bg-dash-brand/70" : i === passo ? "bg-dash-brand" : "bg-dash-hair/[0.16]"
              }`}
            />
          ))}
        </div>
        <p className="text-[11px] uppercase tracking-[0.16em] text-dash-dim">
          Passo {passo + 1} de {TOTAL}
        </p>

        {erro && (
          <p className="rounded-[12px] border border-dash-hair/[0.16] bg-dash-raise px-4 py-3 text-[13px] text-dash-fg/85">
            {erro}
          </p>
        )}

        {/* ── 1. o que é ─────────────────────────────────────────────────── */}
        {passo === 0 && (
          <section className="rounded-[24px] border border-dash-hair/[0.12] bg-dash-raise/40 p-7">
            <h1 className="text-[26px] leading-[1.2] text-dash-fg">Sua Arca é o que você já sabe.</h1>
            <p className="mt-3 max-w-[640px] text-[14.5px] leading-[1.65] text-dash-muted">
              Não é um chat novo. É o lugar onde ficam seus documentos, contratos, propostas, reuniões e
              decisões, organizados de um jeito que a inteligência artificial consegue ler.
            </p>
            <p className="mt-3 max-w-[640px] text-[14.5px] leading-[1.65] text-dash-muted">
              A partir de agora, o Claude ou o ChatGPT que você já usa podem consultar esse acervo e
              guardar coisas nele. Você deixa de explicar o contexto a cada conversa.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                onClick={() => void irPara(1, "boas-vindas")}
                className="h-11 rounded-[12px] bg-dash-brand px-5 text-[14px] font-medium text-dash-side"
              >
                Começar
              </button>
              <a href="/dashboard/arca" className="text-[13px] text-dash-dim hover:text-dash-fg">
                pular por agora
              </a>
            </div>
          </section>
        )}

        {/* ── 2. onde ligar ─────────────────────────────────────────────── */}
        {passo === 1 && (
          <section className="rounded-[24px] border border-dash-hair/[0.12] bg-dash-raise/40 p-7">
            <h1 className="text-[22px] text-dash-fg">Onde você quer ligar a Arca?</h1>
            <p className="mt-2 text-[13.5px] text-dash-muted">
              Pode ligar em mais de um depois. Escolha um para começar.
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {AGENTES.map((a) => (
                <button
                  key={a.id}
                  onClick={() => setAgente(a.id)}
                  className={`flex flex-col gap-1 rounded-[16px] border p-4 text-left transition ${
                    agente === a.id
                      ? "border-dash-brand/70 bg-dash-brand/[0.07]"
                      : "border-dash-hair/[0.14] hover:border-dash-hair/[0.28]"
                  }`}
                >
                  <span className="text-[15px] text-dash-fg">{a.nome}</span>
                  <span className="text-[11.5px] leading-[1.5] text-dash-muted">{a.linha}</span>
                </button>
              ))}
            </div>
            <div className="mt-6 flex items-center gap-3">
              <button
                onClick={() => void irPara(2, "escolher")}
                className="h-11 rounded-[12px] bg-dash-brand px-5 text-[14px] font-medium text-dash-side"
              >
                Continuar com {escolhido.nome}
              </button>
              <button onClick={() => void irPara(0)} className="text-[13px] text-dash-dim hover:text-dash-fg">
                voltar
              </button>
            </div>
          </section>
        )}

        {/* ── 3. como ligar ─────────────────────────────────────────────── */}
        {passo === 2 && (
          <section className="rounded-[24px] border border-dash-hair/[0.12] bg-dash-raise/40 p-7">
            <h1 className="text-[22px] text-dash-fg">Ligar no {escolhido.nome}</h1>

            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-[12px] border border-dash-hair/[0.14] bg-dash-bg/60 px-4 py-3">
              <code className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-dash-fg">{endpoint}</code>
              <button
                onClick={() => void copiarTexto("url", endpoint)}
                className="rounded-full border border-dash-hair/[0.2] px-3 py-[5px] text-[11.5px] text-dash-fg"
              >
                {copiado === "url" ? "copiado" : "copiar endereço"}
              </button>
            </div>

            <ol className="mt-5 space-y-2.5">
              {escolhido.passos.map((p, i) => (
                <li key={i} className="flex gap-3 text-[13.5px] leading-[1.6] text-dash-muted">
                  <span className="mt-[2px] flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-dash-hair/[0.2] text-[11px] text-dash-dim">
                    {i + 1}
                  </span>
                  <span>{p}</span>
                </li>
              ))}
            </ol>

            <p className="mt-4 rounded-[12px] border border-dash-hair/[0.1] bg-dash-raise px-4 py-2.5 text-[12px] leading-[1.55] text-dash-dim">
              {escolhido.nota}
            </p>

            {escolhido.precisaPrompt && (
              <div className="mt-4">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-dash-dim">pedido pronto</p>
                  <button
                    onClick={() => void copiarTexto("prompt", promptAgente)}
                    className="rounded-full border border-dash-hair/[0.2] px-3 py-[4px] text-[11.5px] text-dash-fg"
                  >
                    {copiado === "prompt" ? "copiado" : "copiar"}
                  </button>
                </div>
                <pre className="mt-2 max-h-[220px] overflow-auto rounded-[12px] border border-dash-hair/[0.12] bg-dash-bg/70 p-4 text-[11.5px] leading-[1.6] whitespace-pre-wrap text-dash-muted">
                  {promptAgente}
                </pre>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                onClick={() => void testar()}
                disabled={testando}
                className="h-10 rounded-[12px] border border-dash-hair/[0.2] px-4 text-[13px] text-dash-fg disabled:opacity-50"
              >
                {testando ? "conferindo…" : "testar se o servidor responde"}
              </button>
              {saude && (
                <span className={`text-[12.5px] ${saude.no_ar ? "text-dash-fg" : "text-dash-muted"}`}>
                  {saude.no_ar ? "no ar" : "sem resposta"} · {saude.detalhe}
                </span>
              )}
            </div>

            <div className="mt-6 flex items-center gap-3">
              <button
                onClick={() => void irPara(3, "conectar")}
                className="h-11 rounded-[12px] bg-dash-brand px-5 text-[14px] font-medium text-dash-side"
              >
                Já liguei, continuar
              </button>
              <button onClick={() => void irPara(1)} className="text-[13px] text-dash-dim hover:text-dash-fg">
                voltar
              </button>
            </div>
          </section>
        )}

        {/* ── 4. o que dá pra fazer ─────────────────────────────────────── */}
        {passo === 3 && (
          <section className="rounded-[24px] border border-dash-hair/[0.12] bg-dash-raise/40 p-7">
            <h1 className="text-[22px] text-dash-fg">O que fica possível agora</h1>
            <p className="mt-2 text-[13.5px] text-dash-muted">
              São 21 ferramentas. Você não precisa decorar nenhuma: seu agente escolhe sozinho, pelo que
              você pede. Aqui está só o mapa.
            </p>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {PODERES.map((g) => (
                <div key={g.titulo} className="rounded-[16px] border border-dash-hair/[0.12] p-4">
                  <p className="text-[13px] text-dash-fg">{g.titulo}</p>
                  <ul className="mt-2 space-y-1.5">
                    {g.itens.map(([nome, desc]) => (
                      <li key={nome} className="text-[11.5px] leading-[1.5] text-dash-muted">
                        <code className="font-mono text-dash-fg/85">{nome}</code>
                        <span className="text-dash-dim"> · {desc}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div className="mt-5 rounded-[16px] border border-dash-hair/[0.12] p-4">
              <p className="text-[13px] text-dash-fg">Por que isso muda o dia</p>
              <ul className="mt-2 space-y-1.5">
                {VANTAGENS.map((v) => (
                  <li key={v} className="flex gap-2 text-[12px] leading-[1.55] text-dash-muted">
                    <span className="mt-[7px] h-[3px] w-[3px] shrink-0 rounded-full bg-dash-brand" />
                    <span>{v}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-6 flex items-center gap-3">
              <button
                onClick={() => void irPara(4, "poderes")}
                className="h-11 rounded-[12px] bg-dash-brand px-5 text-[14px] font-medium text-dash-side"
              >
                Ativar minha conta
              </button>
              <button onClick={() => void irPara(2)} className="text-[13px] text-dash-dim hover:text-dash-fg">
                voltar
              </button>
            </div>
          </section>
        )}

        {/* ── 5. ativar ─────────────────────────────────────────────────── */}
        {passo === 4 && (
          <section className="rounded-[24px] border border-dash-hair/[0.12] bg-dash-raise/40 p-7">
            {registro?.ativado_em ? (
              <>
                <h1 className="text-[22px] text-dash-fg">Conta ativada.</h1>
                <p className="mt-2 text-[13.5px] text-dash-muted">
                  Sua Arca está de pé. Daqui pra frente, quanto mais você guardar, mais útil ela fica.
                </p>
                <div className="mt-5 rounded-[16px] border border-dash-hair/[0.12] p-4">
                  <p className="text-[12px] uppercase tracking-[0.14em] text-dash-dim">primeiro pedido, copie e cole</p>
                  <pre className="mt-2 whitespace-pre-wrap text-[12.5px] leading-[1.6] text-dash-muted">
                    {`Use a Arca. Rode buscar_acervo e buscar_por_significado com o termo "proposta" e me diga o que você encontrou, com o caminho de cada nota.`}
                  </pre>
                  <button
                    onClick={() =>
                      void copiarTexto(
                        "primeiro",
                        'Use a Arca. Rode buscar_acervo e buscar_por_significado com o termo "proposta" e me diga o que você encontrou, com o caminho de cada nota.',
                      )
                    }
                    className="mt-3 rounded-full border border-dash-hair/[0.2] px-3 py-[5px] text-[11.5px] text-dash-fg"
                  >
                    {copiado === "primeiro" ? "copiado" : "copiar pedido"}
                  </button>
                </div>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <a
                    href="/dashboard/arca"
                    className="inline-flex h-11 items-center rounded-[12px] bg-dash-brand px-5 text-[14px] font-medium text-dash-side"
                  >
                    Ir para a Arca
                  </a>
                  <a href="/dashboard/acervo" className="text-[13px] text-dash-dim hover:text-dash-fg">
                    ver meu acervo
                  </a>
                </div>
              </>
            ) : (
              <>
                <h1 className="text-[22px] text-dash-fg">Ativar a conta</h1>
                <p className="mt-2 max-w-[560px] text-[13.5px] leading-[1.6] text-dash-muted">
                  Ativar aqui significa marcar que você terminou a configuração. Nada é cobrado por isso e
                  nada é apagado. Você pode voltar a esta tela quando quiser, pelo menu.
                </p>
                <ul className="mt-4 space-y-2">
                  {[
                    ["Li o que é a Arca", true],
                    [`Escolhi onde ligar (${escolhido.nome})`, true],
                    ["Liguei o conector e autorizei com o Google", false],
                  ].map(([texto, feito]) => (
                    <li key={String(texto)} className="flex items-center gap-2 text-[13px] text-dash-muted">
                      <span
                        className={`flex h-4 w-4 items-center justify-center rounded-[4px] border text-[9px] ${
                          feito ? "border-dash-brand bg-dash-brand text-dash-side" : "border-dash-hair/[0.3]"
                        }`}
                      >
                        {feito ? "✓" : ""}
                      </span>
                      {texto}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[11.5px] text-dash-dim">
                  O último item é você quem confirma. Eu não consigo ver se a janela do Google abriu na sua
                  máquina, e prefiro não fingir que vejo.
                </p>
                <div className="mt-6 flex items-center gap-3">
                  <button
                    onClick={() => void ativar()}
                    className="h-11 rounded-[12px] bg-dash-brand px-5 text-[14px] font-medium text-dash-side"
                  >
                    Confirmar e ativar
                  </button>
                  <button onClick={() => void irPara(2)} className="text-[13px] text-dash-dim hover:text-dash-fg">
                    voltar para a conexão
                  </button>
                </div>
              </>
            )}
          </section>
        )}
      </div>
    </Shell>
  );
}
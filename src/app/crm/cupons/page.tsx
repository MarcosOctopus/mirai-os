"use client";

/**
 * /crm/cupons — CRIADOR DE CUPOM DE DESCONTO (30/11/2026, multi-plano em 01/12/2026).
 *
 * COMO FUNCIONA (é o que a tela precisa dizer sem mentir):
 * o Asaas NÃO tem cupom. O que ele tem é LINK DE PAGAMENTO com valor fixo. Então
 * cada plano escolhido cria um link próprio, com o valor já descontado, e todos
 * ficam sob o mesmo código. O plano continua vindo do `externalReference`
 * ("<plano>|<codigo>"), mantendo a doutrina: quem liga o plano é o webhook.
 *
 * MULTI-PLANO (pedido do dono: "checks ao lado e um 'todos' que marca todos"):
 * os planos são uma lista com caixinha de marcar, mais um "Todos" que marca e
 * desmarca tudo de uma vez. A tela AVISA quantos links serão criados — porque 4
 * planos são 4 links, e isso não é detalhe escondido.
 *
 * CONSEQUÊNCIA: o link é RECURRENT, então o desconto vale ENQUANTO a assinatura
 * existir. Não é "só no primeiro mês" — a tela avisa isso em cima do formulário.
 *
 * Leitura:  GET  /api/crm/cupons            | POST /api/crm/cupons
 * Desligar: POST /api/crm/cupons/{codigo}   (desliga TODOS os links do código)
 */

import { useCallback, useEffect, useMemo, useState } from "react";

import Shell from "@/components/dash/Shell";

type PlanoDoLink = {
  plan_id: string;
  preco_cheio_centavos: number;
  preco_final_centavos: number;
  link: string | null;
  asaas_link_id?: string | null;
  ativo: boolean;
};

type Cupom = {
  codigo: string;
  tipo?: "link" | "resgate";
  desconto_tipo: "percent" | "valor";
  desconto: number;
  expira_em: string | null;
  criado_em?: string | null;
  libera_dias?: number | null;
  usos?: number;
  usos_max?: number | null;
  ativo: boolean;
  planos: PlanoDoLink[];
};

type Plano = { plan_id: string; nome?: string; name?: string; preco_centavos?: number };

const PLANOS_DO_LINK = ["mirai_basico", "mirai_intermediario", "mirai_profissional", "mirai_avancado"];

const ROTULO_PLANO: Record<string, string> = {
  mirai_basico: "Básico",
  mirai_intermediario: "Intermediário",
  mirai_profissional: "Profissional",
  mirai_avancado: "Avançado",
};

function reais(centavos?: number | null) {
  return (Number(centavos || 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Caixinha de marcar no desenho do painel (o input nativo não combina aqui). */
function Caixa({ marcado }: { marcado: boolean }) {
  return (
    <span
      className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border text-[11px] transition ${
        marcado ? "border-[#E85002] bg-[#E85002] text-[#0A0A0A]" : "border-[#3a3a3a]"
      }`}
    >
      {marcado ? "✓" : ""}
    </span>
  );
}

export default function CuponsPage() {
  const [conta, setConta] = useState<{ nome?: string; email?: string } | null>(null);
  const [cupons, setCupons] = useState<Cupom[]>([]);
  const [planos, setPlanos] = useState<Plano[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  const [codigo, setCodigo] = useState("");
  // TIPO DO CUPOM (01/12/2026): antes o tipo era DEDUZIDO (100% virava resgate).
  // O dono pediu para ESCOLHER: dois caminhos no mesmo formulário.
  //   desconto → link de pagamento com o valor abatido
  //   resgate  → código que libera o plano sem passar pelo gateway (é 100%)
  const [modo, setModo] = useState<"desconto" | "resgate">("desconto");
  const [escolhidos, setEscolhidos] = useState<string[]>([...PLANOS_DO_LINK]);
  const [tipo, setTipo] = useState<"percent" | "valor">("percent");
  const [desconto, setDesconto] = useState("20");
  const [expira, setExpira] = useState("");
  // Campos do cupom de resgate. Só aparecem no modo resgate.
  const [liberaDias, setLiberaDias] = useState("30");
  const [semPrazo, setSemPrazo] = useState(false);
  const [usosMax, setUsosMax] = useState("");
  const [criado, setCriado] = useState<Cupom | null>(null);
  const [copiado, setCopiado] = useState("");

  const carregar = useCallback(async () => {
    // Cada leitura falha por conta própria (01/12/2026). Antes, um erro nos
    // cupons derrubava o carregamento inteiro e o seletor de Plano ficava VAZIO
    // sem explicação — o dono viu exatamente isso. Agora a lista de planos
    // sobrevive mesmo com a cobrança fora do ar, e o recado diz o que falhou.
    setErro("");
    const [rc, rp] = await Promise.allSettled([
      fetch("/api/crm/cupons", { cache: "no-store" }),
      fetch("/api/admin/planos?acao=planos", { cache: "no-store" }),
    ]);

    const falhas: string[] = [];

    if (rc.status === "fulfilled") {
      const dc = await rc.value.json().catch(() => ({}));
      if (rc.value.ok) setCupons(Array.isArray(dc?.cupons) ? dc.cupons : []);
      else falhas.push(dc?.error || `cupons: ${rc.value.status}`);
    } else {
      falhas.push("cupons: não consegui falar com o servidor");
    }

    let doCatalogo: Plano[] = [];
    if (rp.status === "fulfilled") {
      const dp = await rp.value.json().catch(() => ({}));
      const lista: Plano[] = Array.isArray(dp) ? dp : Array.isArray(dp?.planos) ? dp.planos : [];
      doCatalogo = lista.filter((p) => PLANOS_DO_LINK.includes(p.plan_id));
      if (!rp.value.ok && lista.length === 0) falhas.push(dp?.error || `planos: ${rp.value.status}`);
    } else {
      falhas.push("planos: não consegui falar com o servidor");
    }
    // Sem catálogo do servidor, o formulário ainda funciona com os quatro planos
    // que aceitam link de pagamento — melhor que um campo vazio e mudo.
    setPlanos(doCatalogo.length ? doCatalogo : PLANOS_DO_LINK.map((id) => ({ plan_id: id })));

    if (falhas.length) setErro(falhas.join(" · "));
    setCarregando(false);
  }, []);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setConta(d?.conta || d?.usuario || d || null))
      .catch(() => setConta(null));
    void carregar();
  }, [carregar]);

  const todosMarcados = escolhidos.length === PLANOS_DO_LINK.length;
  const numero = useMemo(() => Number(desconto.replace(",", ".")) || 0, [desconto]);

  function alternar(planId: string) {
    setEscolhidos((atual) =>
      atual.includes(planId) ? atual.filter((p) => p !== planId) : [...atual, planId],
    );
  }

  function alternarTodos() {
    setEscolhidos(todosMarcados ? [] : [...PLANOS_DO_LINK]);
  }

  /** Prévia: o preço de cada plano escolhido, já com o desconto. */
  const previa = useMemo(() => {
    const cheioDe = (pid: string) => Number(planos.find((p) => p.plan_id === pid)?.preco_centavos || 0);
    // No resgate o preço final é zero por definição, não depende de porcentagem.
    if (modo === "resgate") {
      return escolhidos.map((pid) => ({ plan_id: pid, cheio: cheioDe(pid), final: 0 }));
    }
    if (!numero) return [];
    return escolhidos.map((pid) => {
      const cheio = cheioDe(pid);
      const final =
        tipo === "percent" ? Math.round((cheio * (100 - numero)) / 100) : cheio - Math.round(numero * 100);
      return { plan_id: pid, cheio, final };
    });
  }, [escolhidos, planos, numero, tipo, modo]);

  /** O tipo agora é ESCOLHIDO no topo do formulário, não deduzido do desconto. */
  const ehResgate = modo === "resgate";

  const podeCriar = ehResgate
    ? codigo.trim().length >= 3 && escolhidos.length > 0
    : codigo.trim().length >= 3 &&
      escolhidos.length > 0 &&
      previa.length > 0 &&
      previa.every((p) => p.final >= 500);

  async function criar() {
    setSalvando(true);
    setErro("");
    setAviso("");
    setCriado(null);
    try {
      const r = await fetch("/api/crm/cupons", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          codigo,
          plan_ids: escolhidos,
          // No resgate o desconto é sempre 100%: é o que zera o preço.
          desconto_tipo: ehResgate ? "percent" : tipo,
          desconto: ehResgate ? 100 : tipo === "percent" ? Math.round(numero) : numero,
          expira_em: expira || null,
          tipo: ehResgate ? "resgate" : "link",
          libera_dias: ehResgate && !semPrazo ? Number(liberaDias) || 30 : null,
          usos_max: ehResgate && usosMax.trim() ? Number(usosMax) : null,
        }),
      });
      const corpo = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(corpo?.error || `falhou (${r.status})`);
      setCriado(corpo as Cupom);
      if (corpo?.tipo === "resgate") {
        setAviso(
          `Cupom de resgate ${corpo.codigo} criado. Ele não tem link de pagamento: a pessoa digita o código em Resgatar código.`,
        );
      } else {
        const quantos = corpo?.planos?.length || 0;
        setAviso(
          quantos > 1
            ? `Cupom ${corpo.codigo} criado para ${quantos} planos. Cada plano tem o seu link, todos com o mesmo código.`
            : `Cupom ${corpo.codigo} criado. O link já está valendo.`,
        );
      }
      setCodigo("");
      await carregar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  async function desativar(c: Cupom) {
    const quantos = c.planos?.length || 0;
    if (!confirm(`Desligar o cupom ${c.codigo}? ${quantos} link(s) deixam de aceitar pagamento.`)) return;
    setErro("");
    try {
      const r = await fetch(`/api/crm/cupons/${encodeURIComponent(c.codigo)}`, { method: "POST" });
      const corpo = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(corpo?.error || `falhou (${r.status})`);
      if (corpo?.aviso) setAviso(`Desligado aqui. Aviso do gateway: ${corpo.aviso}`);
      else setAviso(`Cupom ${c.codigo} desligado (aqui e no gateway).`);
      await carregar();
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  async function copiar(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(link);
      setTimeout(() => setCopiado(""), 2000);
    } catch {
      setErro("o navegador não deixou copiar — selecione o link e copie na mão");
    }
  }

  return (
    <Shell titulo="Cupons" usuario={{ nome: conta?.nome, email: conta?.email, ehDono: true }}>
      <div className="flex flex-col gap-6 px-4 py-6 md:px-8">
        <div>
          <h1 className="text-[22px] font-semibold text-[#F9F9F9]">Cupom de desconto</h1>
          <p className="mt-1 max-w-[860px] text-[14px] text-[#A7A7A7]">
            O cupom cria um <span className="text-[#F9F9F9]">link de pagamento próprio por plano</span>, com o
            valor já descontado. O plano liga sozinho quando o pagamento entra. O desconto vale enquanto a
            assinatura existir, não só no primeiro mês.
          </p>
        </div>

        {erro ? (
          <div className="flex flex-wrap items-center gap-3 rounded-[14px] border border-[#7a2b12] bg-[#1a0d08] px-4 py-3 text-[13px] text-[#ffb59a]">
            <span className="min-w-0 flex-1">{erro}</span>
            {/* Botão de re-tentar (01/12/2026): sem ele, um tropeço de rede deixava
                o aviso fixo na tela e só recarregando a página inteira. */}
            <button
              type="button"
              onClick={() => {
                setCarregando(true);
                void carregar();
              }}
              className="shrink-0 rounded-[10px] border border-[#7a2b12] px-3 py-1.5 text-[12px] text-[#ffd9cc] hover:bg-[#24120b]"
            >
              {carregando ? "tentando…" : "tentar de novo"}
            </button>
          </div>
        ) : null}
        {aviso ? (
          <div className="rounded-[14px] border border-[#1f4d33] bg-[#0b1712] px-4 py-3 text-[13px] text-[#9fe3bd]">
            {aviso}
          </div>
        ) : null}

        <div className="grid gap-5 lg:grid-cols-[minmax(320px,440px)_1fr]">
          <section className="rounded-[16px] border border-[#333] bg-[#0A0A0A] p-5">
            <h2 className="text-[13px] uppercase tracking-[0.14em] text-[#646464]">Novo cupom</h2>

            {/* ── tipo do cupom: dois caminhos, escolhidos aqui ─────────────── */}
            <div className="mt-3 grid grid-cols-2 gap-2 rounded-[12px] bg-[#111] p-1">
              {(
                [
                  { id: "desconto", titulo: "Desconto", linha: "link com valor abatido" },
                  { id: "resgate", titulo: "Resgate", linha: "libera de graça" },
                ] as const
              ).map((m) => {
                const ativo = modo === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setModo(m.id);
                      setErro("");
                    }}
                    className={`flex flex-col items-start gap-0.5 rounded-[9px] px-3 py-2 text-left transition ${
                      ativo ? "bg-[#E85002] text-[#0A0A0A]" : "text-[#A7A7A7] hover:bg-[#181818]"
                    }`}
                  >
                    <span className="text-[13.5px] font-medium">{m.titulo}</span>
                    <span className={`text-[11px] ${ativo ? "text-[#0A0A0A]/75" : "text-[#646464]"}`}>
                      {m.linha}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] text-[#A7A7A7]">Código</span>
                <input
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                  placeholder="BLACK50"
                  maxLength={16}
                  className="h-11 rounded-[12px] border border-[#333] bg-[#111] px-3 font-mono text-[14px] tracking-[0.08em] text-[#F9F9F9] outline-none focus:border-[#E85002]"
                />
                <span className="text-[11px] text-[#646464]">
                  3 a 16 letras/números. É o que o cliente digita na divulgação.
                </span>
              </label>

              {/* ── planos: caixinha em cada um + "Todos" ─────────────────── */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] text-[#A7A7A7]">Planos em que o cupom vale</span>
                  <span className="text-[11px] text-[#646464]">
                    {escolhidos.length} de {PLANOS_DO_LINK.length}
                  </span>
                </div>

                <div className="overflow-hidden rounded-[12px] border border-[#333] bg-[#111]">
                  <button
                    type="button"
                    onClick={alternarTodos}
                    className="flex w-full items-center gap-3 border-b border-[#262626] px-3 py-2.5 text-left hover:bg-[#161616]"
                  >
                    <Caixa marcado={todosMarcados} />
                    <span className="text-[13.5px] font-medium text-[#F9F9F9]">Todos</span>
                    <span className="ml-auto text-[11px] text-[#646464]">
                      {todosMarcados ? "os quatro marcados" : "marcar os quatro"}
                    </span>
                  </button>

                  {planos.map((p) => {
                    const marcado = escolhidos.includes(p.plan_id);
                    return (
                      <button
                        key={p.plan_id}
                        type="button"
                        onClick={() => alternar(p.plan_id)}
                        className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-[#161616]"
                      >
                        <Caixa marcado={marcado} />
                        <span className={`text-[13.5px] ${marcado ? "text-[#F9F9F9]" : "text-[#8a8a8a]"}`}>
                          {ROTULO_PLANO[p.plan_id] || p.nome || p.name || p.plan_id}
                        </span>
                        {p.preco_centavos ? (
                          <span className="ml-auto text-[11.5px] text-[#646464]">{reais(p.preco_centavos)}</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                <span className="text-[11px] text-[#646464]">
                  Cada plano marcado gera o seu próprio link de pagamento, todos com o mesmo código.
                </span>
              </div>

              {!ehResgate ? (
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[12px] text-[#A7A7A7]">Desconto em</span>
                    <select
                      value={tipo}
                      onChange={(e) => setTipo(e.target.value as "percent" | "valor")}
                      className="h-11 rounded-[12px] border border-[#333] bg-[#111] px-3 text-[14px] text-[#F9F9F9] outline-none focus:border-[#E85002]"
                    >
                      <option value="percent">% (porcentagem)</option>
                      <option value="valor">R$ (valor fixo)</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[12px] text-[#A7A7A7]">
                      {tipo === "percent" ? "Percentual" : "Reais"}
                    </span>
                    <input
                      value={desconto}
                      onChange={(e) => setDesconto(e.target.value)}
                      inputMode="decimal"
                      className="h-11 rounded-[12px] border border-[#333] bg-[#111] px-3 text-[14px] text-[#F9F9F9] outline-none focus:border-[#E85002]"
                    />
                  </label>
                </div>
              ) : (
                <p className="rounded-[12px] border border-[#1f4d33] bg-[#0b1712] px-3 py-2.5 text-[12px] leading-[1.55] text-[#9fe3bd]">
                  Cupom de resgate é 100% por definição: o plano libera sem cobrança, então não há desconto a
                  escolher.
                </p>
              )}

              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] text-[#A7A7A7]">Vale até (opcional)</span>
                <input
                  type="date"
                  value={expira}
                  onChange={(e) => setExpira(e.target.value)}
                  className="h-11 rounded-[12px] border border-[#333] bg-[#111] px-3 text-[14px] text-[#F9F9F9] outline-none focus:border-[#E85002]"
                />
              </label>

              {previa.length > 0 ? (
                <div
                  className={`rounded-[12px] border px-3 py-2.5 ${
                    ehResgate ? "border-[#1f4d33] bg-[#0b1712]" : "border-[#333] bg-[#111]"
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.12em] text-[#646464]">
                    <span>{ehResgate ? "Cupom de resgate" : "Como fica"}</span>
                    <span>{ehResgate ? "sem link de pagamento" : `${previa.length} link(s)`}</span>
                  </div>
                  <div className="mt-1.5 flex flex-col gap-1">
                    {previa.map((p) => (
                      <div key={p.plan_id} className="flex items-center justify-between text-[13px]">
                        <span className="text-[#A7A7A7]">{ROTULO_PLANO[p.plan_id] || p.plan_id}</span>
                        {ehResgate ? (
                          <span className="font-medium text-[#9fe3bd]">grátis</span>
                        ) : (
                          <span>
                            <span className="text-[#6f6f6f] line-through">{reais(p.cheio)}</span>
                            <span className="mx-2 text-[#646464]">→</span>
                            <span
                              className={`font-medium ${p.final < 500 ? "text-[#ff9f8a]" : "text-[#E85002]"}`}
                            >
                              {reais(p.final)}
                            </span>
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                  {ehResgate ? (
                    <p className="mt-2 text-[11px] leading-[1.5] text-[#9fe3bd]">
                      Não existe link de pagamento de graça (o gateway cobra no mínimo R$ 5,00). Este código
                      libera o plano pelo plano de controle, sem cobrança.
                    </p>
                  ) : previa.some((p) => p.final < 500) ? (
                    <p className="mt-2 text-[11px] text-[#ff9f8a]">
                      Um dos planos ficaria abaixo de R$ 5,00, e o gateway não aceita link abaixo disso. Para
                      liberar de graça, use 100%.
                    </p>
                  ) : null}
                </div>
              ) : null}

              {/* ── campos que só existem no cupom de 100% ───────────────── */}
              {ehResgate ? (
                <div className="flex flex-col gap-3 rounded-[12px] border border-[#1f4d33] bg-[#0b1712] px-3 py-3">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1.5">
                      <span className="text-[12px] text-[#A7A7A7]">Libera por (dias)</span>
                      <input
                        value={semPrazo ? "" : liberaDias}
                        onChange={(e) => setLiberaDias(e.target.value)}
                        disabled={semPrazo}
                        inputMode="numeric"
                        placeholder="30"
                        className="h-11 rounded-[12px] border border-[#333] bg-[#111] px-3 text-[14px] text-[#F9F9F9] outline-none focus:border-[#E85002] disabled:opacity-40"
                      />
                    </label>
                    <label className="flex flex-col gap-1.5">
                      <span className="text-[12px] text-[#A7A7A7]">Limite de resgates</span>
                      <input
                        value={usosMax}
                        onChange={(e) => setUsosMax(e.target.value)}
                        inputMode="numeric"
                        placeholder="sem limite"
                        className="h-11 rounded-[12px] border border-[#333] bg-[#111] px-3 text-[14px] text-[#F9F9F9] outline-none focus:border-[#E85002]"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSemPrazo((v) => !v)}
                    className="flex items-center gap-3 text-left"
                  >
                    <span
                      className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border text-[11px] ${
                        semPrazo ? "border-[#E85002] bg-[#E85002] text-[#0A0A0A]" : "border-[#3a3a3a]"
                      }`}
                    >
                      {semPrazo ? "✓" : ""}
                    </span>
                    <span className="text-[12.5px] text-[#A7A7A7]">Sem prazo (fica até eu cancelar)</span>
                  </button>
                </div>
              ) : null}

              <button
                onClick={criar}
                disabled={salvando || !podeCriar}
                className="h-11 rounded-[12px] bg-[#E85002] px-4 text-[14px] font-medium text-[#0A0A0A] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {salvando
                  ? ehResgate
                    ? "Criando o código…"
                    : "Criando no gateway…"
                  : ehResgate
                    ? "Criar cupom de resgate"
                    : escolhidos.length > 1
                      ? `Criar cupom e ${escolhidos.length} links`
                      : "Criar cupom e link"}
              </button>
            </div>
          </section>

          <section className="flex flex-col gap-4">
            {criado?.planos?.length ? (
              criado.tipo === "resgate" ? (
                <div className="rounded-[16px] border border-[#1f4d33] bg-[#0b1712] p-5">
                  <div className="text-[13px] uppercase tracking-[0.14em] text-[#9fe3bd]">Cupom de resgate</div>
                  <div className="mt-2 flex items-center gap-3">
                    <span className="font-mono text-[22px] tracking-[0.12em] text-[#F9F9F9]">
                      {criado.codigo}
                    </span>
                    <button
                      onClick={() => copiar(criado.codigo)}
                      className="rounded-[8px] border border-[#2c5a42] px-2.5 py-[3px] text-[11px] text-[#F9F9F9]"
                    >
                      {copiado === criado.codigo ? "copiado" : "copiar código"}
                    </button>
                  </div>
                  <p className="mt-3 text-[12.5px] leading-[1.6] text-[#9fe3bd]">
                    Sem link de pagamento: 100% não existe no gateway. Mande o código para a pessoa e ela digita
                    em <span className="font-mono">Resgatar código</span>, dentro do app.
                  </p>
                  <p className="mt-2 text-[12px] text-[#A7A7A7]">
                    Libera:{" "}
                    <span className="text-[#F9F9F9]">
                      {criado.libera_dias ? `${criado.libera_dias} dias` : "sem prazo"}
                    </span>
                    {criado.usos_max ? ` · até ${criado.usos_max} resgates` : " · sem limite de resgates"}
                  </p>
                </div>
              ) : (
                <div className="rounded-[16px] border border-[#1f4d33] bg-[#0b1712] p-5">
                  <div className="flex items-baseline justify-between">
                    <div className="text-[13px] uppercase tracking-[0.14em] text-[#9fe3bd]">Links prontos</div>
                    <span className="font-mono text-[12px] text-[#F9F9F9]">{criado.codigo}</span>
                  </div>
                  <div className="mt-3 flex flex-col gap-2.5">
                    {criado.planos.map((p) => (
                      <div key={p.plan_id} className="rounded-[10px] border border-[#1f4d33] bg-[#0e1d16] px-3 py-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[12.5px] text-[#F9F9F9]">
                            {ROTULO_PLANO[p.plan_id] || p.plan_id}
                          </span>
                          <span className="text-[12px] text-[#E85002]">{reais(p.preco_final_centavos)}</span>
                        </div>
                        <div className="mt-1 flex items-center gap-2">
                          <code className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-[#9fe3bd]">
                            {p.link}
                          </code>
                          <button
                            onClick={() => copiar(p.link as string)}
                            className="shrink-0 rounded-[8px] border border-[#2c5a42] px-2.5 py-[3px] text-[11px] text-[#F9F9F9]"
                          >
                            {copiado === p.link ? "copiado" : "copiar"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )
            ) : null}

            <div className="rounded-[16px] border border-[#333] bg-[#0A0A0A]">
              <div className="flex items-center justify-between border-b border-[#222] px-5 py-3">
                <h2 className="text-[13px] uppercase tracking-[0.14em] text-[#646464]">Cupons</h2>
                <span className="text-[12px] text-[#646464]">{cupons.length}</span>
              </div>

              {carregando ? (
                <div className="px-5 py-6 text-[13px] text-[#A7A7A7]">carregando…</div>
              ) : cupons.length === 0 ? (
                <div className="px-5 py-6 text-[13px] text-[#A7A7A7]">
                  Nenhum cupom ainda. O primeiro sai do formulário ao lado.
                </div>
              ) : (
                <ul className="divide-y divide-[#1c1c1c]">
                  {cupons.map((c) => (
                    <li key={c.codigo} className="px-5 py-3.5">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[14px] tracking-[0.06em] text-[#F9F9F9]">
                              {c.codigo}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] ${
                                c.ativo ? "border-[#1f4d33] text-[#9fe3bd]" : "border-[#3a3a3a] text-[#777]"
                              }`}
                            >
                              {c.ativo ? "ativo" : "desligado"}
                            </span>
                          </div>
                          <div className="text-[12px] text-[#A7A7A7]">
                            {c.tipo === "resgate"
                              ? `libera grátis ${c.libera_dias ? `por ${c.libera_dias} dias` : "sem prazo"}`
                              : `${c.desconto_tipo === "percent" ? `${c.desconto}%` : reais(c.desconto * 100)} em ${c.planos.length} plano(s)`}
                            {c.expira_em ? ` · até ${String(c.expira_em).split("-").reverse().join("/")}` : ""}
                            {c.tipo === "resgate" && typeof c.usos === "number" ? ` · ${c.usos} resgate(s)` : ""}
                          </div>
                        </div>
                        {c.ativo ? (
                          <button
                            onClick={() => desativar(c)}
                            className="h-9 rounded-[10px] border border-[#4a2020] px-3 text-[12px] text-[#ff9f8a]"
                          >
                            desligar
                          </button>
                        ) : null}
                      </div>

                      <div className="mt-2 flex flex-col gap-1">
                        {c.planos.map((p) => (
                          <div key={p.plan_id} className="flex flex-wrap items-center gap-2 text-[11.5px]">
                            <span className="w-[92px] shrink-0 text-[#777]">
                              {ROTULO_PLANO[p.plan_id] || p.plan_id}
                            </span>
                            <span className="text-[#6f6f6f] line-through">{reais(p.preco_cheio_centavos)}</span>
                            <span className="text-[#E85002]">{reais(p.preco_final_centavos)}</span>
                            {p.link ? (
                              <button
                                onClick={() => copiar(p.link as string)}
                                className="rounded-[7px] border border-[#333] px-2 py-[2px] text-[11px] text-[#F9F9F9]"
                              >
                                {copiado === p.link ? "copiado" : "copiar link"}
                              </button>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>
    </Shell>
  );
}
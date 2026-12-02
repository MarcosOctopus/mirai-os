"use client";

/* /admin/clientes — CLIENTES e PLANOS (só o dono).
 *
 * Duas abas, como o dono pediu (13/10/2026):
 *   1. Clientes — a PESSOA: de onde entra (Google/senha), em que organização
 *      está, em que produto, e o plano posto À MÃO no seletor de cada linha.
 *      Aqui também se ADICIONA um cliente: cria a organização + o convite, sem
 *      inventar usuário nem senha — a conta nasce quando a pessoa entra.
 *   2. Planos — o catálogo inteiro: ver todos, criar, editar nome/preço/estado e
 *      ligar/desligar capacidades.
 *
 * A fonte da verdade é o PLANO DE CONTROLE (identidade); esta tela só mostra e
 * pede. A escrita passa por /api/admin/planos (freio do e-mail autorizado no
 * servidor) e por /api/admin/clientes (só o dono).
 *
 * Padrão Dash: casca (Shell) + kit; Poppins; laranja #ff751f; raios 24/10px;
 * ícones de traço, nunca emoji. */

import { useCallback, useEffect, useMemo, useState } from "react";
import AnelCiclo from "@/components/dash/AnelCiclo";
import type { ContaDoCiclo } from "@/lib/ciclo";
import Shell from "@/components/dash/Shell";
import JanelaCliente from "@/components/admin/JanelaCliente";
import { Card, Secao, Selo, Vazio } from "@/components/dash/kit";
import { IconePlanos, IconeUsuarios } from "@/components/dash/icons";

/* Escopo de agora: só Mirai e CRM são vendidos. Os planos dos outros
 * produtos continuam no catálogo, guardados para quando chegarem na fila. */
const EM_ESCOPO = ["mirai", "saaso"];

const ROTULO_PRODUTO: Record<string, string> = {
  mirai: "Mirai",
  saaso: "CRM",
  darkmatter: "Dark Matter",
  pathfinder: "Pathfinder",
  mediafactory: "Media Factory",
};

function rotuloProduto(id: string): string {
  return ROTULO_PRODUTO[id] || id || "—";
}

function reais(centavos?: number): string {
  if (centavos === undefined || centavos === null) return "—";
  return (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function centavosDe(texto: string): number | null {
  const limpo = texto.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".");
  const n = Number(limpo);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

type OrganizacaoDoCliente = {
  tenant_id: string;
  organizacao: string;
  produto: string;
  plano: string;
  papel: string | null;
  extras: string[];
  convite_email: string | null;
  membros?: string[];
  desde: string | null;
};

/** A linha da tela: UMA pessoa (o e-mail é a chave) e a lista de onde ela está. */
type Pessoa = {
  email: string;
  nome: string;
  entra_por: string;
  conta_id: number | null;
  tenant_local: string | null;
  vinculado: boolean;
  desde: string | null;
  organizacoes: OrganizacaoDoCliente[];
};

type Plano = {
  plan_id: string;
  product_id: string;
  nome: string;
  preco_centavos?: number;
  intervalo?: string;
  ativo?: boolean;
  capacidades?: string[];
  limites?: Record<string, number>;
};

type Capacidade = {
  capability_id: string;
  product_id: string;
  nome?: string;
  area?: string;
};

/* ── chamada às rotas do admin de planos ───────────────────────────────── */
async function apiPlanos(
  acao: string,
  opts?: { method?: string; body?: unknown; params?: Record<string, string> },
): Promise<Record<string, unknown>> {
  const qs = new URLSearchParams({ acao });
  if (opts?.params) for (const [k, v] of Object.entries(opts.params)) qs.set(k, v);
  const res = await fetch(`/api/admin/planos?${qs.toString()}`, {
    method: opts?.method || "GET",
    headers: opts?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const d = (await res.json().catch(() => ({}))) as { error?: string; detail?: string };
  if (!res.ok) throw new Error(d?.detail || d?.error || `HTTP ${res.status}`);
  return d as Record<string, unknown>;
}

export default function ClientesPage() {
  const [aba, setAba] = useState<"clientes" | "planos">("clientes");
  /** Filtro por produto (as "chips" do topo) e a linha que está aberta. */
  const [filtroProduto, setFiltroProduto] = useState("");
  const [expandido, setExpandido] = useState("");
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [semConta, setSemConta] = useState<OrganizacaoDoCliente[]>([]);
  const [planos, setPlanos] = useState<Plano[]>([]);
  const [capacidades, setCapacidades] = useState<Capacidade[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [nota, setNota] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState("");
  /** Ciclo de cada tenant, já calculado pelo servidor (fonte única do anel). */
  const [ciclos, setCiclos] = useState<Record<string, ContaDoCiclo>>({});

  // form: novo cliente
  const [abrirNovoCliente, setAbrirNovoCliente] = useState(false);
  const [nomeCliente, setNomeCliente] = useState("");
  const [emailCliente, setEmailCliente] = useState("");
  const [produtoCliente, setProdutoCliente] = useState("mirai");
  const [planoCliente, setPlanoCliente] = useState("");

  // form: novo plano
  const [abrirNovoPlano, setAbrirNovoPlano] = useState(false);
  const [produtoPlano, setProdutoPlano] = useState("mirai");
  const [nomePlano, setNomePlano] = useState("");
  const [idPlano, setIdPlano] = useState("");
  const [precoPlano, setPrecoPlano] = useState("");
  const [intervaloPlano, setIntervaloPlano] = useState("mensal");

  // edição de um plano (por plan_id)
  const [editando, setEditando] = useState("");
  const [edNome, setEdNome] = useState("");
  const [edPreco, setEdPreco] = useState("");
  const [edAtivo, setEdAtivo] = useState(true);
  const [edCaps, setEdCaps] = useState<string[]>([]);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const [rc, rp, rcap, rcic] = await Promise.all([
        fetch("/api/admin/clientes"),
        fetch("/api/admin/planos?acao=planos"),
        fetch("/api/admin/planos?acao=capabilities"),
        fetch("/api/admin/ciclos"),
      ]);
      if (rc.status === 403) throw new Error("Esta área é do dono da plataforma.");
      if (!rc.ok) throw new Error(`HTTP ${rc.status}`);
      const dc = (await rc.json()) as {
        pessoas?: Pessoa[];
        semConta?: OrganizacaoDoCliente[];
        aviso?: string;
      };
      setPessoas(dc.pessoas || []);
      setSemConta(dc.semConta || []);
      setAviso(dc.aviso || "");

      if (rp.ok) {
        const dp = (await rp.json()) as { planos?: Plano[] };
        setPlanos(dp.planos || []);
      }
      if (rcap.ok) {
        // A rota devolve `capacidades` (nao `capabilities`) — ler a chave errada
        // deixava o editor de plano sem nenhuma capacidade para marcar.
        const dcap = (await rcap.json()) as { capacidades?: Capacidade[]; capabilities?: Capacidade[] };
        setCapacidades(dcap.capacidades || dcap.capabilities || []);
      }
      if (rcic.ok) {
        const dcic = (await rcic.json()) as { ciclos?: Record<string, ContaDoCiclo> };
        setCiclos(dcic.ciclos || {});
      }
      setErro("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "falha ao carregar");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  /* Os planos que PODEM ser postos numa organização: os do produto dela, ativos,
   * com o escopo de venda na frente.
   *
   * Se o produto vier VAZIO (serviço antigo), oferecemos o catálogo ativo inteiro
   * em vez de uma lista vazia — e aí o rótulo de cada opção diz de que produto
   * ela é. O servidor recusa plano de outro produto (422), então escolher errado
   * falha com explicação, nunca em silêncio. O plano ATUAL entra sempre, mesmo
   * fora do catálogo: senão o seletor apareceria vazio e pareceria que a conta
   * não tem plano. */
  const planosDe = useCallback(
    (produto: string, atual: string): Plano[] => {
      const meus = planos.filter((p) => p.ativo !== false && (!produto || p.product_id === produto));
      const ordenados = [...meus].sort((a, b) => {
        const ea = EM_ESCOPO.indexOf(a.product_id) >= 0 ? 0 : 1;
        const eb = EM_ESCOPO.indexOf(b.product_id) >= 0 ? 0 : 1;
        if (ea !== eb) return ea - eb;
        return a.product_id.localeCompare(b.product_id) || a.plan_id.localeCompare(b.plan_id);
      });
      if (atual && !ordenados.some((p) => p.plan_id === atual)) {
        const conhecido = planos.find((p) => p.plan_id === atual);
        return [
          ...ordenados,
          conhecido || { plan_id: atual, product_id: produto, nome: atual, ativo: true },
        ];
      }
      return ordenados;
    },
    [planos],
  );

  const trocarPlano = useCallback(
    async (tenantId: string, planId: string, quem: string) => {
      setErro("");
      setNota("");
      setOcupado(tenantId);
      try {
        await apiPlanos("definir_plano_da_org", {
          method: "POST",
          body: { acao: "definir_plano_da_org", tenant_id: tenantId, plan_id: planId },
        });
        setNota(`${quem} agora está no plano ${planId}.`);
        await carregar();
      } catch (e) {
        setErro(e instanceof Error ? e.message : "falha ao trocar plano");
      } finally {
        setOcupado("");
      }
    },
    [carregar],
  );

  const cicloAcao = useCallback(
    async (tenantId: string, planId: string | null, acao: "abrir" | "renovar") => {
      setErro("");
      setNota("");
      setOcupado(`ciclo:${tenantId}`);
      try {
        const res = await fetch("/api/admin/ciclos", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ acao, tenant_id: tenantId, plan_id: planId }),
        });
        const d = (await res.json().catch(() => ({}))) as { erro?: string; detalhe?: string; conta?: ContaDoCiclo };
        if (!res.ok || !d?.conta) throw new Error(d?.detalhe || d?.erro || `HTTP ${res.status}`);
        setCiclos((antes) => ({ ...antes, [tenantId]: d.conta as ContaDoCiclo }));
        setNota(
          `Ciclo de ${tenantId}: ${d.conta.dias} dias, termina em ` +
            `${new Date(d.conta.fim).toLocaleDateString("pt-BR")}.`,
        );
      } catch (e) {
        setErro(e instanceof Error ? e.message : "não consegui abrir o ciclo");
      } finally {
        setOcupado("");
      }
    },
    [],
  );

  const criarCliente = useCallback(async () => {
    setErro("");
    setNota("");
    if (!emailCliente.includes("@")) {
      setErro("Informe um e-mail válido para o cliente.");
      return;
    }
    setOcupado("novo-cliente");
    try {
      const res = await fetch("/api/admin/clientes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acao: "criar_cliente",
          nome: nomeCliente,
          email: emailCliente,
          produto: produtoCliente,
          plano: planoCliente,
        }),
      });
      const d = (await res.json().catch(() => ({}))) as {
        error?: string;
        detail?: string;
        plano?: string;
      };
      if (!res.ok) throw new Error(d?.detail || d?.error || `HTTP ${res.status}`);
      setNota(
        `Cliente criado: ${emailCliente} já tem espaço em ${rotuloProduto(produtoCliente)} no plano ` +
          `${d?.plano || planoCliente || "free"}. A conta nasce no primeiro acesso dela.`,
      );
      setNomeCliente("");
      setEmailCliente("");
      setPlanoCliente("");
      setAbrirNovoCliente(false);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "falha ao criar cliente");
    } finally {
      setOcupado("");
    }
  }, [nomeCliente, emailCliente, produtoCliente, planoCliente, carregar]);

  const criarPlano = useCallback(async () => {
    setErro("");
    setNota("");
    const id = (
      idPlano || `${produtoPlano}_${nomePlano.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`
    )
      .trim()
      .replace(/^_+|_+$/g, "");
    if (!id) {
      setErro("Informe o identificador do plano.");
      return;
    }
    if (!nomePlano.trim()) {
      setErro("Informe o nome do plano.");
      return;
    }
    const cents = precoPlano.trim() ? centavosDe(precoPlano) : null;
    if (precoPlano.trim() && cents === null) {
      setErro("Preço inválido. Ex.: 149,00");
      return;
    }
    setOcupado("novo-plano");
    try {
      await apiPlanos("salvar_plano", {
        method: "POST",
        body: {
          acao: "salvar_plano",
          plan_id: id,
          product_id: produtoPlano,
          nome: nomePlano.trim(),
          preco_centavos: cents ?? undefined,
          intervalo: intervaloPlano,
          ativo: true,
        },
      });
      setNota(`Plano ${id} criado em ${rotuloProduto(produtoPlano)}.`);
      setNomePlano("");
      setIdPlano("");
      setPrecoPlano("");
      setAbrirNovoPlano(false);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "falha ao criar plano");
    } finally {
      setOcupado("");
    }
  }, [produtoPlano, nomePlano, idPlano, precoPlano, intervaloPlano, carregar]);

  const abrirEdicao = useCallback((p: Plano) => {
    setEditando(p.plan_id);
    setEdNome(p.nome || "");
    setEdPreco(p.preco_centavos ? String(p.preco_centavos / 100).replace(".", ",") : "");
    setEdAtivo(p.ativo !== false);
    setEdCaps(Array.isArray(p.capacidades) ? [...p.capacidades] : []);
  }, []);

  const salvarEdicao = useCallback(
    async (p: Plano) => {
      setErro("");
      setNota("");
      const cents = edPreco.trim() ? centavosDe(edPreco) : null;
      if (edPreco.trim() && cents === null) {
        setErro("Preço inválido. Ex.: 149,00");
        return;
      }
      setOcupado(p.plan_id);
      try {
        await apiPlanos("editar_plano", {
          method: "PATCH",
          body: {
            acao: "editar_plano",
            plan_id: p.plan_id,
            nome: edNome.trim() || p.plan_id,
            ativo: edAtivo,
            ...(cents !== null ? { preco_centavos: cents } : {}),
          },
        });
        await apiPlanos("definir_capacidades_do_plano", {
          method: "PUT",
          body: { acao: "definir_capacidades_do_plano", plan_id: p.plan_id, capacidades: edCaps },
        });
        setNota(`Plano ${p.plan_id} atualizado.`);
        setEditando("");
        await carregar();
      } catch (e) {
        setErro(e instanceof Error ? e.message : "falha ao salvar plano");
      } finally {
        setOcupado("");
      }
    },
    [edNome, edPreco, edAtivo, edCaps, carregar],
  );

  const resumo = useMemo(() => {
    const contas = pessoas.length;
    const vinculos = pessoas.reduce((s, p) => s + p.organizacoes.length, 0);
    const semOrg = pessoas.filter((p) => p.organizacoes.length === 0).length;
    return { contas, vinculos, semOrg };
  }, [pessoas]);

  /* Agrupamento do catálogo: escopo de venda primeiro, produto em ordem. */
  const produtosNoCatalogo = useMemo(() => {
    const ids = [...new Set(planos.map((p) => p.product_id))];
    return ids.sort((a, b) => {
      const ea = EM_ESCOPO.indexOf(a) >= 0 ? 0 : 1;
      const eb = EM_ESCOPO.indexOf(b) >= 0 ? 0 : 1;
      return ea - eb || a.localeCompare(b);
    });
  }, [planos]);

  const Aba = ({
    id,
    rotulo,
    icone,
  }: {
    id: "clientes" | "planos";
    rotulo: string;
    icone: React.ReactNode;
  }) => (
    <button
      onClick={() => setAba(id)}
      className={`inline-flex items-center gap-2 rounded-[10px] px-4 py-2 text-[12px] font-semibold transition ${
        aba === id
          ? "bg-dash-brand text-white"
          : "border border-dash-hair/12 text-dash-muted hover:text-dash-fg"
      }`}
    >
      {icone}
      {rotulo}
    </button>
  );

  const pessoasFiltradas = pessoas.filter(
    (p) => !filtroProduto || p.organizacoes.some((o) => o.produto === filtroProduto),
  );

  return (
    <Shell titulo="Clientes" usuario={{ ehDono: true }}>
      <div className="flex flex-wrap items-center gap-2">
        <Aba id="clientes" rotulo="Clientes" icone={<IconeUsuarios />} />
        <Aba id="planos" rotulo="Planos" icone={<IconePlanos />} />
      </div>

      {erro && (
        <p className="mt-5 rounded-[16px] border border-dash-bad/30 bg-dash-bad/[0.07] px-5 py-4 text-[13px] text-dash-bad">
          {erro}
        </p>
      )}
      {nota && (
        <p className="mt-5 rounded-[16px] border border-dash-ok/30 bg-dash-ok/[0.07] px-5 py-4 text-[13px] text-dash-ok">
          {nota}
        </p>
      )}
      {aviso && (
        <p className="mt-5 rounded-[16px] border border-dash-warn/30 bg-dash-warn/[0.07] px-5 py-4 text-[13px] text-dash-warn">
          {aviso}
        </p>
      )}

      {/* ══════════════════ ABA CLIENTES ══════════════════ */}
      {aba === "clientes" && (
        <>
          <p className="mt-4 max-w-[72ch] text-[12.5px] leading-relaxed text-dash-muted">
            Uma linha por <span className="text-dash-fg">pessoa</span> — e dentro dela onde ela está.
            Quem tem conta em dois produtos aparece <span className="text-dash-fg">uma vez só</span>,
            porque é a mesma conta.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFiltroProduto("")}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-[11.5px] transition ${
                filtroProduto === ""
                  ? "bg-dash-raise text-dash-fg"
                  : "text-dash-dim hover:text-dash-muted"
              }`}
            >
              Todas
            </button>
            {EM_ESCOPO.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setFiltroProduto(p)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-[11.5px] transition ${
                  filtroProduto === p
                    ? "bg-dash-raise text-dash-fg"
                    : "text-dash-dim hover:text-dash-muted"
                }`}
              >
                {rotuloProduto(p)}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setAbrirNovoCliente(true)}
              className="ml-auto inline-flex items-center gap-2 rounded-[10px] bg-dash-brand px-4 py-2.5 text-[12px] font-semibold text-white shadow-[0_10px_30px_-16px_rgb(255_117_31/0.9)] transition hover:bg-dash-brandHi"
            >
              <span className="text-[14px] leading-none">＋</span> Adicionar cliente
            </button>
          </div>

          <Secao
            titulo="Clientes"
            contagem={
              carregando
                ? "carregando…"
                : `${resumo.contas} pessoa(s) · ${resumo.vinculos} vínculo(s)${resumo.semOrg ? ` · ${resumo.semOrg} sem organização` : ""}`
            }
          >
            {carregando ? (
              <p className="text-[13px] text-dash-dim">Carregando…</p>
            ) : pessoas.length === 0 ? (
              <Vazio
                icone={<IconeUsuarios />}
                titulo="Nenhum cliente ainda"
                texto="Quando alguém criar conta no Mirai, aparece aqui — e o plano é posto à mão."
              />
            ) : pessoasFiltradas.length === 0 ? (
              <p className="text-[12.5px] text-dash-dim">Nenhum cliente neste produto ainda.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {pessoasFiltradas.map((p) => {
                  const aberta = expandido === p.email;
                  const iniciais = (p.nome || "?")
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((x) => x[0])
                    .join("")
                    .toUpperCase();
                  const produtosDoCliente = Array.from(
                    new Set(p.organizacoes.map((o) => rotuloProduto(o.produto))),
                  );
                  return (
                    <article
                      key={p.email}
                      className={`rounded-[18px] border bg-dash-card transition ${
                        aberta ? "border-dash-brand/35" : "border-dash-hair/[0.07] hover:border-dash-hair/[0.16]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setExpandido(aberta ? "" : p.email)}
                        className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left"
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-dash-brand/[0.12] text-[12px] font-semibold text-dash-brand ring-1 ring-dash-brand/25">
                          {iniciais}
                        </span>

                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-[14px] font-semibold text-dash-fg">
                              {p.nome}
                            </span>
                            {p.conta_id !== null ? (
                              <span className="rounded-full bg-dash-raise px-2 py-[2px] text-[9.5px] uppercase tracking-[0.12em] text-dash-muted">
                                entra por {p.entra_por}
                              </span>
                            ) : (
                              <span className="rounded-full bg-dash-warn/[0.12] px-2 py-[2px] text-[9.5px] uppercase tracking-[0.12em] text-dash-warn">
                                sem conta
                              </span>
                            )}
                            {p.conta_id !== null &&
                              p.organizacoes.length > 0 &&
                              (p.vinculado ? (
                                <span className="rounded-full bg-dash-ok/[0.12] px-2 py-[2px] text-[9.5px] uppercase tracking-[0.12em] text-dash-ok">
                                  vinculado
                                </span>
                              ) : (
                                <span className="rounded-full bg-dash-warn/[0.12] px-2 py-[2px] text-[9.5px] uppercase tracking-[0.12em] text-dash-warn">
                                  vínculo pendente
                                </span>
                              ))}
                          </span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-2 text-[11.5px] text-dash-muted">
                            <span className="truncate">{p.email}</span>
                            {produtosDoCliente.map((x) => (
                              <span
                                key={x}
                                className="rounded-full border border-dash-hair/[0.1] px-2 py-[2px] text-[10px]"
                              >
                                {x}
                              </span>
                            ))}
                          </span>
                        </span>

                        <span className="shrink-0 text-right">
                          <span className="public-sans block text-[12px] text-dash-muted">
                            {p.organizacoes.length === 0
                              ? "sem organização"
                              : `${p.organizacoes.length} vínculo${p.organizacoes.length > 1 ? "s" : ""}`}
                          </span>
                        </span>
                        <span
                          className={`shrink-0 text-[12px] text-dash-dim transition ${
                            aberta ? "rotate-180" : ""
                          }`}
                          aria-hidden
                        >
                          ▾
                        </span>
                      </button>

                      {aberta && (
                        <div className="border-t border-dash-hair/[0.07] px-4 py-3.5">
                          {p.organizacoes.length === 0 ? (
                            <p className="text-[11.5px] text-dash-dim">
                              Sem organização no plano de controle — ainda não aparece para receber
                              plano.
                            </p>
                          ) : (
                            <div className="flex flex-col gap-2">
                              {p.organizacoes.map((org) => (
                                <div
                                  key={org.tenant_id}
                                  className="flex flex-wrap items-center gap-3 rounded-[12px] bg-dash-bg px-3 py-2.5"
                                >
                                  <div className="min-w-0 flex-1">
                                    <p className="text-[12px] font-semibold text-dash-fg">
                                      {rotuloProduto(org.produto)}
                                      <span className="ml-2 font-normal text-dash-muted">
                                        {org.organizacao}
                                      </span>
                                    </p>
                                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-dash-dim">
                                      {org.papel && <span>{org.papel}</span>}
                                      <span className="font-mono text-[10px]">{org.tenant_id}</span>
                                      {org.extras.map((e) => (
                                        <span
                                          key={e}
                                          className="rounded-[8px] bg-dash-raise px-2 py-0.5 font-mono text-[10px] text-dash-muted"
                                        >
                                          +{e}
                                        </span>
                                      ))}
                                    </p>
                                  </div>
                                  {/* O ciclo: anel + ação. Mesmo cálculo que a tela do cliente vê. */}
                                  {ciclos[org.tenant_id] ? (
                                    <div className="flex shrink-0 items-center gap-2.5">
                                      <AnelCiclo
                                        pct={ciclos[org.tenant_id].pct}
                                        restamDias={ciclos[org.tenant_id].restamDias}
                                        estado={ciclos[org.tenant_id].estado}
                                        tamanho={40}
                                        rotulo={`${org.tenant_id}: ${ciclos[org.tenant_id].restamDias} de ${ciclos[org.tenant_id].dias} dias restantes`}
                                      />
                                      <div className="flex flex-col gap-0.5">
                                        <span className="text-[10px] uppercase tracking-[0.14em] text-dash-dim">
                                          Ciclo até{" "}
                                          {new Date(ciclos[org.tenant_id].fim).toLocaleDateString("pt-BR", {
                                            day: "2-digit",
                                            month: "2-digit",
                                          })}
                                        </span>
                                        <span className="public-sans text-[10.5px] text-dash-muted">
                                          {ciclos[org.tenant_id].estado === "aguardando_pagamento"
                                            ? "aguardando pagamento"
                                            : `${ciclos[org.tenant_id].dias} dias · ${ciclos[org.tenant_id].pct}%`}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => void cicloAcao(org.tenant_id, org.plano, "renovar")}
                                          disabled={ocupado === `ciclo:${org.tenant_id}`}
                                          className="w-fit text-[10px] text-dash-brand transition hover:underline disabled:opacity-50"
                                        >
                                          renovar
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => void cicloAcao(org.tenant_id, org.plano, "abrir")}
                                      disabled={ocupado === `ciclo:${org.tenant_id}`}
                                      className="shrink-0 rounded-[10px] border border-dash-brand/40 px-3 py-1.5 text-[11px] text-dash-brand transition hover:bg-dash-brand/10 disabled:opacity-50"
                                      title="Abre o ciclo de 30 dias (ou a duração do plano, se ele declarar)"
                                    >
                                      abrir ciclo
                                    </button>
                                  )}

                                  <label className="flex shrink-0 flex-col gap-1">
                                    <span className="text-[10px] uppercase tracking-[0.14em] text-dash-dim">
                                      Plano (à mão)
                                    </span>
                                    <select
                                      value={org.plano || ""}
                                      disabled={ocupado === org.tenant_id}
                                      onChange={(e) =>
                                        void trocarPlano(org.tenant_id, e.target.value, p.nome)
                                      }
                                      className="min-w-[170px] rounded-[10px] border border-dash-hair/10 bg-dash-card px-3 py-1.5 text-[12px] text-dash-fg outline-none focus:border-dash-brand/60 disabled:opacity-50"
                                    >
                                      {planosDe(org.produto, org.plano).map((pl) => (
                                        <option key={pl.plan_id} value={pl.plan_id}>
                                          {org.produto
                                            ? pl.nome || pl.plan_id
                                            : `${pl.nome || pl.plan_id} · ${rotuloProduto(pl.product_id)}`}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </Secao>

          {semConta.length > 0 && (
            <Secao titulo="Espaços esperando alguém entrar" contagem={`${semConta.length}`}>
              <p className="mb-3 max-w-2xl text-[12px] leading-[1.6] text-dash-dim">
                Organizações criadas onde ainda não há ninguém. O plano já pode ser posto aqui: quem
                entrar com o e-mail do convite cai direto neste espaço, no plano escolhido.
              </p>
              <div className="flex flex-col gap-2">
                {semConta.map((o) => (
                  <Card key={o.tenant_id}>
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-semibold text-dash-fg">{o.organizacao}</p>
                        <p className="mt-1 text-[12px] text-dash-dim">
                          {rotuloProduto(o.produto)}
                          {o.convite_email ? (
                            <>
                              {" · convite para "}
                              <span className="text-dash-muted">{o.convite_email}</span>
                            </>
                          ) : (
                            " · sem ninguém ainda"
                          )}
                        </p>
                        <p className="mt-1 font-mono text-[10px] text-dash-dim">{o.tenant_id}</p>
                      </div>
                      <select
                        value={o.plano || ""}
                        disabled={ocupado === o.tenant_id}
                        onChange={(e) => void trocarPlano(o.tenant_id, e.target.value, o.organizacao)}
                        className="min-w-[190px] rounded-[10px] border border-dash-hair/10 bg-dash-bg px-3.5 py-2 text-[12px] text-dash-fg outline-none focus:border-dash-brand/60 disabled:opacity-50"
                      >
                        {planosDe(o.produto, o.plano).map((p) => (
                          <option key={p.plan_id} value={p.plan_id}>
                            {o.produto
                              ? p.nome || p.plan_id
                              : `${p.nome || p.plan_id} · ${rotuloProduto(p.product_id)}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  </Card>
                ))}
              </div>
            </Secao>
          )}
        </>
      )}

      {/* ══════════════════ ABA PLANOS ══════════════════ */}
      {aba === "planos" && (
        <>
          <p className="mt-5 max-w-2xl text-[13px] leading-[1.65] text-dash-muted">
            O catálogo inteiro. Aqui se cria plano novo e se edita nome, preço e capacidades — o que
            estiver salvo aqui é o que o produto libera para quem está nesse plano.
          </p>

          <div className="mt-6">
            <button
              onClick={() => setAbrirNovoPlano((v) => !v)}
              className="inline-flex items-center gap-2 rounded-[10px] bg-dash-brand px-5 py-2.5 text-[12px] font-semibold text-white transition hover:bg-dash-brandHi"
            >
              {abrirNovoPlano ? "Fechar" : "Adicionar novo plano"}
            </button>
          </div>

          {abrirNovoPlano && (
            <Card className="mt-4">
              <p className="text-[13px] font-semibold text-dash-fg">Novo plano</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] uppercase tracking-[0.14em] text-dash-dim">Produto</span>
                  <select
                    value={produtoPlano}
                    onChange={(e) => {
                      setProdutoPlano(e.target.value);
                      setIdPlano("");
                    }}
                    className="rounded-[10px] border border-dash-hair/10 bg-dash-bg px-3.5 py-2 text-[12px] text-dash-fg outline-none focus:border-dash-brand/60"
                  >
                    {EM_ESCOPO.map((p) => (
                      <option key={p} value={p}>
                        {rotuloProduto(p)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] uppercase tracking-[0.14em] text-dash-dim">Nome</span>
                  <input
                    value={nomePlano}
                    onChange={(e) => setNomePlano(e.target.value)}
                    placeholder="Ex.: Pro, Business"
                    className="rounded-[10px] border border-dash-hair/10 bg-dash-bg px-3.5 py-2 text-[12px] text-dash-fg outline-none focus:border-dash-brand/60"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] uppercase tracking-[0.14em] text-dash-dim">
                    Identificador
                  </span>
                  <input
                    value={idPlano}
                    onChange={(e) => setIdPlano(e.target.value)}
                    placeholder={`${produtoPlano}_nome`}
                    className="rounded-[10px] border border-dash-hair/10 bg-dash-bg px-3.5 py-2 font-mono text-[12px] text-dash-fg outline-none focus:border-dash-brand/60"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] uppercase tracking-[0.14em] text-dash-dim">
                    Preço (R$ / mês)
                  </span>
                  <input
                    value={precoPlano}
                    onChange={(e) => setPrecoPlano(e.target.value)}
                    placeholder="149,00"
                    className="rounded-[10px] border border-dash-hair/10 bg-dash-bg px-3.5 py-2 text-[12px] text-dash-fg outline-none focus:border-dash-brand/60"
                  />
                </label>
              </div>
              <div className="mt-4">
                <button
                  onClick={() => void criarPlano()}
                  disabled={ocupado === "novo-plano"}
                  className="rounded-[10px] bg-dash-brand px-5 py-2.5 text-[12px] font-semibold text-white transition hover:bg-dash-brandHi disabled:opacity-50"
                >
                  {ocupado === "novo-plano" ? "Criando…" : "Criar plano"}
                </button>
              </div>
            </Card>
          )}

          {produtosNoCatalogo.map((prod) => {
            const meus = planos.filter((p) => p.product_id === prod);
            return (
              <Secao key={prod} titulo={rotuloProduto(prod)} contagem={`${meus.length} plano(s)`}>
                <div className="flex flex-col gap-3">
                  {meus.map((p) => {
                    const aberto = editando === p.plan_id;
                    // Capacidades do produto do plano. Quando o produto nao tem
                    // nenhuma cadastrada (o CRM, hoje), cai no catalogo inteiro —
                    // senao o editor apareceria vazio e pareceria que nao ha o que
                    // ligar. Nesse caso o rotulo diz de que produto e a capacidade.
                    const doProduto = capacidades.filter((c) => c.product_id === prod);
                    const capsDoProduto = doProduto.length > 0 ? doProduto : capacidades;
                    const mostrarProduto = doProduto.length === 0;
                    return (
                      <Card key={p.plan_id}>
                        <div className="flex flex-wrap items-center gap-3">
                          <p className="text-[15px] font-semibold text-dash-fg">{p.nome || p.plan_id}</p>
                          <span className="rounded-[8px] bg-dash-side px-2 py-0.5 font-mono text-[11px] text-dash-muted">
                            {p.plan_id}
                          </span>
                          {p.ativo === false ? (
                            <Selo tom="erro">inativo</Selo>
                          ) : (
                            <Selo tom="ok">ativo</Selo>
                          )}
                          <span className="text-[12px] text-dash-muted">
                            {p.preco_centavos ? reais(p.preco_centavos) : "sem preço"}
                          </span>
                          <span className="text-[12px] text-dash-dim">
                            {(p.capacidades || []).length} capacidade(s)
                          </span>
                          <span className="ml-auto">
                            <button
                              onClick={() => (aberto ? setEditando("") : abrirEdicao(p))}
                              className="rounded-[10px] border border-dash-hair/12 px-4 py-2 text-[12px] font-semibold text-dash-muted transition hover:text-dash-fg"
                            >
                              {aberto ? "Fechar" : "Editar"}
                            </button>
                          </span>
                        </div>

                        {aberto && (
                          <div className="mt-4 border-t border-dash-hair/[0.07] pt-4">
                            <div className="grid gap-3 sm:grid-cols-3">
                              <label className="flex flex-col gap-1.5">
                                <span className="text-[11px] uppercase tracking-[0.14em] text-dash-dim">
                                  Nome
                                </span>
                                <input
                                  value={edNome}
                                  onChange={(e) => setEdNome(e.target.value)}
                                  className="rounded-[10px] border border-dash-hair/10 bg-dash-bg px-3.5 py-2 text-[12px] text-dash-fg outline-none focus:border-dash-brand/60"
                                />
                              </label>
                              <label className="flex flex-col gap-1.5">
                                <span className="text-[11px] uppercase tracking-[0.14em] text-dash-dim">
                                  Preço (R$)
                                </span>
                                <input
                                  value={edPreco}
                                  onChange={(e) => setEdPreco(e.target.value)}
                                  placeholder="149,00"
                                  className="rounded-[10px] border border-dash-hair/10 bg-dash-bg px-3.5 py-2 text-[12px] text-dash-fg outline-none focus:border-dash-brand/60"
                                />
                              </label>
                              <label className="flex flex-col gap-1.5">
                                <span className="text-[11px] uppercase tracking-[0.14em] text-dash-dim">
                                  Estado
                                </span>
                                <select
                                  value={edAtivo ? "1" : "0"}
                                  onChange={(e) => setEdAtivo(e.target.value === "1")}
                                  className="rounded-[10px] border border-dash-hair/10 bg-dash-bg px-3.5 py-2 text-[12px] text-dash-fg outline-none focus:border-dash-brand/60"
                                >
                                  <option value="1">Ativo</option>
                                  <option value="0">Inativo</option>
                                </select>
                              </label>
                            </div>

                            <p className="mt-4 text-[11px] uppercase tracking-[0.14em] text-dash-dim">
                              Capacidades
                            </p>
                            {capsDoProduto.length === 0 ? (
                              <p className="mt-1.5 text-[12px] text-dash-dim">
                                Nenhuma capacidade cadastrada.
                              </p>
                            ) : (
                              <div className="mt-2 flex flex-wrap gap-2">
                                {capsDoProduto.map((c) => {
                                  const marcada = edCaps.includes(c.capability_id);
                                  return (
                                    <button
                                      key={c.capability_id}
                                      onClick={() =>
                                        setEdCaps((atual) =>
                                          marcada
                                            ? atual.filter((x) => x !== c.capability_id)
                                            : [...atual, c.capability_id],
                                        )
                                      }
                                      className={`rounded-[10px] px-3 py-1.5 font-mono text-[11px] transition ${
                                        marcada
                                          ? "bg-dash-brand text-white"
                                          : "border border-dash-hair/12 text-dash-muted hover:text-dash-fg"
                                      }`}
                                    >
                                      {c.capability_id}
                                      {mostrarProduto && (
                                        <span className="ml-1.5 opacity-60">
                                          {rotuloProduto(c.product_id)}
                                        </span>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            <div className="mt-4">
                              <button
                                onClick={() => void salvarEdicao(p)}
                                disabled={ocupado === p.plan_id}
                                className="rounded-[10px] bg-dash-brand px-5 py-2.5 text-[12px] font-semibold text-white transition hover:bg-dash-brandHi disabled:opacity-50"
                              >
                                {ocupado === p.plan_id ? "Salvando…" : "Salvar"}
                              </button>
                            </div>
                          </div>
                        )}
                      </Card>
                    );
                  })}
                </div>
              </Secao>
            );
          })}
        </>
      )}
      <JanelaCliente
        aberto={abrirNovoCliente}
        aoFechar={() => setAbrirNovoCliente(false)}
        criando={ocupado === "novo-cliente"}
        erro={erro}
        aoCriar={() => void criarCliente()}
        produtos={EM_ESCOPO.map((p) => ({ id: p, rotulo: rotuloProduto(p) }))}
        planos={planosDe(produtoCliente, "").map((p) => ({
          plan_id: p.plan_id,
          nome: p.nome || p.plan_id,
        }))}
        nome={nomeCliente}
        setNome={setNomeCliente}
        email={emailCliente}
        setEmail={setEmailCliente}
        produto={produtoCliente}
        setProduto={setProdutoCliente}
        plano={planoCliente}
        setPlano={setPlanoCliente}
      />

    </Shell>
  );
}

"use client";

/* /admin/visibilidade — O QUE A GALERA VÊ ANTES DE ESTAR PRONTO (só o dono).
 *
 * Pedido do dono (19/11/2026): "tirar o que não quero que todo mundo veja ainda
 * e colocar em breve pra galera não ver por não estar pronto".
 *
 * Refeita em 30/11/2026 com cinco melhorias, todas nascidas de uso real:
 *
 *   1. PRÉVIA DO MENU — a coluna da direita mostra o menu do jeito que um
 *      visitante vê, mudando junto com o clique. Antes o dono escolhia no escuro.
 *   2. AÇÕES DE GRUPO — "tudo em breve" num clique, em vez de 20 cliques.
 *      Vai em lote (POST {itens}) e aplica tudo ou nada.
 *   3. BUSCA E FILTRO — achar um item e ver só os "em breve" pendentes.
 *   4. DESFAZER — toda mudança guarda o estado anterior; um clique volta.
 *   5. itens que já são só-dono aparecem TRAVADOS, sem botão mentindo que dá
 *      para abrir para a galera (o middleware nunca deixaria).
 *
 * Três estados por item do menu:
 *   Público   — todos veem e entram
 *   Em breve  — aparece no menu com o selo; só o dono entra
 *   Oculto    — nem aparece para os outros
 *
 * A fonte da verdade é /opt/data/mirai-app-data/visibilidade.json (lib/visibilidade.ts).
 * Esta tela só mostra e pede — a escrita passa por /api/visibilidade, travada em
 * `exigirDono` e no middleware (/api/admin).
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import Shell from "@/components/dash/Shell";
import { Card, Secao, Vazio } from "@/components/dash/kit";
import type { Estado, ItemDoApp } from "@/lib/visibilidade";

const ESCOLHAS: { valor: Estado; rotulo: string; dica: string }[] = [
  { valor: "publico", rotulo: "Público", dica: "todos veem e entram" },
  { valor: "em_breve", rotulo: "Em breve", dica: "aparece no menu, só o dono entra" },
  { valor: "oculto", rotulo: "Oculto", dica: "só o dono vê" },
];

const GRUPOS: { id: ItemDoApp["grupo"]; titulo: string; nota: string }[] = [
  { id: "principal", titulo: "Menu principal", nota: "a coluna da esquerda, sempre visível" },
  { id: "conta", titulo: "Menu da conta", nota: "o que abre no avatar, no topo direito" },
  { id: "admin", titulo: "Admin", nota: "já nascem travados no dono pelo middleware" },
];

const FILTROS: { valor: "todos" | Estado; rotulo: string }[] = [
  { valor: "todos", rotulo: "Todos" },
  { valor: "em_breve", rotulo: "Em breve" },
  { valor: "oculto", rotulo: "Ocultos" },
  { valor: "publico", rotulo: "Públicos" },
];

type Snapshot = { antes: Record<string, Estado>; rotulo: string } | null;

export default function VisibilidadePage() {
  const [mapa, setMapa] = useState<Record<string, Estado>>({});
  const [itens, setItens] = useState<ItemDoApp[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [undo, setUndo] = useState<Snapshot>(null);

  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<"todos" | Estado>("todos");

  const carregar = useCallback(async () => {
    try {
      const r = await fetch("/api/visibilidade", { cache: "no-store" });
      const d = await r.json();
      setMapa(d.mapa || {});
      setItens(d.itens || []);
    } catch {
      setErro("não consegui ler a visibilidade agora");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  /** Grava no servidor: um item ou um lote inteiro. Otimista, com desfazer. */
  const gravar = useCallback(
    async (mudancas: Record<string, Estado>, rotulo: string) => {
      const alvo = Object.entries(mudancas).filter(([h, e]) => (mapa[h] || "publico") !== e);
      if (!alvo.length) return;

      const antes: Record<string, Estado> = Object.fromEntries(
        alvo.map(([h]) => [h, (mapa[h] || "publico") as Estado]),
      );
      setUndo({ antes, rotulo });
      setSalvando(true);
      setErro(null);
      setAviso(null);
      setMapa((m) => ({ ...m, ...Object.fromEntries(alvo) }));

      try {
        const lote = alvo.length > 1;
        const r = await fetch("/api/visibilidade", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(lote ? { itens: Object.fromEntries(alvo) } : { href: alvo[0][0], estado: alvo[0][1] }),
        });
        const d = await r.json();
        if (!r.ok) throw new Error(d.erro || "falhou");
        setMapa(d.mapa || {});
      } catch (e) {
        // volta atrás no que este clique mudou (o mapa do servidor continua o certo)
        setMapa((m) => ({ ...m, ...antes }));
        setUndo(null);
        setErro((e as Error).message);
        await carregar();
      } finally {
        setSalvando(false);
      }
    },
    [mapa, carregar],
  );

  const desfazer = useCallback(async () => {
    if (!undo) return;
    const voltar = undo.antes;
    setSalvando(true);
    setErro(null);
    try {
      const r = await fetch("/api/visibilidade", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ itens: voltar }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erro || "falhou");
      setMapa(d.mapa || {});
      setAviso("desfeito.");
      setUndo(null);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setSalvando(false);
    }
  }, [undo]);

  const contagem = useMemo(() => {
    const c = { publico: 0, em_breve: 0, oculto: 0 } as Record<Estado, number>;
    for (const i of itens) c[(mapa[i.href] || "publico") as Estado] += 1;
    return c;
  }, [itens, mapa]);

  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return itens.filter((i) => {
      const est = (mapa[i.href] || "publico") as Estado;
      if (filtro !== "todos" && est !== filtro) return false;
      if (!q) return true;
      return i.label.toLowerCase().includes(q) || i.href.toLowerCase().includes(q);
    });
  }, [itens, mapa, busca, filtro]);

  /** O que um visitante (não dono) enxerga na coluna do menu. */
  const previa = useMemo(() => {
    return itens
      .filter((i) => i.grupo !== "admin" && !i.soDono)
      .map((i) => ({ ...i, estado: (mapa[i.href] || "publico") as Estado }))
      .filter((i) => i.estado !== "oculto");
  }, [itens, mapa]);

  function loteDoGrupo(grupo: ItemDoApp["grupo"], estado: Estado) {
    const alvo = itens.filter((i) => i.grupo === grupo && !i.soDono && (mapa[i.href] || "publico") !== estado);
    if (!alvo.length) {
      setAviso("esse grupo já está todo assim.");
      return;
    }
    const rotulo = estado === "publico" ? "tudo público" : estado === "em_breve" ? "tudo em breve" : "tudo oculto";
    if (estado === "oculto" && !confirm(`Esconder ${alvo.length} item(ns) de "${grupo}"? Deixam de existir para os outros.`)) return;
    void gravar(Object.fromEntries(alvo.map((i) => [i.href, estado])), rotulo);
  }

  return (
    <Shell titulo="Visibilidade">
      <div className="space-y-5">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-[0.16em] text-dash-dim">Vitrine do app</p>
              <p className="mt-1 text-[12.5px] text-dash-muted">
                Vale no pedido seguinte — não precisa reiniciar nada. O dono sempre vê tudo.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="rounded-full border border-dash-hair/[0.14] px-3 py-1 text-dash-muted">
                público <span className="text-dash-fg">{contagem.publico}</span>
              </span>
              <span className="rounded-full border border-dash-hair/[0.14] px-3 py-1 text-dash-muted">
                em breve <span className="text-dash-fg">{contagem.em_breve}</span>
              </span>
              <span className="rounded-full border border-dash-hair/[0.14] px-3 py-1 text-dash-muted">
                oculto <span className="text-dash-fg">{contagem.oculto}</span>
              </span>
            </div>
          </div>

          {erro && (
            <p className="mt-4 rounded-[12px] border border-dash-hair/[0.14] bg-dash-raise px-4 py-3 text-[13px] text-dash-fg/85">
              {erro}
            </p>
          )}
          {aviso && (
            <p className="mt-4 rounded-[12px] border border-dash-hair/[0.10] bg-dash-raise px-4 py-3 text-[13px] text-dash-muted">
              {aviso}
            </p>
          )}
          {undo && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-dash-hair/[0.14] bg-dash-raise px-4 py-2.5">
              <p className="text-[12.5px] text-dash-muted">
                última mudança: <span className="text-dash-fg">{undo.rotulo}</span>
              </p>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => void desfazer()}
                  disabled={salvando}
                  className="rounded-full border border-dash-hair/[0.2] px-3 py-[5px] text-[12px] text-dash-fg disabled:opacity-40"
                >
                  desfazer
                </button>
                <button onClick={() => setUndo(null)} className="text-[12px] text-dash-dim hover:text-dash-fg">
                  dispensar
                </button>
              </div>
            </div>
          )}
        </Card>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          {/* ── controles ─────────────────────────────────────────────────── */}
          <Card>
            <Secao titulo="Itens do menu" contagem={`${visiveis.length} de ${itens.length}`}>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <input
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="buscar item ou caminho…"
                  className="h-9 min-w-[180px] flex-1 rounded-full border border-dash-hair/[0.16] bg-dash-raise px-4 text-[12.5px] text-dash-fg outline-none placeholder:text-dash-dim focus:border-dash-brand/60"
                />
                <div className="flex gap-1 rounded-full bg-dash-raise p-1">
                  {FILTROS.map((f) => (
                    <button
                      key={f.valor}
                      onClick={() => setFiltro(f.valor)}
                      className={`rounded-full px-3 py-[5px] text-[11.5px] transition ${
                        filtro === f.valor ? "bg-dash-brand text-dash-side" : "text-dash-muted hover:text-dash-fg"
                      }`}
                    >
                      {f.rotulo}
                    </button>
                  ))}
                </div>
              </div>

              {carregando ? (
                <p className="py-6 text-[13px] text-dash-muted">lendo…</p>
              ) : !visiveis.length ? (
                <Vazio
                  titulo={busca || filtro !== "todos" ? "Nada com esse filtro" : "Nada para configurar"}
                  texto={busca || filtro !== "todos" ? "limpe a busca ou troque o filtro" : "a lista de itens não chegou do servidor"}
                />
              ) : (
                <div className="space-y-8">
                  {GRUPOS.map((g) => {
                    const lista = visiveis.filter((i) => i.grupo === g.id);
                    if (!lista.length) return null;
                    return (
                      <div key={g.id}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-[11px] uppercase tracking-[0.16em] text-dash-dim">{g.titulo}</p>
                            <p className="mt-[2px] text-[12px] text-dash-muted">{g.nota}</p>
                          </div>
                          <div className="flex items-center gap-1 text-[11px]">
                            <span className="mr-1 text-dash-dim">grupo todo:</span>
                            {ESCOLHAS.map((c) => (
                              <button
                                key={c.valor}
                                onClick={() => loteDoGrupo(g.id, c.valor)}
                                disabled={salvando}
                                title={`aplicar "${c.rotulo}" em todos os itens deste grupo`}
                                className="rounded-full border border-dash-hair/[0.16] px-2.5 py-[3px] text-dash-muted transition hover:border-dash-brand/50 hover:text-dash-fg disabled:opacity-40"
                              >
                                {c.rotulo}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="mt-3 divide-y divide-dash-hair/[0.08]">
                          {lista.map((item) => {
                            const atual = (mapa[item.href] || "publico") as Estado;
                            const travado = Boolean(item.soDono);
                            return (
                              <div key={item.href} className="flex flex-wrap items-center gap-3 py-3">
                                <div className="min-w-[200px] flex-1">
                                  <div className="flex items-center gap-2">
                                    <p className="text-[14px] text-dash-fg">{item.label}</p>
                                    {travado && (
                                      <span className="rounded-full border border-dash-hair/[0.18] px-2 py-[1px] text-[10px] uppercase tracking-[0.1em] text-dash-dim">
                                        só dono
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11.5px] text-dash-dim">{item.href}</p>
                                </div>

                                {travado ? (
                                  <p className="text-[11.5px] text-dash-dim">travado no middleware</p>
                                ) : (
                                  <div className="flex gap-1 rounded-full bg-dash-raise p-1">
                                    {ESCOLHAS.map((c) => {
                                      const ativo = atual === c.valor;
                                      return (
                                        <button
                                          key={c.valor}
                                          title={c.dica}
                                          onClick={() => void gravar({ [item.href]: c.valor }, `${item.label} → ${c.rotulo}`)}
                                          disabled={salvando}
                                          className={`rounded-full px-3 py-[6px] text-[12px] transition disabled:opacity-60 ${
                                            ativo ? "bg-dash-brand text-dash-side" : "text-dash-muted hover:text-dash-fg"
                                          }`}
                                        >
                                          {c.rotulo}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Secao>
          </Card>

          {/* ── prévia do menu do visitante ──────────────────────────────── */}
          <div className="lg:sticky lg:top-6 lg:self-start">
            <Card>
              <div className="flex items-baseline justify-between">
                <p className="text-[11px] uppercase tracking-[0.16em] text-dash-dim">A galera vê</p>
                <p className="text-[11px] text-dash-dim">{previa.length} itens</p>
              </div>
              <p className="mt-1 text-[12px] text-dash-muted">
                O menu de quem não é dono, agora. Os marcados com o selo aparecem mas não abrem.
              </p>

              <div className="mt-4 space-y-3">
                {["principal", "conta"].map((gi) => {
                  const lista = previa.filter((i) => i.grupo === gi);
                  if (!lista.length) return null;
                  const titulo = gi === "principal" ? "Principal" : "Conta";
                  return (
                    <div key={gi}>
                      <p className="mb-1.5 text-[10px] uppercase tracking-[0.14em] text-dash-dim/80">{titulo}</p>
                      <div className="space-y-[3px]">
                        {lista.map((i) => (
                          <div
                            key={i.href}
                            className="flex items-center justify-between gap-2 rounded-[8px] px-2.5 py-[7px] text-[12.5px]"
                          >
                            <span className={i.estado === "em_breve" ? "text-dash-muted" : "text-dash-fg"}>{i.label}</span>
                            {i.estado === "em_breve" && (
                              <span className="shrink-0 rounded-full border border-dash-hair/[0.18] px-1.5 py-[1px] text-[9.5px] uppercase tracking-[0.08em] text-dash-dim">
                                em breve
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
                {!previa.length && <p className="py-2 text-[12px] text-dash-dim">menu vazio para os visitantes.</p>}
              </div>

              <div className="mt-4 border-t border-dash-hair/[0.08] pt-3">
                <p className="text-[11px] leading-[1.5] text-dash-dim">
                  {contagem.oculto > 0
                    ? `${contagem.oculto} item(ns) não aparecem para ninguém além de você.`
                    : "nada oculto: os visitantes enxergam a vitrine inteira."}
                </p>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </Shell>
  );
}
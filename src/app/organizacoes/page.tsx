"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Shell from "@/components/dash/Shell";

/* ------------------------------------------------------------------ */
/*  Organizações — a porta de TODO MUNDO (dono, 20/11/2026)            */
/* ------------------------------------------------------------------ */
/*
 * Por que esta tela existe separada da `/admin/organizacoes`:
 * a do admin é a régua do dono (todas as empresas, credencial Saaso,
 * vínculos). Esta é a da pessoa: "as minhas organizações" e o botão de
 * criar uma nova — que antes não existia em lugar nenhum fora do painel
 * do dono ("meus colaboradores não estão conseguindo adicionar").
 *
 * O escopo continua o do produto: quem cria é admin DA PRÓPRIA org e não
 * enxerga as dos outros (o filtro é no servidor, em /api/organizacoes).
 *
 * ── 02/12/2026 — REDESENHO, no desenho da tela de planos ────────────────
 *
 * Dono: *"melhore a página de organizações e deixe parecida com a de planos"*.
 *
 * O que estava errado de verdade, além do desenho: esta tela usava
 * `dash-panel` e `dash-accent`, e **esses dois tokens não existem no tema**
 * (existem `card`, `hair`, `brand`, `line`; confira a lista em
 * `tailwind.config.ts`). Resultado: o cartão não tinha fundo e o botão de criar
 * ficava SEM COR NENHUMA — o principal da tela era um texto solto. Antes de
 * "melhorar o visual", conferir se a classe existe: classe inexistente no
 * Tailwind não dá erro, dá silêncio, e o silêncio passa por decisão de design.
 * (Mesma varredura achou `dash-accent` no CopiarTexto e `dash-surface`/
 * `dash-text` no ChatEscrito — os dois já corrigidos.)
 *
 * Agora segue a gramática da tela de planos: cabeçalho centrado, grade de
 * cartões `rounded-[20px]`, cor da marca no cartão de criar em REPOUSO (não
 * só no hover), rodapé com a escada de plano.
 */

type Papel = "dono" | "admin" | "membro";
type Org = { id: string; nome: string; slug: string; membros?: number; papel?: Papel };
/** O que o plano deixa criar: quantas organizações e quantas já foram usadas. */
type Limite = { plano: string | null; total: number | null; usadas: number; dono: boolean };

const ETIQUETA_PAPEL: Record<Papel, string> = {
  dono: "Você é o dono",
  admin: "Você é admin",
  membro: "Você é membro",
};

export default function OrganizacoesPage() {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [nome, setNome] = useState("");
  const [criando, setCriando] = useState(false);
  const [membroEmail, setMembroEmail] = useState("");
  const [orgDoConvite, setOrgDoConvite] = useState<string>("");
  const [limite, setLimite] = useState<Limite | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      const r = await fetch("/api/organizacoes", { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      setOrgs(Array.isArray(d?.organizacoes) ? d.organizacoes : []);
      setLimite(d?.limite ?? null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "não consegui carregar suas organizações");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const criar = useCallback(async () => {
    setErro("");
    setAviso("");
    const limpo = nome.trim();
    if (limpo.length < 2) {
      setErro("Dê um nome à organização (pelo menos 2 letras).");
      return;
    }
    setCriando(true);
    try {
      const r = await fetch("/api/organizacoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome: limpo }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      setNome("");
      setAviso(`"${d?.organizacao?.nome ?? limpo}" criada. Você é admin dela.`);
      carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "não consegui criar agora");
    } finally {
      setCriando(false);
    }
  }, [nome, carregar]);

  const convidar = useCallback(
    async (orgId: string) => {
      setErro("");
      setAviso("");
      const email = membroEmail.trim();
      if (!email.includes("@")) {
        setErro("E-mail do convidado está incompleto.");
        return;
      }
      try {
        const r = await fetch("/api/organizacoes", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: orgId, membro: { email, papel: "membro" } }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d?.error || `HTTP ${r.status}`);
        setMembroEmail("");
        setOrgDoConvite("");
        setAviso(`${email} entrou na organização.`);
        carregar();
      } catch (e) {
        setErro(e instanceof Error ? e.message : "não consegui convidar");
      }
    },
    [membroEmail, carregar],
  );

  const noTeto = Boolean(limite && limite.total !== null && limite.usadas >= limite.total);
  const sobra = limite && limite.total !== null ? Math.max(0, limite.total - limite.usadas) : null;

  return (
    <Shell titulo="Organizações">
      <div className="mx-auto w-full max-w-6xl">
        <header className="text-center">
          <h2 className="text-[30px] font-semibold leading-tight lg:text-[38px]">
            Suas organizações
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-[14.5px] leading-relaxed text-dash-muted">
            Uma organização é um espaço separado do seu pessoal: acervo próprio, membros próprios e a
            escolha de qual escopo usar em cada conversa. Você é{" "}
            <span className="text-dash-fg">admin</span> da que criar.
          </p>

          {/* Medidor do plano: quem lê sabe quanto cabe ANTES de tentar criar. */}
          {limite && limite.total !== null && (
            <p className="mt-6 inline-flex items-center gap-2 rounded-full border border-dash-hair/10 bg-dash-card px-4 py-2 text-[12.5px] text-dash-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-dash-brand" />
              Plano <span className="text-dash-fg">{limite.plano ?? "atual"}</span>
              <span className="text-dash-dim">·</span>
              <span className={noTeto ? "text-dash-bad" : "text-dash-fg"}>
                {limite.usadas} de {limite.total}
              </span>{" "}
              em uso
            </p>
          )}
          {limite?.dono && (
            <p className="mt-6 inline-flex items-center gap-2 rounded-full border border-dash-hair/10 bg-dash-card px-4 py-2 text-[12.5px] text-dash-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-dash-brand" />
              Conta de dono: sem teto de organizações
            </p>
          )}
        </header>

        {erro && (
          <p className="mt-8 rounded-[20px] border border-dash-bad/30 bg-dash-bad/[0.07] px-5 py-4 text-[13px] text-dash-bad">
            {erro}
          </p>
        )}
        {aviso && (
          <p className="mt-8 rounded-[20px] border border-dash-ok/30 bg-dash-ok/[0.06] px-5 py-4 text-[13px] text-dash-ok">
            {aviso}
          </p>
        )}

        <div className="mt-10 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {/* ── Cartão de criar: a cor da marca mora AQUI, em repouso ── */}
          <section className="flex flex-col rounded-[20px] border border-dash-brand/45 bg-dash-card p-6 shadow-[0_0_0_1px_rgba(255,117,31,0.08)]">
            <span className="mb-3 self-start rounded-full bg-dash-brand/15 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[.14em] text-dash-brand">
              Nova
            </span>
            <h3 className="text-[19px] font-semibold">Criar organização</h3>
            <p className="mt-3 text-[13.5px] leading-relaxed text-dash-muted">
              O nome aparece para os membros. O endereço interno sai dele automaticamente.
            </p>

            <input
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") criar();
              }}
              placeholder="Ex.: Speach"
              maxLength={60}
              disabled={noTeto}
              className="mt-5 w-full rounded-[12px] border border-dash-hair/10 bg-dash-bg/60 px-4 py-3 text-[13.5px] text-dash-fg outline-none transition placeholder:text-dash-muted/60 focus:border-dash-brand/50 disabled:opacity-50"
            />

            <button
              type="button"
              onClick={criar}
              disabled={criando || noTeto}
              title={noTeto ? `Seu plano permite ${limite?.total} organização(ões).` : undefined}
              className="mt-3 inline-flex items-center justify-center rounded-full bg-dash-brand px-5 py-2.5 text-[13.5px] font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {criando ? "Criando" : "Criar"}
            </button>

            {noTeto && (
              <p className="mt-4 text-[12.5px] leading-relaxed text-dash-muted">
                Seu plano já está no limite.{" "}
                <Link href="/planos" className="text-dash-brand hover:underline">
                  Ver planos
                </Link>
              </p>
            )}
            {/* Quando `sobra` é 1 o aviso é útil; quando é 0 quem fala é o bloco
                de teto acima, para não existirem duas frases dizendo o mesmo. */}
            {sobra === 1 && (
              <p className="mt-4 text-[12.5px] leading-relaxed text-dash-muted">
                Cabe mais uma no seu plano.
              </p>
            )}
          </section>

          {/* ── Cartões das organizações ── */}
          {orgs.map((o) => (
            <section
              key={o.id}
              className="flex flex-col rounded-[20px] border border-dash-hair/10 bg-dash-card p-6 transition-colors hover:border-dash-brand/35"
            >
              <span className="mb-3 self-start rounded-full border border-dash-hair/10 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[.14em] text-dash-muted">
                {ETIQUETA_PAPEL[(o.papel ?? "membro") as Papel]}
              </span>
              <h3 className="text-[19px] font-semibold">{o.nome}</h3>
              <p className="mt-2 font-mono text-[12px] text-dash-muted">{o.slug}</p>

              <ul className="mt-5 flex flex-col gap-2 text-[13px] text-dash-fg/85">
                <li>· Acervo próprio, separado do pessoal</li>
                <li>
                  · {o.membros === 1 ? "1 pessoa" : `${o.membros ?? 1} pessoas`} com acesso
                </li>
              </ul>

              <div className="mt-auto pt-6">
                {orgDoConvite === o.id ? (
                  <div className="flex flex-col gap-2">
                    <input
                      value={membroEmail}
                      onChange={(e) => setMembroEmail(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") convidar(o.id);
                      }}
                      placeholder="email@da-pessoa.com"
                      className="w-full rounded-[12px] border border-dash-hair/10 bg-dash-bg/60 px-4 py-2.5 text-[12.5px] text-dash-fg outline-none placeholder:text-dash-muted/60 focus:border-dash-brand/50"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => convidar(o.id)}
                        className="inline-flex flex-1 items-center justify-center rounded-full bg-dash-brand px-4 py-2.5 text-[12.5px] font-semibold text-white transition hover:brightness-110"
                      >
                        Adicionar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOrgDoConvite("");
                          setMembroEmail("");
                        }}
                        className="rounded-full px-3 py-2.5 text-[12.5px] text-dash-muted transition hover:text-dash-fg"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setOrgDoConvite(o.id)}
                    className="inline-flex w-full items-center justify-center rounded-full border border-dash-hair/15 px-5 py-2.5 text-[13px] font-semibold text-dash-fg transition hover:border-dash-brand/50"
                  >
                    Adicionar membro
                  </button>
                )}
              </div>
            </section>
          ))}
        </div>

        {carregando && (
          <p className="mt-8 text-center text-[13px] text-dash-muted">Carregando suas organizações</p>
        )}
        {!carregando && orgs.length === 0 && (
          <p className="mt-8 text-center text-[13px] leading-relaxed text-dash-muted">
            Nenhuma ainda. Crie a primeira no cartão acima: ela nasce só sua, sem herdar nada do seu
            espaço pessoal.
          </p>
        )}

        <footer className="mt-12 text-center text-[12.5px] leading-relaxed text-dash-dim">
          Precisa de mais organizações?{" "}
          <Link href="/planos" className="text-dash-brand hover:underline">
            Veja os planos
          </Link>
        </footer>
      </div>
    </Shell>
  );
}

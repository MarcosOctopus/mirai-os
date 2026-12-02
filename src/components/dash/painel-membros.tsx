"use client";

/**
 * PAINEL DE MEMBROS — quem está na organização e o que cada um faz.
 *
 * Dono, 02/12/2026: *"queria colocar na parte de membros a categoria/cargo dele.
 * Para saber na hora de compartilhar se compartilho aquela categoria inteira ou
 * se só pra ele."*
 *
 * Cargo aqui é FUNÇÃO (Designer, Comercial, Sócio), não permissão. Permissão
 * continua sendo `papel` (admin/membro), que se muda em outro lugar e de
 * propósito: misturar as duas coisas é como se cria "todo mundo é admin".
 *
 * ⚠️ O painel sai da árvore com PORTAL. Ele é aberto de dentro do Shell, que tem
 * ancestrais com `transform` (menu, transições): sem portal, o `fixed` deixa de
 * ser da tela e passa a ser da caixa do pai — o mesmo defeito que encolheu o
 * painel do MCP.
 */
import Link from "next/link";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useState } from "react";

/** Sugestões de partida. É texto livre: isto aqui só evita digitar de novo. */
const CARGOS_SUGERIDOS = [
  "Sócio",
  "Diretor",
  "Administrativo",
  "Comercial",
  "Financeiro",
  "Marketing",
  "Conteúdo",
  "Designer",
  "Desenvolvimento",
  "Suporte",
  "Freelancer",
];

type Membro = {
  email: string;
  nome: string | null;
  foto: string | null;
  papel: string;
  cargo: string | null;
};

type Org = {
  id: string;
  nome: string;
  slug: string;
  papel: string;
  /** Quantos cabem no plano e quantos já estão. `total: null` = sem teto. */
  assentos?: { usados: number; total: number | null; plano: string | null };
  membros: Membro[];
  cargos: { cargo: string; pessoas: number }[];
};

function iniciais(nome: string): string {
  const partes = (nome || "").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "?";
  return (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase();
}

export default function PainelMembros({
  org,
  aoFechar,
}: {
  org: { id: string; nome: string };
  aoFechar: () => void;
}) {
  const [dados, setDados] = useState<Org | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [recado, setRecado] = useState("");
  const [erro, setErro] = useState("");
  const [rascunho, setRascunho] = useState<Record<string, string>>({});
  const [novoEmail, setNovoEmail] = useState("");
  const [novoCargo, setNovoCargo] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const r = await fetch(`/api/organizacoes/membros?org=${encodeURIComponent(org.id)}`, {
        cache: "no-store",
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      const primeira = Array.isArray(d?.orgs) ? (d.orgs[0] as Org) : null;
      setDados(primeira);
      if (!primeira) setErro("não encontrei esta organização na sua conta");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "não consegui carregar os membros");
    } finally {
      setCarregando(false);
    }
  }, [org.id]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") aoFechar();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [aoFechar]);

  /** Salva o cargo de UMA pessoa. Não mexe em papel. */
  const salvarCargo = async (email: string, cargo: string) => {
    setErro("");
    setRecado("");
    try {
      const r = await fetch("/api/organizacoes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: org.id, membro: { email, cargo } }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      setRascunho((v) => {
        const copia = { ...v };
        delete copia[email];
        return copia;
      });
      setRecado(cargo.trim() ? `Cargo de ${email} agora é ${cargo.trim()}.` : `Cargo de ${email} limpo.`);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "não consegui salvar o cargo");
    }
  };

  const adicionar = async () => {
    setErro("");
    setRecado("");
    const email = novoEmail.trim().toLowerCase();
    if (!email.includes("@")) {
      setErro("E-mail incompleto.");
      return;
    }
    try {
      const r = await fetch("/api/organizacoes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        // Campo vazio NÃO manda `cargo`: sem isso, re-adicionar alguém que já
        // está na organização LIMPARIA o cargo dele (vazio = limpar, por
        // desenho da rota).
        body: JSON.stringify({
          id: org.id,
          membro: { email, ...(novoCargo.trim() ? { cargo: novoCargo } : {}) },
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      setRecado(
        `${email} entrou${novoCargo.trim() ? ` como ${novoCargo.trim()}` : ""}. Já pode compartilhar com essa pessoa ou com o cargo dela.`,
      );
      setNovoEmail("");
      setNovoCargo("");
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "não consegui adicionar");
    }
  };

  const noTeto =
    dados?.assentos?.total !== null &&
    dados?.assentos?.total !== undefined &&
    dados.assentos.usados >= dados.assentos.total;

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) aoFechar();
      }}
      className="fixed inset-0 z-[70] overflow-y-auto bg-dash-scrim/60 px-4 py-8 backdrop-blur-md"
    >
      <div className="flex min-h-full items-center justify-center">
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Membros de ${org.nome}`}
          className="w-full max-w-[680px] rounded-[24px] border border-dash-hair/15 bg-dash-bg p-7 text-dash-fg shadow-2xl"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-dash-brand">
                Membros
              </p>
              <h3 className="mt-2 text-[21px] font-semibold leading-tight">{org.nome}</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-dash-muted">
                O cargo é a função de cada um no time. Ele serve para você compartilhar de uma vez com
                quem tem o mesmo cargo, em vez de digitar e-mail por e-mail.
              </p>
              {dados?.assentos && (
                <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-dash-hair/10 bg-dash-card px-3 py-1.5 text-[11.5px] text-dash-muted">
                  <span className="h-1.5 w-1.5 rounded-full bg-dash-brand" />
                  {dados.assentos.total === null ? (
                    <>Sem teto de pessoas no seu plano</>
                  ) : (
                    <>
                      <span className={noTeto ? "text-dash-bad" : "text-dash-fg"}>
                        {dados.assentos.usados} de {dados.assentos.total}
                      </span>{" "}
                      {dados.assentos.total === 1 ? "assento" : "assentos"} usados
                      {dados.assentos.plano ? (
                        <>
                          <span className="text-dash-dim">·</span> plano {dados.assentos.plano}
                        </>
                      ) : null}
                    </>
                  )}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={aoFechar}
              aria-label="Fechar"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] text-dash-muted transition hover:bg-dash-hair/10 hover:text-dash-fg"
            >
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                <path
                  d="M1 1l12 12M13 1L1 13"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  fill="none"
                />
              </svg>
            </button>
          </div>

          {erro && (
            <p className="mt-5 rounded-[14px] border border-dash-bad/30 bg-dash-bad/[0.07] px-4 py-3 text-[12.5px] text-dash-bad">
              {erro}
            </p>
          )}
          {recado && (
            <p className="mt-5 rounded-[14px] border border-dash-ok/30 bg-dash-ok/[0.06] px-4 py-3 text-[12.5px] text-dash-ok">
              {recado}
            </p>
          )}

          {carregando ? (
            <p className="mt-6 text-[13px] text-dash-muted">Carregando membros</p>
          ) : (
            <>
              {dados && dados.cargos.length > 0 && (
                <div className="mt-6 flex flex-wrap gap-2">
                  {dados.cargos.map((c) => (
                    <span
                      key={c.cargo}
                      className="rounded-full border border-dash-hair/12 bg-dash-card px-3 py-1.5 text-[11.5px] text-dash-muted"
                    >
                      {c.cargo}
                      <span className="text-dash-dim"> · {c.pessoas}</span>
                    </span>
                  ))}
                </div>
              )}

              <ul className="mt-6 flex flex-col gap-2">
                {(dados?.membros || []).map((m) => {
                  const valor = rascunho[m.email] ?? m.cargo ?? "";
                  const mudou = rascunho[m.email] !== undefined && rascunho[m.email] !== (m.cargo ?? "");
                  return (
                    <li
                      key={m.email}
                      className="flex flex-wrap items-center gap-3 rounded-[16px] border border-dash-hair/10 bg-dash-card px-4 py-3"
                    >
                      {m.foto ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={m.foto}
                          alt=""
                          width={32}
                          height={32}
                          className="h-8 w-8 shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-dash-hair/12 text-[11px] font-semibold text-dash-muted">
                          {iniciais(m.nome || m.email)}
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] text-dash-fg">
                          {m.nome || m.email}
                        </span>
                        <span className="block truncate text-[11.5px] text-dash-dim">
                          {m.email}
                          {m.papel === "admin" || m.papel === "dono" ? " · administra" : ""}
                        </span>
                      </span>
                      <input
                        value={valor}
                        list="cargos-sugeridos"
                        placeholder="cargo"
                        maxLength={40}
                        onChange={(e) => setRascunho((v) => ({ ...v, [m.email]: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void salvarCargo(m.email, valor);
                        }}
                        className="w-[150px] shrink-0 rounded-[10px] border border-dash-hair/12 bg-dash-bg/60 px-3 py-2 text-[12.5px] text-dash-fg outline-none placeholder:text-dash-dim focus:border-dash-brand/50"
                      />
                      <button
                        type="button"
                        disabled={!mudou}
                        onClick={() => void salvarCargo(m.email, valor)}
                        className="shrink-0 rounded-full bg-dash-brand px-4 py-2 text-[12px] font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-25"
                      >
                        Salvar
                      </button>
                    </li>
                  );
                })}
                {dados && dados.membros.length === 0 && (
                  <li className="rounded-[16px] border border-dash-hair/10 bg-dash-card px-4 py-3 text-[13px] text-dash-muted">
                    Ninguém além de você por aqui.
                  </li>
                )}
              </ul>

              <datalist id="cargos-sugeridos">
                {CARGOS_SUGERIDOS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>

              <div className="mt-6 rounded-[16px] border border-dash-hair/12 bg-dash-card p-4">
                <p className="text-[13px] font-medium">Adicionar alguém</p>
                {noTeto ? (
                  <p className="mt-2 text-[12.5px] leading-relaxed text-dash-muted">
                    Seu plano já está com os {dados?.assentos?.total} assentos ocupados. Para trazer
                    mais gente para esta organização,{" "}
                    <Link href="/planos" className="text-dash-brand hover:underline">
                      veja os planos
                    </Link>
                    . Quem já está aqui continua com o acesso.
                  </p>
                ) : (
                <>
                <p className="mt-1 text-[12px] leading-relaxed text-dash-muted">
                  Já entra com o cargo, para o compartilhamento por cargo funcionar desde o começo.
                </p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    value={novoEmail}
                    onChange={(e) => setNovoEmail(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void adicionar();
                    }}
                    placeholder="email@da-pessoa.com"
                    inputMode="email"
                    className="min-w-0 flex-1 rounded-[10px] border border-dash-hair/12 bg-dash-bg/60 px-3 py-2.5 text-[13px] text-dash-fg outline-none placeholder:text-dash-dim focus:border-dash-brand/50"
                  />
                  <input
                    value={novoCargo}
                    onChange={(e) => setNovoCargo(e.target.value)}
                    list="cargos-sugeridos"
                    placeholder="cargo"
                    maxLength={40}
                    className="w-full rounded-[10px] border border-dash-hair/12 bg-dash-bg/60 px-3 py-2.5 text-[13px] text-dash-fg outline-none placeholder:text-dash-dim focus:border-dash-brand/50 sm:w-[150px]"
                  />
                  <button
                    type="button"
                    onClick={() => void adicionar()}
                    className="shrink-0 rounded-full bg-dash-brand px-5 py-2.5 text-[13px] font-semibold text-white transition hover:brightness-110"
                  >
                    Adicionar
                  </button>
                </div>
                </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

"use client";

/**
 * BOTÃO "CONECTAR MCP" (dono, 01/12/2026: "coloca um botao de conectar ao mcp
 * da arca ja do lado de Fontes").
 *
 * Fica ao lado do seletor Pastas / Youniverse / Fontes, no topo da Arca, e abre
 * o MESMO bloco que a tela Synapse já usa (`BlocoArca`). Reusar é o ponto: duas
 * telas mostrando o mesmo token têm de ler a MESMA fonte (`/api/integracoes/arca`),
 * senão uma delas mente e a pessoa cola um token que não vale.
 *
 * O botão tem o ponto na cor da marca em REPOUSO (convenção da casa: a marca
 * aparece no estado parado, não só no hover).
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { VIDRO } from "@/lib/vidro";
import BlocoArca from "@/components/dash/bloco-arca";

function IconeX({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" className={className} aria-hidden="true">
      <path d="M5 5l10 10M15 5L5 15" />
    </svg>
  );
}

export default function ConectarMCP() {
  const [aberto, setAberto] = useState(false);

  /* ESC de verdade: depois de copiar o token o foco pode cair no <body>, e o
     ouvinte do painel não dispararia. O do documento morre junto com ele. */
  useEffect(() => {
    if (!aberto) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAberto(false);
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [aberto]);

  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-haspopup="dialog"
        className="inline-flex items-center gap-2 rounded-full border border-dash-hair/10 bg-dash-card px-3.5 py-[6px] text-[12px] font-semibold leading-[18px] text-dash-fg transition-colors hover:border-dash-brand/45 hover:text-dash-brandHi"
      >
        <span className="h-[6px] w-[6px] rounded-full bg-dash-brand" aria-hidden="true" />
        Conectar MCP
      </button>

      {/* O PAINEL SAI DA ÁRVORE (portal). O botão mora no flutuante do topo da
          Arca, que tem `-translate-x-1/2`: um ancestral TRANSFORMADO faz o
          `position: fixed` do filho ser relativo a ELE, não à tela. O painel
          então encolhia para a largura da barra (dono, 01/12/2026: "tá com a
          largura errada"). Portal resolve na raiz, e a medida volta a ser a
          mesma do Connect (520px). */}
      {aberto && typeof document !== "undefined" && createPortal(
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setAberto(false);
          }}
          className="fixed inset-0 z-[60] overflow-y-auto bg-dash-scrim/55 px-4 py-6 backdrop-blur-md"
        >
          {/* CENTRALIZA SEM CORTAR. `items-center` num container fixo que não
              rola corta o TOPO do painel quando o conteúdo passa da altura da
              tela (dono, 01/12/2026: "tem que abrir no meio, ta la no topo
              cortado"). Aqui quem rola é o FUNDO, e o painel cresce inteiro:
              fica centrado quando cabe, e a página rola quando não cabe. */}
          <div className="flex min-h-full items-center justify-center">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Conectar ao MCP da Arca"
            className="relative w-full max-w-[520px] rounded-[30px] border border-dash-hair/[0.18] p-7 text-dash-fg"
            style={VIDRO}
          >
            <button
              type="button"
              onClick={() => setAberto(false)}
              aria-label="Fechar"
              className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-[10px] text-dash-fg/70 transition hover:bg-dash-hair/[0.12] hover:text-dash-fg"
            >
              <IconeX className="h-4 w-4" />
            </button>

            <div className="flex items-start gap-3 pr-10">
              <span className="mt-[2px] h-[10px] w-[10px] shrink-0 rounded-[3px] bg-dash-brand" aria-hidden="true" />
              <div>
                <h3 className="text-[19px] font-semibold leading-[1.3] text-dash-fg">Conectar ao MCP da Arca</h3>
                <p className="mt-1 text-[12.5px] leading-[1.6] text-dash-fg/70">
                  É o endereço do acervo para o seu agente ler e escrever. Copie e cole no Claude, no ChatGPT ou em
                  qualquer cliente de MCP.
                </p>
              </div>
            </div>

            <BlocoArca />

            <p className="mt-5 border-t border-dash-hair/[0.12] pt-4 text-[11.5px] leading-[1.6] text-dash-muted">
              Primeira vez?{" "}
              <a href="/boas-vindas" className="font-semibold text-dash-brandHi underline-offset-2 hover:underline">
                Veja o passo a passo por agente
              </a>
              .
            </p>
          </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

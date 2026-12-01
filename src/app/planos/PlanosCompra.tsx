"use client";

/**
 * A COMPRA DOS PLANOS, COM CAMPO DE CUPOM (01/12/2026).
 *
 * Dono: "agora estou na página de pagar e não tem espaço pro código".
 *
 * Como o cupom funciona aqui: o serviço de cobrança já tem um LINK POR PLANO com
 * o desconto aplicado no valor. Então esta tela NÃO desconta na hora do
 * pagamento — ela descobre o link certo e manda a pessoa para lá. O gateway
 * recebe o valor já abatido, sem cupom do lado dele (o Asaas não tem esse
 * objeto).
 *
 * Cupom de RESGATE (100%) não tem link nenhum: quem resgata é o app, com sessão.
 * Aqui a gente só avisa e manda para /resgatar — prometer botão de pagamento
 * para um plano que não se paga seria mentira.
 */

import { useState } from "react";
import Link from "next/link";

import { PLANOS_DO_OS, reais } from "@/lib/planos-do-os";

type LinhaCupom = {
  plan_id: string;
  preco_cheio_centavos: number;
  preco_final_centavos: number;
  link: string | null;
  desconto_percentual: number;
};

type Consulta = {
  ok?: boolean;
  codigo?: string;
  tipo?: "link" | "resgate";
  desconto?: number;
  planos?: LinhaCupom[];
};

export default function PlanosCompra() {
  const [codigo, setCodigo] = useState("");
  const [conferindo, setConferindo] = useState(false);
  const [erro, setErro] = useState("");
  const [cupom, setCupom] = useState<Consulta | null>(null);

  const porPlano = new Map((cupom?.planos || []).map((p) => [p.plan_id, p]));

  async function conferir() {
    setConferindo(true);
    setErro("");
    setCupom(null);
    try {
      const r = await fetch("/api/cupom/consultar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ codigo }),
      });
      const corpo = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(corpo?.error || `não deu para conferir (${r.status})`);
      setCupom(corpo as Consulta);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setConferindo(false);
    }
  }

  const semCupom = !cupom;
  const ehResgate = cupom?.tipo === "resgate";

  return (
    <div className="mx-auto w-full max-w-6xl">
      {/* ── campo do cupom ─────────────────────────────────────────────── */}
      <div className="mx-auto mb-8 w-full max-w-[520px]">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === "Enter" && codigo.trim().length >= 3 && !conferindo) void conferir();
            }}
            placeholder="Tenho um cupom"
            maxLength={16}
            className="h-12 min-w-0 flex-1 rounded-full border border-dash-hair/15 bg-dash-card px-5 font-mono text-[15px] tracking-[0.08em] text-dash-fg outline-none placeholder:font-sans placeholder:tracking-normal placeholder:text-dash-dim focus:border-dash-brand/60"
          />
          <button
            type="button"
            onClick={conferir}
            disabled={conferindo || codigo.trim().length < 3}
            className="h-12 shrink-0 rounded-full border border-dash-hair/15 px-6 text-[13.5px] font-semibold text-dash-fg transition hover:border-dash-brand/50 disabled:opacity-40"
          >
            {conferindo ? "Conferindo…" : "Aplicar"}
          </button>
        </div>

        {erro ? (
          <p className="mt-2.5 text-center text-[12.5px] text-[#ff9f8a]">{erro}</p>
        ) : null}

        {cupom?.ok ? (
          <div className="mt-3 rounded-[16px] border border-dash-brand/30 bg-dash-card px-4 py-3 text-center">
            <p className="text-[13.5px] text-dash-fg">
              Cupom <span className="font-mono">{cupom.codigo}</span>{" "}
              {ehResgate ? "libera o plano de graça" : `aplicado: ${cupom.desconto}% de desconto`}
            </p>
            {ehResgate ? (
              <p className="mt-1 text-[12.5px] leading-relaxed text-dash-muted">
                Este é um código de resgate: não passa por pagamento.{" "}
                <Link href="/resgatar" className="text-dash-brand hover:underline">
                  Entre na sua conta e resgate
                </Link>
                .
              </p>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setCupom(null);
                  setCodigo("");
                }}
                className="mt-1 text-[12px] text-dash-dim underline hover:text-dash-muted"
              >
                remover cupom
              </button>
            )}
          </div>
        ) : null}
      </div>

      {/* ── cartões ────────────────────────────────────────────────────── */}
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {PLANOS_DO_OS.map((p) => {
          const linha = porPlano.get(p.id);
          const comDesconto = !semCupom && !!linha;
          const precoFinal = comDesconto ? linha!.preco_final_centavos : p.valorCentavos;
          const linkPagamento = comDesconto ? linha!.link : p.link;
          const mostraBotao = !comDesconto || !ehResgate;

          return (
            <section
              key={p.id}
              className={`flex flex-col rounded-[20px] border p-6 transition-all ${
                p.destaque
                  ? "border-dash-brand/45 bg-dash-card shadow-[0_0_0_1px_rgba(255,117,31,0.08)]"
                  : "border-dash-hair/10 bg-dash-card"
              }`}
            >
              {p.destaque && (
                <span className="mb-3 self-start rounded-full bg-dash-brand/15 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[.14em] text-dash-brand">
                  Mais escolhido
                </span>
              )}
              <h2 className="text-[19px] font-semibold">{p.nome}</h2>

              {comDesconto && precoFinal < linha!.preco_cheio_centavos ? (
                <p className="mt-3 flex flex-col">
                  <span className="text-[13px] text-dash-dim line-through">
                    R$ {reais(linha!.preco_cheio_centavos)}
                  </span>
                  <span className="flex items-baseline gap-1">
                    <span className="public-sans text-[30px] font-semibold leading-none text-dash-brand">
                      R$ {reais(precoFinal)}
                    </span>
                    <span className="text-[12.5px] text-dash-muted">/mês</span>
                  </span>
                </p>
              ) : (
                <p className="mt-3 flex items-baseline gap-1">
                  <span className="public-sans text-[30px] font-semibold leading-none">
                    R$ {reais(precoFinal)}
                  </span>
                  <span className="text-[12.5px] text-dash-muted">/mês</span>
                </p>
              )}

              <p className="mt-4 min-h-[52px] text-[13.5px] leading-relaxed text-dash-muted">{p.resumo}</p>
              <ul className="mt-4 flex flex-col gap-2 text-[13px] text-dash-fg/85">
                <li>· Todas as ferramentas do OS</li>
                <li>· A Arca, o Arquiteto e os agentes</li>
                <li>· Assinatura mensal no cartão, Pix ou boleto</li>
              </ul>

              {mostraBotao ? (
                <a
                  href={linkPagamento || p.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`mt-6 inline-flex items-center justify-center rounded-full px-5 py-2.5 text-[13.5px] font-semibold transition-all ${
                    p.destaque || comDesconto
                      ? "bg-dash-brand text-white hover:brightness-110"
                      : "border border-dash-hair/15 text-dash-fg hover:border-dash-brand/50"
                  }`}
                >
                  {comDesconto ? `Assinar com desconto · R$ ${reais(precoFinal)}` : `Assinar ${p.nome}`}
                </a>
              ) : (
                <Link
                  href="/resgatar"
                  className="mt-6 inline-flex items-center justify-center rounded-full bg-dash-brand px-5 py-2.5 text-[13.5px] font-semibold text-white transition-all hover:brightness-110"
                >
                  Resgatar grátis
                </Link>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

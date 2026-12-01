"use client";

/**
 * /resgatar — ONDE A PESSOA TROCA UM CUPOM DE 100% POR ACESSO (01/12/2026).
 *
 * Por que existe: o gateway cobra no mínimo R$ 5,00, então cupom de 100% não
 * vira link de pagamento. Vira código de resgate, aplicado pelo plano de
 * controle. A pessoa entra logada, digita o código e o plano liga na hora.
 *
 * O que a tela NÃO faz: não pergunta e-mail nem organização. Quem é a pessoa
 * vem da sessão (o servidor resolve). Campo de identidade em tela de resgate é
 * convite para liberar plano na conta dos outros.
 */

import { useState } from "react";
import Shell from "@/components/dash/Shell";

type Resultado = {
  ok?: boolean;
  codigo?: string;
  plano?: string;
  plano_anterior?: string | null;
  libera_ate?: string | null;
  sem_prazo?: boolean;
};

export default function ResgatarPage() {
  const [codigo, setCodigo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState<Resultado | null>(null);

  async function resgatar() {
    setEnviando(true);
    setErro("");
    setFeito(null);
    try {
      const r = await fetch("/api/resgatar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ codigo }),
      });
      const corpo = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(corpo?.error || `não deu (${r.status})`);
      setFeito(corpo as Resultado);
      setCodigo("");
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  const ate = feito?.libera_ate
    ? new Date(feito.libera_ate).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" })
    : null;

  return (
    <Shell titulo="Resgatar código">
      <div className="mx-auto flex w-full max-w-[560px] flex-col gap-5 px-1 py-6">
        <div>
          <h1 className="text-[22px] font-semibold text-[#F9F9F9]">Resgatar código</h1>
          <p className="mt-1 text-[14px] leading-[1.6] text-[#A7A7A7]">
            Tem um código de acesso liberado? Digite abaixo e o plano liga na hora, sem pagamento.
          </p>
        </div>

        {erro ? (
          <div className="rounded-[14px] border border-[#7a2b12] bg-[#1a0d08] px-4 py-3 text-[13px] text-[#ffb59a]">
            {erro}
          </div>
        ) : null}

        {feito?.ok ? (
          <div className="rounded-[16px] border border-[#1f4d33] bg-[#0b1712] p-5">
            <div className="text-[13px] uppercase tracking-[0.14em] text-[#9fe3bd]">Liberado</div>
            <p className="mt-2 text-[15px] text-[#F9F9F9]">
              O plano <span className="font-mono">{feito.plano}</span> está ativo na sua conta.
            </p>
            <p className="mt-1 text-[13px] text-[#A7A7A7]">
              {feito.sem_prazo
                ? "Sem prazo de término: fica ativo até ser cancelado."
                : ate
                  ? `Vale até ${ate}, depois volta para o plano anterior.`
                  : "Prazo de validade registrado no momento do resgate."}
            </p>
            <a
              href="/dashboard"
              className="mt-4 inline-flex h-11 items-center rounded-[12px] bg-[#E85002] px-5 text-[14px] font-medium text-[#0A0A0A]"
            >
              Ir para o app
            </a>
          </div>
        ) : (
          <div className="rounded-[16px] border border-[#333] bg-[#0A0A0A] p-5">
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] text-[#A7A7A7]">Código</span>
              <input
                value={codigo}
                onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && codigo.trim().length >= 3 && !enviando) void resgatar();
                }}
                placeholder="ARCA100"
                maxLength={16}
                className="h-12 rounded-[12px] border border-[#333] bg-[#111] px-3 font-mono text-[16px] tracking-[0.1em] text-[#F9F9F9] outline-none focus:border-[#E85002]"
              />
            </label>
            <button
              onClick={resgatar}
              disabled={enviando || codigo.trim().length < 3}
              className="mt-4 h-11 w-full rounded-[12px] bg-[#E85002] px-4 text-[14px] font-medium text-[#0A0A0A] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {enviando ? "Conferindo…" : "Resgatar"}
            </button>
            <p className="mt-3 text-[11.5px] leading-[1.55] text-[#646464]">
              O resgate vale para a conta que está logada agora. O código é de uso único por conta.
            </p>
          </div>
        )}
      </div>
    </Shell>
  );
}
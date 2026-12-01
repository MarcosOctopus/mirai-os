"use client";

/**
 * O BOTÃO DE SAIR DA SEQUÊNCIA (cliente).
 *
 * Só confirma o que o servidor já validou: o token veio no link do e-mail e a
 * página conferiu antes de desenhar este botão. Aqui não se decide nada, só se
 * avisa o servidor — e a resposta dele é o que aparece na tela.
 */
import { useState } from "react";

export default function ConfirmarDescadastro({ email, token }: { email: string; token: string }) {
  const [estado, setEstado] = useState<"parado" | "enviando" | "pronto" | "erro">("parado");
  const [recado, setRecado] = useState("");

  async function confirmar() {
    setEstado("enviando");
    try {
      const r = await fetch("/api/nutricao/descadastrar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ e: email, t: token }),
      });
      const d = (await r.json().catch(() => ({}))) as { recado?: string; erro?: string };
      if (!r.ok) throw new Error(d?.erro || `HTTP ${r.status}`);
      setRecado(d?.recado || "Pronto.");
      setEstado("pronto");
    } catch (e) {
      setRecado(e instanceof Error ? e.message : "não deu para completar");
      setEstado("erro");
    }
  }

  if (estado === "pronto") {
    return (
      <p className="mt-6 text-[15px] leading-relaxed text-dash-fg">
        {recado}
        <br />
        <span className="text-dash-muted">Você continua com acesso ao MIRAI OS normalmente.</span>
      </p>
    );
  }

  return (
    <div className="mt-7">
      <button
        onClick={confirmar}
        disabled={estado === "enviando"}
        className="inline-flex h-11 items-center rounded-full bg-dash-brand px-6 text-[14px] font-semibold text-white transition-all hover:brightness-110 disabled:opacity-60"
      >
        {estado === "enviando" ? "Confirmando..." : "Confirmar: não quero mais receber"}
      </button>
      {estado === "erro" && (
        <p className="mt-4 text-[13.5px] text-red-400">Não deu para completar: {recado}</p>
      )}
    </div>
  );
}

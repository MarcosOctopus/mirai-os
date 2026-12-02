"use client";

/**
 * AnelCiclo — o contador circular do ciclo do cliente.
 *
 * Pedido do dono (02/12/2026): "um contador em círculo que vai se completando até o
 * fim do ciclo". E a régua visual: "a dele parece com os outros limites e dados no
 * card de minha conta e faturamento" — por isso usa os MESMOS tokens do resto do
 * painel (`dash-brand`, `dash-hair`, `dash-warn`), a mesma fonte de número
 * (Public Sans) e o mesmo raio de canto. Anel que inventa cor própria vira corpo
 * estranho no card.
 *
 * O que ele mostra: quanto do ciclo JÁ passou (o traço cresce no sentido horário) e,
 * no centro, quantos dias restam — que é o número que a pessoa procura de verdade.
 *
 * Sem animação além do traço: nada pisca, nada gira. Número que se mexe sozinho
 * atrapalha a leitura.
 */
import type { EstadoCiclo } from "@/lib/ciclo";

const COR: Record<EstadoCiclo, string> = {
  em_curso: "rgb(var(--dash-brand))",
  atencao: "rgb(var(--dash-warn))",
  aguardando_pagamento: "#ff2d55",
  encerrado: "#ff2d55",
};

export default function AnelCiclo({
  pct,
  restamDias,
  estado,
  tamanho = 36,
  rotulo,
  legenda,
}: {
  /** 0 a 100 — quanto do ciclo já andou. */
  pct: number;
  /** Dias que restam (0 quando acabou). */
  restamDias: number;
  estado: EstadoCiclo;
  /** Diâmetro em px: 36 na lista, 120 no detalhe. */
  tamanho?: number;
  /** Nome acessível. Sem isso, leitor de tela lê um círculo mudo. */
  rotulo?: string;
  /** Texto opcional abaixo dos dias (ex.: "de 30"). */
  legenda?: string;
}) {
  const traco = Math.max(3, Math.round(tamanho / 12));
  const raio = (tamanho - traco) / 2;
  const volta = 2 * Math.PI * raio;
  const andado = Math.min(Math.max(pct, 0), 100) / 100;
  const cor = COR[estado];
  const numero = Math.max(0, Math.round(restamDias));

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: tamanho, height: tamanho }}
      role="img"
      aria-label={rotulo || `${numero} dias restantes no ciclo`}
    >
      <svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} className="-rotate-90">
        <circle
          cx={tamanho / 2}
          cy={tamanho / 2}
          r={raio}
          fill="none"
          stroke="rgb(var(--dash-hair) / 0.14)"
          strokeWidth={traco}
        />
        <circle
          cx={tamanho / 2}
          cy={tamanho / 2}
          r={raio}
          fill="none"
          stroke={cor}
          strokeWidth={traco}
          strokeLinecap="round"
          strokeDasharray={`${volta * andado} ${volta}`}
          style={{ transition: "stroke-dasharray 400ms ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span
          className="public-sans font-medium tabular-nums"
          style={{ fontSize: tamanho >= 100 ? 30 : 13, color: "rgb(var(--dash-fg))" }}
        >
          {numero}
        </span>
        <span
          className="uppercase tracking-[0.14em] text-dash-dim"
          style={{ fontSize: tamanho >= 100 ? 10 : 7, marginTop: tamanho >= 100 ? 4 : 1 }}
        >
          {legenda || (numero === 1 ? "dia" : "dias")}
        </span>
      </div>
    </div>
  );
}
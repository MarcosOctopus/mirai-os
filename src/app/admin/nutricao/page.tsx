"use client";

/**
 * NUTRIÇÃO — a tela que mostra a régua trabalhando.
 *
 * Dono, 01/12/2026: *"fazer a regra de nutrição"*. Esta tela não dispara nada:
 * quem envia é o cron chamando `/api/nutricao/rodar`. Aqui só se VÊ quem está
 * na régua, em que passo, quando recebeu a última e o que a régua vai mandar.
 *
 * A lista de passos vem do servidor (`/api/nutricao/status`), não de uma cópia
 * escrita aqui — assim a tela nunca mente sobre o que está programado.
 */
import { useCallback, useEffect, useState } from "react";

type Linha = {
  email: string;
  nome: string | null;
  iniciado_em: string;
  passo: number;
  status: string;
  ultimo_envio: string | null;
  envios: number;
};
type Passo = { id: number; apos_dias: number; assunto: string };
type Resposta = {
  ok: boolean;
  resumo: {
    total: number;
    ativos: number;
    concluidos: number;
    parados: number;
    descadastraram: number;
    envios: number;
    correio: string;
    de: string;
    respostas_para: string;
  };
  regua: Passo[];
  pessoas: Linha[];
  erro?: string;
};

const ROTULO_STATUS: Record<string, string> = {
  ativo: "Na régua",
  concluido: "Sequência completa",
  parado: "Parado",
  descadastraram: "Pediu para sair",
};

function dataCurta(iso: string | null): string {
  if (!iso) return "nunca";
  const d = new Date(iso);
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export default function NutricaoAdmin() {
  const [dados, setDados] = useState<Resposta | null>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const r = await fetch("/api/nutricao/status", { cache: "no-store" });
      const d = (await r.json().catch(() => ({}))) as Resposta & { erro?: string; error?: string };
      if (!r.ok) throw new Error(d?.erro || d?.error || `HTTP ${r.status}`);
      setDados(d);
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

  return (
    <main className="min-h-dvh bg-dash-bg px-6 py-10 text-dash-fg">
      <div className="mx-auto w-full max-w-[980px]">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-[.16em] text-dash-brand">Mirai OS</p>
            <h1 className="mt-2 text-[26px] font-semibold leading-tight">Nutrição</h1>
            <p className="mt-2 max-w-[560px] text-[13.5px] leading-relaxed text-dash-muted">
              A sequência de acompanhamento de quem foi convidado. Sai uma vez por dia,
              de segunda a sexta, entre 9h e 18h. Para sozinha depois do último e-mail.
            </p>
          </div>
          <button
            onClick={() => void carregar()}
            className="inline-flex h-10 items-center rounded-full border border-dash-hair/15 px-5 text-[13px] hover:border-dash-brand/50"
          >
            {carregando ? "Atualizando..." : "Atualizar"}
          </button>
        </header>

        {erro && (
          <div className="mb-6 rounded-[14px] border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-300">
            {erro}
          </div>
        )}

        {dados?.resumo && (
          <section className="mb-8 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              ["Na régua", dados.resumo.ativos],
              ["Concluíram", dados.resumo.concluidos],
              ["Parados", dados.resumo.parados],
              ["Pediu para sair", dados.resumo.descadastraram],
              ["E-mails enviados", dados.resumo.envios],
            ].map(([rotulo, valor]) => (
              <div key={String(rotulo)} className="rounded-[16px] border border-dash-hair/10 bg-dash-card p-4">
                <p className="text-[11px] uppercase tracking-[.12em] text-dash-muted">{rotulo}</p>
                <p className="mt-2 text-[24px] font-semibold leading-none">{String(valor)}</p>
              </div>
            ))}
          </section>
        )}

        {dados?.regua && (
          <section className="mb-8">
            <h2 className="mb-3 text-[15px] font-semibold">A régua</h2>
            <ol className="flex flex-col gap-2">
              {dados.regua.map((p) => (
                <li
                  key={p.id}
                  className="flex items-baseline gap-3 rounded-[14px] border border-dash-hair/10 bg-dash-card px-4 py-3"
                >
                  <span className="text-[12px] tabular-nums text-dash-brand">
                    {p.apos_dias === 0 ? "na hora" : `+${p.apos_dias}d`}
                  </span>
                  <span className="text-[13.5px] text-dash-fg/90">{p.assunto}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {dados?.resumo && (
          <p className="mb-8 text-[12.5px] leading-relaxed text-dash-dim">
            Remetente: <span className="text-dash-muted">{dados.resumo.de}</span> · respostas caem em{" "}
            <span className="text-dash-muted">{dados.resumo.respostas_para}</span> · correio{" "}
            <span className="text-dash-muted">{dados.resumo.correio}</span>
          </p>
        )}

        <section>
          <h2 className="mb-3 text-[15px] font-semibold">Quem está na régua</h2>
          {dados?.pessoas?.length ? (
            <div className="overflow-x-auto rounded-[16px] border border-dash-hair/10">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="bg-dash-card text-[11px] uppercase tracking-[.1em] text-dash-muted">
                    <th className="px-4 py-3 font-medium">E-mail</th>
                    <th className="px-4 py-3 font-medium">Entrou</th>
                    <th className="px-4 py-3 font-medium">Passo</th>
                    <th className="px-4 py-3 font-medium">Último envio</th>
                    <th className="px-4 py-3 font-medium">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {dados.pessoas.map((p) => (
                    <tr key={p.email} className="border-t border-dash-hair/10">
                      <td className="px-4 py-3 text-dash-fg/90">{p.email}</td>
                      <td className="px-4 py-3 text-dash-muted">{dataCurta(p.iniciado_em)}</td>
                      <td className="px-4 py-3 tabular-nums text-dash-muted">
                        {p.passo < 0 ? "nenhum" : `${p.passo + 1} de ${dados.regua.length}`}
                      </td>
                      <td className="px-4 py-3 text-dash-muted">{dataCurta(p.ultimo_envio)}</td>
                      <td className="px-4 py-3 text-dash-muted">{ROTULO_STATUS[p.status] || p.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="rounded-[16px] border border-dash-hair/10 bg-dash-card px-4 py-6 text-[13.5px] text-dash-muted">
              Ninguém na régua ainda. Quem você criar em Clientes entra aqui sozinho.
            </p>
          )}
        </section>
      </div>
    </main>
  );
}

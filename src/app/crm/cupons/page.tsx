"use client";

/**
 * /crm/cupons — CRIADOR DE CUPOM DE DESCONTO (30/11/2026).
 *
 * COMO FUNCIONA (é o que a tela precisa dizer sem mentir):
 * o Asaas NÃO tem cupom. O que ele tem é LINK DE PAGAMENTO com valor fixo. Então
 * cada cupom cria um link próprio, com o valor já descontado, e o plano continua
 * vindo do `externalReference` mantendo a mesma doutrina: quem liga o plano é o
 * webhook, nunca o navegador.
 *
 * CONSEQUÊNCIA: o link é RECURRENT, então o desconto vale ENQUANTO a assinatura
 * existir. Não é "só no primeiro mês" — a tela avisa isso em cima do formulário.
 *
 * Leitura:  GET  /api/crm/cupons            | POST /api/crm/cupons
 * Desligar: POST /api/crm/cupons/{codigo}   (desativa também no gateway)
 */

import { useCallback, useEffect, useMemo, useState } from "react";

import Shell from "@/components/dash/Shell";

type Cupom = {
  codigo: string;
  plan_id: string;
  desconto_tipo: "percent" | "valor";
  desconto: number;
  preco_cheio_centavos: number;
  preco_final_centavos: number;
  expira_em: string | null;
  link: string | null;
  ativo: boolean;
  criado_em: string | null;
};

type Plano = { plan_id: string; nome?: string; name?: string; preco_centavos?: number };

const PLANOS_DO_LINK = ["mirai_basico", "mirai_intermediario", "mirai_profissional", "mirai_avancado"];

const ROTULO_PLANO: Record<string, string> = {
  mirai_basico: "Básico",
  mirai_intermediario: "Intermediário",
  mirai_profissional: "Profissional",
  mirai_avancado: "Avançado",
};

function reais(centavos?: number | null) {
  const v = Number(centavos || 0) / 100;
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function CuponsPage() {
  const [conta, setConta] = useState<{ nome?: string; email?: string } | null>(null);
  const [cupons, setCupons] = useState<Cupom[]>([]);
  const [planos, setPlanos] = useState<Plano[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  const [codigo, setCodigo] = useState("");
  const [plano, setPlano] = useState("mirai_basico");
  const [tipo, setTipo] = useState<"percent" | "valor">("percent");
  const [desconto, setDesconto] = useState("20");
  const [expira, setExpira] = useState("");
  const [criado, setCriado] = useState<Cupom | null>(null);
  const [copiado, setCopiado] = useState("");

  const carregar = useCallback(async () => {
    // Cada leitura falha por conta própria (01/12/2026). Antes, um erro nos
    // cupons derrubava o carregamento inteiro e o seletor de Plano ficava VAZIO
    // sem explicação — o dono viu exatamente isso. Agora a lista de planos
    // sobrevive mesmo com a cobrança fora do ar, e o recado diz o que falhou.
    setErro("");
    const [rc, rp] = await Promise.allSettled([
      fetch("/api/crm/cupons", { cache: "no-store" }),
      fetch("/api/admin/planos?acao=planos", { cache: "no-store" }),
    ]);

    const falhas: string[] = [];

    if (rc.status === "fulfilled") {
      const dc = await rc.value.json().catch(() => ({}));
      if (rc.value.ok) setCupons(Array.isArray(dc?.cupons) ? dc.cupons : []);
      else falhas.push(dc?.error || `cupons: ${rc.value.status}`);
    } else {
      falhas.push("cupons: não consegui falar com o servidor");
    }

    let doCatalogo: Plano[] = [];
    if (rp.status === "fulfilled") {
      const dp = await rp.value.json().catch(() => ({}));
      const lista: Plano[] = Array.isArray(dp) ? dp : Array.isArray(dp?.planos) ? dp.planos : [];
      doCatalogo = lista.filter((p) => PLANOS_DO_LINK.includes(p.plan_id));
      if (!rp.value.ok && lista.length === 0) falhas.push(dp?.error || `planos: ${rp.value.status}`);
    } else {
      falhas.push("planos: não consegui falar com o servidor");
    }
    // Sem catálogo do servidor, o formulário ainda funciona com os quatro planos
    // que aceitam link de pagamento — melhor que um campo vazio e mudo.
    setPlanos(doCatalogo.length ? doCatalogo : PLANOS_DO_LINK.map((id) => ({ plan_id: id })));

    if (falhas.length) setErro(falhas.join(" · "));
    setCarregando(false);
  }, []);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setConta(d?.conta || d?.usuario || d || null))
      .catch(() => setConta(null));
    void carregar();
  }, [carregar]);

  const precoDoPlano = useMemo(() => {
    const p = planos.find((x) => x.plan_id === plano);
    return Number(p?.preco_centavos || 0);
  }, [planos, plano]);

  const previa = useMemo(() => {
    const d = Number(desconto.replace(",", "."));
    if (!precoDoPlano || !Number.isFinite(d) || d <= 0) return null;
    const final = tipo === "percent"
      ? Math.round(precoDoPlano * (100 - d) / 100)
      : precoDoPlano - Math.round(d * 100);
    return { cheio: precoDoPlano, final };
  }, [precoDoPlano, desconto, tipo]);

  async function criar() {
    setSalvando(true);
    setErro("");
    setAviso("");
    setCriado(null);
    try {
      const d = Number(desconto.replace(",", "."));
      const r = await fetch("/api/crm/cupons", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          codigo,
          plan_id: plano,
          desconto_tipo: tipo,
          desconto: tipo === "percent" ? Math.round(d) : d,
          expira_em: expira || null,
        }),
      });
      const corpo = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(corpo?.error || `falhou (${r.status})`);
      setCriado(corpo as Cupom);
      setAviso(`Cupom ${corpo.codigo} criado. O link já está valendo.`);
      setCodigo("");
      await carregar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  async function desativar(c: Cupom) {
    if (!confirm(`Desligar o cupom ${c.codigo}? O link deixa de aceitar pagamento.`)) return;
    setErro("");
    try {
      const r = await fetch(`/api/crm/cupons/${encodeURIComponent(c.codigo)}`, { method: "POST" });
      const corpo = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(corpo?.error || `falhou (${r.status})`);
      if (corpo?.aviso) setAviso(`Desligado aqui. Aviso do gateway: ${corpo.aviso}`);
      else setAviso(`Cupom ${c.codigo} desligado (aqui e no gateway).`);
      await carregar();
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  async function copiar(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(link);
      setTimeout(() => setCopiado(""), 2000);
    } catch {
      setErro("o navegador não deixou copiar — selecione o link e copie na mão");
    }
  }

  return (
    <Shell titulo="Cupons" usuario={{ nome: conta?.nome, email: conta?.email, ehDono: true }}>
      <div className="flex flex-col gap-6 px-4 py-6 md:px-8">
        <div>
          <h1 className="text-[22px] font-semibold text-[#F9F9F9]">Cupom de desconto</h1>
          <p className="mt-1 max-w-[860px] text-[14px] text-[#A7A7A7]">
            O cupom cria um <span className="text-[#F9F9F9]">link de pagamento próprio</span> com o
            valor já descontado. O plano liga sozinho quando o pagamento entra, pelo mesmo caminho
            de sempre. O desconto vale enquanto a assinatura existir, não só no primeiro mês.
          </p>
        </div>

        {erro ? (
          <div className="rounded-[14px] border border-[#7a2b12] bg-[#1a0d08] px-4 py-3 text-[13px] text-[#ffb59a]">
            {erro}
          </div>
        ) : null}
        {aviso ? (
          <div className="rounded-[14px] border border-[#1f4d33] bg-[#0b1712] px-4 py-3 text-[13px] text-[#9fe3bd]">
            {aviso}
          </div>
        ) : null}

        <div className="grid gap-5 lg:grid-cols-[minmax(320px,420px)_1fr]">
          <section className="rounded-[16px] border border-[#333] bg-[#0A0A0A] p-5">
            <h2 className="text-[13px] uppercase tracking-[0.14em] text-[#646464]">Novo cupom</h2>

            <div className="mt-4 flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] text-[#A7A7A7]">Código</span>
                <input
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                  placeholder="BLACK50"
                  maxLength={16}
                  className="h-11 rounded-[12px] border border-[#333] bg-[#111] px-3 font-mono text-[14px] tracking-[0.08em] text-[#F9F9F9] outline-none focus:border-[#E85002]"
                />
                <span className="text-[11px] text-[#646464]">3 a 16 letras/números. É o que o cliente digita na divulgação.</span>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] text-[#A7A7A7]">Plano</span>
                <select
                  value={plano}
                  onChange={(e) => setPlano(e.target.value)}
                  className="h-11 rounded-[12px] border border-[#333] bg-[#111] px-3 text-[14px] text-[#F9F9F9] outline-none focus:border-[#E85002]"
                >
                  {planos.map((p) => (
                    <option key={p.plan_id} value={p.plan_id}>
                      {ROTULO_PLANO[p.plan_id] || p.nome || p.name || p.plan_id}
                      {p.preco_centavos ? ` — ${reais(p.preco_centavos)}` : ""}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] text-[#A7A7A7]">Desconto em</span>
                  <select
                    value={tipo}
                    onChange={(e) => setTipo(e.target.value as "percent" | "valor")}
                    className="h-11 rounded-[12px] border border-[#333] bg-[#111] px-3 text-[14px] text-[#F9F9F9] outline-none focus:border-[#E85002]"
                  >
                    <option value="percent">% (porcentagem)</option>
                    <option value="valor">R$ (valor fixo)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] text-[#A7A7A7]">{tipo === "percent" ? "Percentual" : "Reais"}</span>
                  <input
                    value={desconto}
                    onChange={(e) => setDesconto(e.target.value)}
                    inputMode="decimal"
                    className="h-11 rounded-[12px] border border-[#333] bg-[#111] px-3 text-[14px] text-[#F9F9F9] outline-none focus:border-[#E85002]"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] text-[#A7A7A7]">Vale até (opcional)</span>
                <input
                  type="date"
                  value={expira}
                  onChange={(e) => setExpira(e.target.value)}
                  className="h-11 rounded-[12px] border border-[#333] bg-[#111] px-3 text-[14px] text-[#F9F9F9] outline-none focus:border-[#E85002]"
                />
              </label>

              {previa ? (
                <div className="rounded-[12px] border border-[#333] bg-[#111] px-3 py-2.5 text-[13px] text-[#A7A7A7]">
                  <span className="text-[#F9F9F9]">{reais(previa.cheio)}</span>
                  <span className="mx-2 text-[#646464]">→</span>
                  <span className="font-medium text-[#E85002]">{reais(previa.final)}</span>
                  <span className="ml-2 text-[11px] text-[#646464]">por mês</span>
                </div>
              ) : null}

              <button
                onClick={criar}
                disabled={salvando || codigo.trim().length < 3 || !previa || previa.final < 100}
                className="h-11 rounded-[12px] bg-[#E85002] px-4 text-[14px] font-medium text-[#0A0A0A] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {salvando ? "Criando no gateway…" : "Criar cupom e link"}
              </button>
            </div>
          </section>

          <section className="flex flex-col gap-4">
            {criado?.link ? (
              <div className="rounded-[16px] border border-[#1f4d33] bg-[#0b1712] p-5">
                <div className="text-[13px] uppercase tracking-[0.14em] text-[#9fe3bd]">Link pronto</div>
                <div className="mt-2 font-mono text-[13px] break-all text-[#F9F9F9]">{criado.link}</div>
                <div className="mt-3 flex gap-2">
                  <button
                    onClick={() => copiar(criado.link as string)}
                    className="h-10 rounded-[12px] border border-[#333] px-4 text-[13px] text-[#F9F9F9]"
                  >
                    {copiado === criado.link ? "copiado" : "copiar link"}
                  </button>
                  <a
                    href={criado.link}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-10 items-center rounded-[12px] border border-[#333] px-4 text-[13px] text-[#F9F9F9]"
                  >
                    abrir checkout
                  </a>
                </div>
              </div>
            ) : null}

            <div className="rounded-[16px] border border-[#333] bg-[#0A0A0A]">
              <div className="flex items-center justify-between border-b border-[#222] px-5 py-3">
                <h2 className="text-[13px] uppercase tracking-[0.14em] text-[#646464]">Cupons</h2>
                <span className="text-[12px] text-[#646464]">{cupons.length}</span>
              </div>

              {carregando ? (
                <div className="px-5 py-6 text-[13px] text-[#A7A7A7]">carregando…</div>
              ) : cupons.length === 0 ? (
                <div className="px-5 py-6 text-[13px] text-[#A7A7A7]">
                  Nenhum cupom ainda. O primeiro sai do formulário ao lado.
                </div>
              ) : (
                <ul className="divide-y divide-[#1c1c1c]">
                  {cupons.map((c) => (
                    <li key={c.codigo} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[14px] tracking-[0.06em] text-[#F9F9F9]">{c.codigo}</span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] ${
                              c.ativo
                                ? "border-[#1f4d33] text-[#9fe3bd]"
                                : "border-[#3a3a3a] text-[#777]"
                            }`}
                          >
                            {c.ativo ? "ativo" : "desligado"}
                          </span>
                        </div>
                        <div className="truncate text-[12px] text-[#A7A7A7]">
                          {ROTULO_PLANO[c.plan_id] || c.plan_id} ·{" "}
                          {c.desconto_tipo === "percent" ? `${c.desconto}%` : reais(c.desconto * 100)} ·{" "}
                          {reais(c.preco_cheio_centavos)} → <span className="text-[#E85002]">{reais(c.preco_final_centavos)}</span>
                          {c.expira_em ? ` · até ${c.expira_em.split("-").reverse().join("/")}` : ""}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {c.link ? (
                          <button
                            onClick={() => copiar(c.link as string)}
                            className="h-9 rounded-[10px] border border-[#333] px-3 text-[12px] text-[#F9F9F9]"
                          >
                            {copiado === c.link ? "copiado" : "copiar link"}
                          </button>
                        ) : null}
                        {c.ativo ? (
                          <button
                            onClick={() => desativar(c)}
                            className="h-9 rounded-[10px] border border-[#4a2020] px-3 text-[12px] text-[#ff9f8a]"
                          >
                            desligar
                          </button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>
    </Shell>
  );
}
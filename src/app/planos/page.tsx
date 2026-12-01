/* PÁGINA DE PLANOS — a porta de compra do MIRAI OS.
 *
 * Dono, 24/11/2026: *"todos os planos o cara só consiga usar qualquer coisa
 * depois que ele pagar"* + *"gere links de plano por plano pra colocar nos planos
 * da LP"*. Os cartões da LP e estes usam O MESMO link do Asaas (assinatura
 * recorrente mensal) — um caminho de cobrança só.
 *
 * É PÚBLICA de propósito: quem chega do anúncio precisa ver preço e comprar sem
 * ter conta. Depois de pagar, a pessoa entra com o MESMO e-mail do pagamento e o
 * acesso libera sozinho (o webhook liga o plano; a conferência é por e-mail).
 *
 * 01/12/2026 — CAMPO DE CUPOM: o dono foi pagar e não tinha onde digitar o
 * código. O corpo da página virou o componente cliente `PlanosCompra`, que
 * consulta o cupom e manda a pessoa ao LINK JÁ DESCONTADO (ou a /resgatar, se o
 * código for de resgate). O texto de venda fica aqui, no servidor.
 */
import Link from "next/link";

import PlanosCompra from "./PlanosCompra";

export const metadata = {
  title: "Planos — MIRAI OS",
  description: "Escolha o plano do MIRAI OS. Acesso a todas as ferramentas do sistema operacional de IA.",
};

export default function PlanosPage() {
  return (
    <main className="min-h-dvh bg-dash-bg px-5 py-14 text-dash-fg">
      <div className="mx-auto w-full max-w-6xl">
        <header className="mb-10 text-center">
          <Link href="/" className="text-[13px] text-dash-muted hover:text-dash-fg">
            MIRAI OS
          </Link>
          <h1 className="mt-4 text-[30px] font-semibold leading-tight lg:text-[38px]">
            Escolha o seu plano
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-[14.5px] leading-relaxed text-dash-muted">
            Todos os planos abrem as mesmas ferramentas do OS — o que muda é o
            fôlego de uso: volume, projetos e agentes rodando junto. Sem taxa de
            adesão e sem fidelidade: cancela quando quiser.
          </p>
        </header>

        <PlanosCompra />

        <footer className="mt-12 text-center text-[12.5px] leading-relaxed text-dash-dim">
          Já assinou?{" "}
          <Link href="/login" className="text-dash-brand hover:underline">
            Entre com o mesmo e-mail do pagamento
          </Link>{" "}
          para liberar o acesso.
        </footer>
      </div>
    </main>
  );
}

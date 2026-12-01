/* NÃO QUERO MAIS RECEBER — a página do link que vai no rodapé dos e-mails.
 *
 * PÚBLICA de propósito: quem clica vem de dentro de um e-mail e normalmente não
 * está com sessão aberta. A credencial é o token do próprio link, conferido
 * AQUI (servidor) antes de desenhar qualquer coisa. Token errado não descadastra
 * ninguém e a tela diz que o link não vale — em vez de fingir que deu certo.
 *
 * Sem esta página, o rodapé de todo e-mail seria uma promessa vazia, e promessa
 * vazia em e-mail de disparo é o caminho mais curto para virar spam.
 */
import Link from "next/link";

import { confereToken } from "@/lib/nutricao";
import ConfirmarDescadastro from "./ConfirmarDescadastro";

export const metadata = {
  title: "Não quero mais receber — MIRAI OS",
  robots: { index: false, follow: false },
};

export default async function DescadastrarPage({
  searchParams,
}: {
  searchParams: Promise<{ e?: string; t?: string }>;
}) {
  const p = await searchParams;
  const email = String(p?.e || "").trim().toLowerCase();
  const token = String(p?.t || "").trim();
  const valido = Boolean(email && token && confereToken(email, token));

  return (
    <main className="min-h-dvh bg-dash-bg px-5 py-20 text-dash-fg">
      <div className="mx-auto w-full max-w-[560px]">
        <Link href="/" className="text-[12px] uppercase tracking-[.16em] text-dash-brand">
          MIRAI OS
        </Link>

        {valido ? (
          <>
            <h1 className="mt-6 text-[26px] font-semibold leading-tight">
              Parar de receber os e-mails?
            </h1>
            <p className="mt-4 text-[15px] leading-relaxed text-dash-muted">
              Vamos tirar <span className="text-dash-fg">{email}</span> da sequência de
              acompanhamento. É definitivo até você pedir para voltar.
            </p>
            <ConfirmarDescadastro email={email} token={token} />
          </>
        ) : (
          <>
            <h1 className="mt-6 text-[26px] font-semibold leading-tight">
              Este link não vale mais
            </h1>
            <p className="mt-4 text-[15px] leading-relaxed text-dash-muted">
              O endereço veio incompleto ou já foi usado. Se você quer parar de receber,
              responda qualquer e-mail da sequência pedindo isso — é lido por gente.
            </p>
            <Link
              href="/"
              className="mt-7 inline-flex h-11 items-center rounded-full border border-dash-hair/15 px-6 text-[14px] text-dash-fg hover:border-dash-brand/50"
            >
              Voltar para o MIRAI OS
            </Link>
          </>
        )}
      </div>
    </main>
  );
}

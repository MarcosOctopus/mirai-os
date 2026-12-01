"use client";

/**
 * LEVA QUEM NÃO TEM PLANO PARA ONDE ELE DEVE IR.
 *
 * Dono, 24/11/2026: *"todos os planos o cara só consiga usar qualquer coisa
 * depois que ele pagar"*. A trava de verdade é do SERVIDOR (a porteira em
 * `@/lib/acesso-plano`, usada pelo chat e pelas rotas de uso). Isto aqui é a
 * cortesia: em vez de a pessoa bater num 402 no meio de uma conversa, ela é
 * levada a um lugar claro e entende o que aconteceu.
 *
 * ── CONSERTO DE 01/12/2026: ESTA GUARDA ESTAVA EXPULSANDO TODO MUNDO ─────────
 *
 * O dono: *"quando ele entra vai automático para página de planos"* + *"mesmo se
 * ele pular, ele vai pra Arca direito"*. As duas coisas brigavam, e o motivo era
 * aqui: o Shell monta esta guarda em TODA tela, então quem não tem plano era
 * expulso até da ARCA e das BOAS-VINDAS — as duas únicas telas que o dono quer
 * que a pessoa veja. O fluxo que ele pediu era impossível de acontecer.
 *
 * Duas correções:
 *   1. TELAS ISENTAS: as boas-vindas e a Arca NÃO são portas de compra — são o
 *      caminho de entrada e de ativação. Ficam fora da guarda.
 *      (A isenção do RESGATE saiu em 01/12/2026, quando as páginas de cupom
 *      foram removidas do front a pedido do dono. Se o resgate voltar, ele
 *      precisa entrar nesta lista de novo — senão o cupom é inútil: a pessoa
 *      digita o código e é expulsa para a página de preços.)
 *   2. DESTINO: sem plano, a pessoa vai para as BOAS-VINDAS (o primeiro passo que
 *      o dono quer), não para a tabela de preços.
 *
 * Roda uma vez por abertura de tela, sem laço: as telas isentas não passam por
 * aqui de volta. Falha de rede NÃO arrasta ninguém (o servidor decide).
 */
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

/** Telas que nunca expulsam quem não tem plano (ver comentário acima). */
export const ISENTAS_DE_PLANO = ["/boas-vindas", "/dashboard/arca"];

/** Para onde mandar quem não tem plano. */
export const DESTINO_SEM_PLANO = "/boas-vindas";

export default function GuardaDePlano({ ativo = true }: { ativo?: boolean }) {
  const router = useRouter();
  const caminho = usePathname();

  useEffect(() => {
    if (!ativo) return;
    if (ISENTAS_DE_PLANO.some((p) => caminho === p || caminho.startsWith(p + "/"))) return;
    let vivo = true;
    void (async () => {
      try {
        const r = await fetch("/api/acesso", { cache: "no-store" });
        if (!r.ok) return; // sem sessão: quem cuida é o middleware
        const d = (await r.json()) as { pode?: boolean };
        if (vivo && d?.pode === false) router.replace(DESTINO_SEM_PLANO);
      } catch {
        /* plano de controle/rede fora: o servidor decide; não mexo na tela */
      }
    })();
    return () => {
      vivo = false;
    };
  }, [ativo, caminho, router]);

  return null;
}

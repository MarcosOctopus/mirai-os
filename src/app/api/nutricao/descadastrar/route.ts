/**
 * POST /api/nutricao/descadastrar — "não quero mais receber".
 *
 * É a ÚNICA rota da régua que o mundo pode chamar sem sessão: quem clica vem de
 * dentro de um e-mail e não tem conta aberta. A credencial é o TOKEN do próprio
 * link (`e` + `t`), conferido em tempo constante contra o HMAC do e-mail.
 * Sem token válido: 400. Sem saber o e-mail, ninguém consegue descadastrar
 * outra pessoa.
 *
 * Descadastrar NÃO apaga nada: marca `status='descadastrou'` e para a régua.
 * Quem quiser voltar, o dono reativa — decisão humana, não automática.
 */
import { NextRequest, NextResponse } from "next/server";

import { confereToken, parar } from "@/lib/nutricao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const corpo = (await req.json().catch(() => ({}))) as { e?: string; t?: string };
  const email = String(corpo.e || "").trim().toLowerCase();
  const token = String(corpo.t || "").trim();

  if (!email || !token) {
    return NextResponse.json({ ok: false, erro: "link incompleto" }, { status: 400 });
  }
  if (!confereToken(email, token)) {
    return NextResponse.json({ ok: false, erro: "link inválido" }, { status: 400 });
  }

  const parou = parar(email, "descadastrou");
  console.log(
    JSON.stringify({ evento: "nutricao.descadastro", hora: new Date().toISOString(), email, parou }),
  );
  return NextResponse.json({
    ok: true,
    email,
    parou,
    recado: parou
      ? "Pronto. Você não recebe mais e-mails desta sequência."
      : "Este e-mail já não estava recebendo a sequência.",
  });
}

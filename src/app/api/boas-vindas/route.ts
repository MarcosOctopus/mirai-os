import { NextRequest, NextResponse } from "next/server";

import { exigirConta } from "@/lib/orgs";
import { marcar, meu, PASSOS, reiniciar, type Passo } from "@/lib/onboarding";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * ONBOARDING DA ARCA — GET devolve o estado da própria pessoa e a SAÚDE REAL do
 * MCP; POST marca passo / ativa / reinicia.
 *
 * O endereço do MCP não é inventado aqui: vem do mesmo `ARCA_PUBLIC_URL` que a
 * Arca usa para se anunciar no OAuth (default https://arca.miraitohope.com).
 *
 * `teste=1` faz o servidor bater no MCP de verdade (health + descoberta OAuth).
 * A tela só diz "conectado/fora do ar" com base nessa resposta — nunca por
 * fé. Só o dono escreve no acervo; esta rota é por pessoa e não toca em ninguém.
 */

const ARCA = (process.env.MIRAI_ARCA_URL || process.env.ARCA_PUBLIC_URL || "https://arca.miraitohope.com")
  .replace(/\/+$/, "");

type Saude = {
  url: string;
  endpoint: string;
  no_ar: boolean;
  oauth: boolean;
  detalhe: string;
};

async function testarArca(): Promise<Saude> {
  const base = { url: ARCA, endpoint: `${ARCA}/mcp`, no_ar: false, oauth: false };
  try {
    const saude = await fetch(`${ARCA}/health`, {
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
      headers: { accept: "application/json" },
    });
    base.no_ar = saude.ok;
  } catch {
    return { ...base, detalhe: "o servidor da Arca não respondeu em 5s" };
  }
  try {
    const meta = await fetch(`${ARCA}/.well-known/oauth-protected-resource`, {
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (meta.ok) {
      const d = await meta.json();
      base.oauth = Boolean(d?.authorization_servers?.length);
    }
  } catch {
    // sem metadata o MCP ainda pode funcionar por token; o detalhe avisa
  }
  return {
    ...base,
    detalhe: base.no_ar
      ? base.oauth
        ? "no ar, com descoberta de login automática"
        : "no ar, mas sem a descoberta automática de login (vai precisar de token)"
      : "no ar não",
  };
}

export async function GET(req: NextRequest) {
  const conta = await exigirConta(req);
  if (!conta.ok) return conta.resposta;

  const email = String(conta.conta.email || "").trim();
  if (!email) return NextResponse.json({ erro: "sessão sem e-mail" }, { status: 400 });

  const teste = req.nextUrl.searchParams.get("teste") === "1";
  const saude = teste ? await testarArca() : null;

  return NextResponse.json(
    {
      registro: meu(email),
      passos: PASSOS,
      arca: { url: ARCA, endpoint: `${ARCA}/mcp` },
      saude,
    },
    { headers: { "cache-control": "no-store" } },
  );
}

export async function POST(req: NextRequest) {
  const conta = await exigirConta(req);
  if (!conta.ok) return conta.resposta;

  const email = String(conta.conta.email || "").trim();
  if (!email) return NextResponse.json({ erro: "sessão sem e-mail" }, { status: 400 });

  let corpo: { passo?: string; reiniciar?: boolean; teste?: boolean };
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ erro: "corpo inválido" }, { status: 400 });
  }

  try {
    if (corpo.reiniciar) {
      return NextResponse.json({ ok: true, registro: reiniciar(email) });
    }
    const passo = String(corpo.passo || "") as Passo;
    if (!PASSOS.includes(passo)) {
      return NextResponse.json({ erro: `passo inválido: ${passo}` }, { status: 400 });
    }
    return NextResponse.json({ ok: true, registro: marcar(email, passo) });
  } catch (e) {
    return NextResponse.json({ erro: `não consegui gravar: ${(e as Error).message}` }, { status: 500 });
  }
}
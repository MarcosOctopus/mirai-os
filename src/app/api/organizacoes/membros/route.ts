/**
 * GET /api/organizacoes/membros — quem está em cada organização, com o CARGO.
 *
 * Dono, 02/12/2026: *"queria colocar na parte de membros a categoria/cargo dele.
 * Para saber na hora de compartilhar se compartilho aquela categoria inteira ou
 * se só pra ele."*
 *
 * Por que rota separada da `/api/organizacoes`: aquela responde "quais são as
 * minhas organizações" (lista curta, usada no seletor de escopo). Esta responde
 * "quem são as pessoas e o que cada uma faz", que é dado de time — e por isso só
 * abre para quem ADMINISTRA a organização (admin/dono daquela org, ou o dono da
 * plataforma). Um membro comum não recebe a lista de colegas.
 *
 * O que NÃO sai daqui: senha, token, id interno de usuário. Sai e-mail (porque é
 * o identificador do vínculo e é o que a concessão da Arca usa), nome e foto.
 *
 * `?org=<id>` filtra uma organização só — é assim que o painel de compartilhar
 * pergunta pelo espaço da pasta que está sendo compartilhada.
 */
import { NextRequest, NextResponse } from "next/server";

import { getUserByEmail } from "@/lib/auth";
import { cargosDaOrg, exigirConta, listarOrganizacoes } from "@/lib/orgs";
import { limiteDeMembrosDaOrg } from "@/lib/limite-membros";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const s = await exigirConta(req);
  if (!s.ok) return s.resposta;

  const email = s.conta.email.toLowerCase();
  const filtro = (new URL(req.url).searchParams.get("org") || "").trim();

  const minhas = listarOrganizacoes().filter((o) => {
    if (filtro && o.id !== filtro) return false;
    if (s.conta.ehDono) return true;
    const meu = o.membros.find((m) => m.email.toLowerCase() === email);
    return Boolean(meu && (meu.papel === "admin" || meu.papel === "dono"));
  });

  /** Nome e foto vêm da tabela de contas; sem conta, só o e-mail aparece. */
  const comRosto = (m: { email: string; papel?: string; cargo?: string | null }) => {
    const u = getUserByEmail(m.email) as { name?: string; avatar_url?: string } | null;
    return {
      email: m.email,
      nome: u?.name || null,
      foto: u?.avatar_url || null,
      papel: m.papel || "membro",
      cargo: (m.cargo || "").trim() || null,
    };
  };

  const assentos = await Promise.all(
    minhas.map((o) => limiteDeMembrosDaOrg(o, s.conta.ehDono)),
  );

  return NextResponse.json({
    orgs: minhas.map((o, i) => {
      const membros = o.membros.map(comRosto);
      return {
        // Quantos cabem e quantos já estão: a tela avisa ANTES de a pessoa tentar
        // adicionar e bater no 402. `total: null` = sem teto conhecido.
        assentos: {
          usados: membros.length,
          total: assentos[i].total,
          plano: assentos[i].plano,
        },
        id: o.id,
        nome: o.nome,
        slug: o.slug,
        papel: membros.find((m) => m.email.toLowerCase() === email)?.papel || (s.conta.ehDono ? "dono" : "membro"),
        membros,
        // Cargos com gente, para o painel oferecer "compartilhar com o time todo".
        cargos: cargosDaOrg(o.id).map((c) => ({
          cargo: c.cargo,
          pessoas: c.pessoas,
          membros: membros
            .filter((m) => (m.cargo || "").toLowerCase() === c.cargo.toLowerCase())
            .map((m) => ({ email: m.email, nome: m.nome, foto: m.foto })),
        })),
        // Quem ainda não tem cargo: aparece separado para o dono poder completar.
        sem_cargo: membros
          .filter((m) => !m.cargo)
          .map((m) => ({ email: m.email, nome: m.nome, foto: m.foto })),
      };
    }),
  });
}

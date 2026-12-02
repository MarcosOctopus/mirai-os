// ── COMO CONECTAR — casca de servidor ────────────────────────────────────────
// Rota POR PESSOA (o conteúdo ensina a usar a credencial DELA), então nada de
// cache: HTML antigo apontando para chunk de outro build quebra a hidratação.
export const dynamic = "force-dynamic";
export const revalidate = 0;

import GuiaConectar from "./GuiaConectar";

export default function Page() {
  return <GuiaConectar />;
}
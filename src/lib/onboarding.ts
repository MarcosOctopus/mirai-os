import fs from "node:fs";
import path from "node:path";

/**
 * ONBOARDING / ATIVAÇÃO DA CONTA — estado por pessoa.
 *
 * Por que ARQUIVO e não tabela (30/11/2026): o mesmo padrão de `visibilidade.ts`
 * e `lib/visibilidade`. O app já tem um cofre SQLite para sessão; criar migração
 * de schema em cima do login para guardar "já viu o onboarding" é risco grande
 * para dado pequeno. O arquivo vive FORA da árvore buildada, então sobrevive ao
 * deploy (que troca o diretório).
 *
 * Chave = e-mail em minúsculas (é a identidade que a sessão carrega e a mesma
 * que a Arca usa para saber de quem é o acervo).
 */

export const ARQUIVO =
  process.env.ONBOARDING_PATH || "/opt/data/mirai-app-data/onboarding.json";

/** Os passos do onboarding, na ordem. `ativar` é o último e fecha a conta. */
export const PASSOS = ["boas-vindas", "escolher", "conectar", "poderes", "ativar"] as const;
export type Passo = (typeof PASSOS)[number];

export type Registro = {
  email: string;
  inicio_em: string;
  passos: Passo[];
  ativado_em?: string;
};

type Banco = Record<string, Registro>;

function agora() {
  return new Date().toISOString();
}

function ler(): Banco {
  try {
    const cru = fs.readFileSync(ARQUIVO, "utf8");
    const dado = JSON.parse(cru) as Banco;
    return dado && typeof dado === "object" ? dado : {};
  } catch {
    return {};
  }
}

function escrever(db: Banco) {
  const dir = path.dirname(ARQUIVO);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${ARQUIVO}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), "utf8");
  fs.renameSync(tmp, ARQUIVO); // troca atômica: nunca deixa arquivo pela metade
}

const chave = (email: string) => (email || "").trim().toLowerCase();

/** O que esta pessoa já viu. Cria o registro no primeiro acesso. */
export function meu(email: string): Registro {
  const k = chave(email);
  const db = ler();
  const achado = db[k];
  if (achado) return achado;
  const novo: Registro = { email: k, inicio_em: agora(), passos: [] };
  db[k] = novo;
  try {
    escrever(db);
  } catch {
    // se o disco recusar, a tela continua funcionando — só não lembra
  }
  return novo;
}

export function marcar(email: string, passo: Passo): Registro {
  const k = chave(email);
  const db = ler();
  const atual = db[k] || { email: k, inicio_em: agora(), passos: [] as Passo[] };
  if (!atual.passos.includes(passo)) atual.passos.push(passo);
  if (passo === "ativar" && !atual.ativado_em) atual.ativado_em = agora();
  db[k] = atual;
  escrever(db);
  return atual;
}

export function reiniciar(email: string): Registro {
  const k = chave(email);
  const db = ler();
  const atual: Registro = { email: k, inicio_em: agora(), passos: [] };
  db[k] = atual;
  escrever(db);
  return atual;
}
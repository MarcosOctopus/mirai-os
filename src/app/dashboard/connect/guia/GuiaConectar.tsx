"use client";

/* ── COMO CONECTAR A ARCA (02/12/2026) ───────────────────────────────────────
 *
 * Dono: "queria o manual de quando o Claude ou o GPT integra, de o que fazer".
 * Esta é a VERSÃO DE TELA do documento que já existe em PDF
 * (/opt/data/arca/docs/Guia-Arca-Conexao-Claude-ChatGPT-2026-12.pdf) — mesmo
 * texto, mesma ordem, sem nenhum dado interno: nada de IP, caminho de servidor,
 * comando de restore ou ID de pasta do Drive.
 *
 * POR QUE UMA PÁGINA E NÃO UM PDF SOLTO: quem está travado na conexão já está
 * dentro do produto, na tela de integrações. PDF exige baixar, achar, abrir. O
 * link "Como conectar" leva para cá, e aqui a pessoa lê sem sair do app.
 *
 * REGRAS DA CASA (padroes-de-ui-do-ecossistema): a casca vem do Shell (título do
 * topo), então esta página NÃO tem fundo próprio, max-w próprio nem padding
 * próprio; só conteúdo. Tokens que existem de verdade: dash-card, dash-hair,
 * dash-line, dash-dim, dash-fg, dash-brand, dash-brandHi, dash-raise, dash-ok,
 * dash-warn, dash-bad. Nada de dash-panel/dash-accent (não existem).
 * Sem travessão. Inicial maiúscula. Um tom só de caixa.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Shell from "@/components/dash/Shell";

interface User {
  id: string | number;
  name: string;
  email: string;
  ehDono?: boolean;
}

const URL_MCP = "https://arca.miraitohope.com/mcp";

/** Bloco de configuração: fundo mais escuro que o cartão, sem syntax highlight. */
function Codigo({ linhas }: { linhas: string }) {
  return (
    <pre className="mt-3 overflow-x-auto rounded-[14px] border border-dash-hair/10 bg-dash-bg p-4 text-[12px] leading-[1.7] text-dash-fg/85">
      <code>{linhas}</code>
    </pre>
  );
}

function Secao({
  numero,
  titulo,
  children,
}: {
  numero: string;
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-9">
      <div className="flex items-baseline gap-3">
        <span className="text-[11px] font-medium tracking-[0.14em] text-dash-brandHi">{numero}</span>
        <h2 className="text-[19px] font-semibold text-dash-fg">{titulo}</h2>
      </div>
      <div className="mt-3 text-[14px] leading-[1.75] text-dash-muted">{children}</div>
    </section>
  );
}

function Cartao({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-4 rounded-[20px] border border-dash-hair/10 bg-dash-card p-6">{children}</div>
  );
}

export default function GuiaConectar() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch("/api/auth/me", { cache: "no-store" });
        if (!r.ok) {
          router.replace("/login");
          return;
        }
        const d = (await r.json()) as { user: User };
        setUser(d.user);
      } catch {
        router.replace("/login");
      }
    })();
  }, [router]);

  return (
    <Shell titulo="Como conectar" usuario={user}>
      {/* Abertura: o que muda depois de ligar. Dois tons de leitura, como manda
          a casa: o primeiro parágrafo abre, os seguintes apoiam. */}
      <div className="mx-auto max-w-3xl">
        <p className="text-[16px] leading-[1.7] text-dash-fg">
          A Arca é a memória do seu trabalho. Conectada ao assistente que você já usa, ela responde com o
          que já foi dito, gravado e decidido. Sem conectar, cada conversa começa do zero.
        </p>
        <p className="mt-3 text-[14px] leading-[1.75] text-dash-muted">
          Escolha o cliente que você usa e siga a coluna dele. Leva menos de dois minutos e não pede
          instalação em nenhum dos casos.
        </p>

        <Cartao>
          <div className="text-[13px] font-semibold text-dash-fg">Isso também economiza token</div>
          <ul className="mt-2 space-y-1 text-[13.5px] leading-[1.7] text-dash-muted">
            <li>· A busca traz o trecho que importa, não o acervo inteiro nem o documento inteiro.</li>
            <li>· Você não precisa recolar histórico, ata ou arquivo para o assistente lembrar.</li>
            <li>· O que já foi decidido não volta a ser explicado, e o que já foi aprendido não é perguntado de novo.</li>
          </ul>
          <p className="mt-2 text-[13px] text-dash-muted">
            Menos contexto repetido em cada resposta é menos token gasto em cada conversa.
          </p>
        </Cartao>

        <Secao numero="01" titulo="Antes de começar">
          <ul className="space-y-2">
            <li>
              <span className="text-dash-fg">Uma conta Mirai ativa.</span> É por ela que a Arca sabe de quem
              é o acervo.
            </li>
            <li>
              <span className="text-dash-fg">A credencial da Arca.</span> Fica na tela de integrações, no
              cartão da Arca, com botão de copiar. A mesma credencial serve para um ou para vários
              assistentes.
            </li>
            <li>
              <span className="text-dash-fg">Um cliente que fale MCP.</span> Claude, ChatGPT, Cursor, VS Code
              e Claude Code falam. Se o seu não falar, ele não conecta, e não há contorno.
            </li>
          </ul>
        </Secao>

        <Secao numero="02" titulo="Claude, no site e no aplicativo">
          <p>
            Em Configurações, abra Conectores, escolha adicionar conector personalizado e informe o
            endereço abaixo. O Claude abre a página da Mirai para você autorizar, e volta sozinho.
          </p>
          <Codigo linhas={URL_MCP} />
          <p className="mt-3">
            É o mesmo caminho no navegador e no aplicativo de computador. No aplicativo, o recurso pode
            depender do plano do Claude; se o menu não aparecer, atualize o aplicativo antes de concluir que
            não existe.
          </p>
        </Secao>

        <Secao numero="03" titulo="Claude Code">
          <p>Um comando, e a credencial no cabeçalho:</p>
          <Codigo
            linhas={`claude mcp add --transport http arca ${URL_MCP} \\
  --header "Authorization: Bearer SUA_CREDENCIAL"`}
          />
          <p className="mt-3">
            Se preferir o login pelo navegador em vez da credencial colada, adicione sem o cabeçalho e peça
            a autorização dentro do Claude Code. Os dois caminhos chegam no mesmo lugar.
          </p>
        </Secao>

        <Secao numero="04" titulo="Cursor e VS Code">
          <p>
            Nos dois, a configuração é um arquivo de texto. No Cursor fica em{" "}
            <span className="text-dash-fg">~/.cursor/mcp.json</span>; no VS Code, em{" "}
            <span className="text-dash-fg">.vscode/mcp.json</span> da pasta do projeto.
          </p>
          <Codigo
            linhas={`{
  "mcpServers": {
    "arca": {
      "url": "${URL_MCP}",
      "headers": { "Authorization": "Bearer SUA_CREDENCIAL" }
    }
  }
}`}
          />
          <p className="mt-3">
            No VS Code a chave raiz é <span className="text-dash-fg">servers</span> em vez de{" "}
            <span className="text-dash-fg">mcpServers</span>. Depois de salvar, recarregue a janela.
          </p>
        </Secao>

        <Secao numero="05" titulo="ChatGPT">
          <p>
            Só funciona pelo login no navegador. Credencial colada em campo de texto não serve: o ChatGPT
            não aceita cabeçalho personalizado. Em Configurações, abra Conectores, adicione o endereço e
            autorize na página da Mirai quando ela abrir.
          </p>
          <Codigo linhas={URL_MCP} />
        </Secao>

        <Secao numero="06" titulo="Outro cliente MCP">
          <p>
            Serve qualquer um que aceite servidor remoto por HTTP: endereço{" "}
            <span className="text-dash-fg">{URL_MCP}</span> e a credencial em{" "}
            <span className="text-dash-fg">Authorization: Bearer</span>. Se o cliente não aceitar cabeçalho
            e também não fizer login, ele não conecta.
          </p>
        </Secao>

        <Secao numero="07" titulo="Depois de conectar, o que muda">
          <ul className="space-y-2">
            <li>· O assistente procura no acervo antes de responder, em vez de responder de cabeça.</li>
            <li>· O que é durável vira nota: decisão, fato, preferência, resultado.</li>
            <li>· Antes de gravar, ele procura o que já existe e atualiza aquilo, em vez de criar uma segunda nota do mesmo assunto.</li>
            <li>· Nada é apagado de vez: o que sai vai para a lixeira do acervo.</li>
          </ul>
        </Secao>

        <Secao numero="08" titulo="Os dois espaços">
          <p>
            O acervo pessoal é o padrão. O da organização existe quando o assunto é da empresa, e é o mesmo
            para todos os membros dela. A credencial já diz de qual espaço ela é: você não escolhe o espaço
            na conversa, e é assim de propósito. Assunto de empresa no espaço pessoal fica invisível para
            quem trabalha com ela.
          </p>
        </Secao>

        <Secao numero="09" titulo="O que a Arca não faz">
          <ul className="space-y-2">
            <li>
              <span className="text-dash-fg">Não vê a sua senha.</span> O login acontece na conta Mirai, e a
              Arca recebe só a autorização.
            </li>
            <li>
              <span className="text-dash-fg">Não copia arquivo de fonte externa.</span> De Drive e GitHub ela
              guarda o aprendizado e o caminho, não a cópia.
            </li>
            <li>
              <span className="text-dash-fg">Não sobe arquivo do seu computador pelo conector.</span> Para
              isso existe a tela de envio do acervo, onde o arquivo entra de verdade.
            </li>
            <li>
              <span className="text-dash-fg">Não apaga de vez.</span> Exclusão é lixeira, e a nota volta.
            </li>
          </ul>
        </Secao>

        <Secao numero="10" titulo="Quando algo der errado">
          <div className="mt-3 overflow-hidden rounded-[16px] border border-dash-hair/10">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="bg-dash-raise/60">
                  <th className="px-4 py-2.5 text-left text-[11px] font-medium uppercase tracking-[0.08em] text-dash-dim">
                    Sintoma
                  </th>
                  <th className="px-4 py-2.5 text-left text-[11px] font-medium uppercase tracking-[0.08em] text-dash-dim">
                    O que fazer
                  </th>
                </tr>
              </thead>
              <tbody>
                {[
                  [
                    "Pede login em looping e não entra",
                    "Remova o conector e adicione de novo. Ele guarda o estado da tentativa anterior, e remover limpa isso.",
                  ],
                  [
                    "Diz que a credencial é inválida",
                    "Copie de novo do cartão da Arca, sem espaço no fim. Se você revogou antes, a credencial antiga morreu de propósito.",
                  ],
                  [
                    "Conecta mas não acha nada",
                    "Pode ser que o acervo daquele espaço ainda esteja vazio, ou que você esteja no espaço errado. Confira o espaço antes de concluir que quebrou.",
                  ],
                  [
                    "Cliente não aceita a configuração",
                    "Confira se ele suporta servidor remoto por HTTP. Cliente que só aceita programa local não conecta na Arca.",
                  ],
                  [
                    "Conectou e parou depois de um tempo",
                    "Provavelmente você revogou a credencial, ou alguém revogou por você. Emita outra no cartão e recoleque.",
                  ],
                ].map(([sintoma, acao]) => (
                  <tr key={sintoma} className="border-t border-dash-hair/10">
                    <td className="px-4 py-3 align-top text-dash-fg">{sintoma}</td>
                    <td className="px-4 py-3 align-top text-dash-muted">{acao}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Secao>

        <Secao numero="11" titulo="Para quem vai construir em cima da Arca">
          <p>
            Se o seu caso é escrever um bot ou um serviço que leia e grave no acervo, o caminho é a API, não
            o conector. O guia do desenvolvedor traz autenticação, rotas, códigos de erro e as regras que
            evitam acervo duplicado.
          </p>
        </Secao>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-dash-hair/10 pt-6">
          <Link
            href="/dashboard/connect"
            className="rounded-full border border-dash-hair/20 px-5 py-2.5 text-[13px] font-medium text-dash-fg transition hover:border-dash-brandHi/40"
          >
            Voltar para integrações
          </Link>
          <span className="text-[11.5px] tracking-[0.04em] text-dash-dim">
            Edição 1 · Dezembro de 2026 · Arca 2.1.0
          </span>
        </div>
      </div>
    </Shell>
  );
}
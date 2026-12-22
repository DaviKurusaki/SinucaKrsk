# SinucaKrsk — A última mesa

Sinuca em primeira pessoa no navegador. Você anda pelo salão, vê o corpo do adversário mirar, joga com amigos por link, contra o bot, a dois no mesmo PC ou sozinho no treino.

**Modalidades:** Bola 8, Bola 9, Bola 10, Par ou Ímpar de boteco, Snooker de seis vermelhas, Duplas 2×2, Contra o relógio, Arcade com poderes, Treino livre e Laboratório.
**Salões:** Última Ficha, Cobertura 019, Clube Meia-Noite, Parts Seals e Zumm. Os dois últimos foram refeitos a partir de fotos dos lugares reais.

## Jogar no seu PC

1. Instale o [Node.js 22](https://nodejs.org) ou mais novo.
2. Abra um terminal na pasta do projeto e rode:

```bash
npm ci
npm run dev
```

3. Abra `http://localhost:5173`. O servidor de salas sobe junto, na porta 8787. Para testar o online sozinho, abra o convite em outra janela.

## Controles

| Tecla | Ação |
|---|---|
| WASD e mouse | Andar e olhar |
| C, E | Agachar, interagir (sentar, espelho, música, relógio, geladeira, apoiar a garrafa, brindar, petisco, churrasqueira) |
| G, J | Passar giz, trocar a cor do giz (azul, branco, verde, vinho) |
| U | Passar talco nas mãos |
| H | Beber a cerveja que está na mão |
| Botão direito ou Espaço | Entrar e sair da mira |
| Mouse, Shift | Mirar, mira fina |
| W e S na mira | Baixar e levantar a cabeça |
| Segurar F e mover | Escolher onde a sola bate na branca |
| Roda | Elevar o taco |
| Botão esquerdo: puxar e avançar | Bater. A velocidade do avanço vira força |
| V, N, P | Trocar caçapa anunciada, anunciar defesa, push-out |
| Q e Enter | Escolher e confirmar poder no Arcade |
| R, T, Tab, Esc | Gestos e dancinhas, chat, jogadores, pausa |
| X, Z, B, L | No treino: prévia, voltar jogada, mover bolas, painel |
| F3 | Desempenho e rede |

**Giz:** com giz na sola o taco não espana, nem com o efeito no limite. Cada tacada gasta a camada, e efeito gasta mais: dura cerca de 7 tacadas no centro ou 4 com muito efeito. Sem giz, só o miolo da branca é seguro.

**Cerveja:** pegue na geladeira do salão com E e beba com H. Com a garrafa na mão não dá para mirar: chegue na mesa e aperte E para apoiá-la na tabela.

**Tontura:** da segunda garrafa em diante a mira começa a balançar sozinha. Shift e talco seguram a mão; petisco, espetinho e tempo passam o efeito. Dá para desligar em Ajustes.

**Brinde:** com a garrafa na mão, chegue perto de alguém que também esteja com a dele e aperte E. O bot também bebe, brinda e apoia a garrafa antes de jogar.

**Talco:** cada tacada gasta um pouco. Quando acaba, a mão sua e a tacada sai levemente diferente do gesto. No treino e no laboratório não gasta.

**Churrasqueira (Parts Seals):** E acende, põe os espetinhos, vira depois de uns 18 s e pega a partir de 40 s. Se esquecer, queima.

**Bolas lisas:** Parts Seals e Zumm usam as quinze de cor cheia. Em Ajustes dá para escolher o tipo em qualquer salão.

Tudo pode ser remapeado em Ajustes. Lá também há o modo "segurar para carregar e soltar".

## Publicar

São duas partes: o **site** (arquivos estáticos) e o **servidor de salas** (Node, só para o online). Sem o servidor, bot, treino e dois no mesmo PC funcionam.

### 1. Servidor no Render

1. Envie o projeto para o GitHub.
2. Em [render.com](https://render.com), escolha **New → Blueprint** e selecione o repositório. O `render.yaml` já traz os comandos.
3. Em `ALLOWED_ORIGINS`, coloque por enquanto `http://localhost:5173`. Você troca no passo 3.
4. Quando terminar, abra `https://SEU-SERVICO.onrender.com/health`. Deve aparecer `"ok":true`.
5. O endereço das salas é o mesmo, com `wss` e `/ws`: `wss://SEU-SERVICO.onrender.com/ws`.

### 2. Site no Netlify

**Pelo GitHub (recomendado):** **Add new project → Import**, escolha o repositório. O `netlify.toml` já configura tudo. Em **Environment variables**, crie `VITE_WS_URL` com o endereço `wss://…/ws` e publique.

**Pelo ZIP:** rode `npm run build:web` e `npm run zip:web`. Antes de enviar, abra `config.json` dentro do ZIP e preencha:

```json
{ "wsUrl": "wss://SEU-SERVICO.onrender.com/ws" }
```

Extraia o ZIP e arraste a pasta para a área de envio manual do Netlify. O `index.html` fica na raiz.

**Vercel:** importe o repositório. O `vercel.json` faz o mesmo papel.

Ordem de precedência do endereço: ajuste feito na tela de erro do próprio jogador, `config.json`, `VITE_WS_URL`. O parâmetro `?ws=` só vale em localhost. Endereços sem `wss://` são recusados fora do localhost.

### 3. Autorizar o site no servidor

No Render, em **Environment**, troque `ALLOWED_ORIGINS` pelo endereço exato do site, sem barra no fim: `https://meu-jogo.netlify.app`. Para mais de um, separe por vírgula. Salve e espere reiniciar.

### 4. Testar com um amigo

1. Abra o site, **Criar sala e chamar um amigo**, copie o convite.
2. Mande para alguém em **outra rede** (4G serve).
3. Os dois clicam em **Estou pronto**.

### Atualizar e reverter

**Selo "Powered by Netlify":** a Netlify coloca esse selo por fora, ele não está no código. Para tirar: **Project configuration → General → Powered by Netlify badge**, desligue e salve.

Um `git push` republica site e servidor. Quando o protocolo muda (agora é o 3), os dois precisam ser publicados juntos. Para voltar, use **Deploys → Publish deploy** no Netlify e **Rollback** no Render. Publicar o servidor encerra as salas abertas, porque elas ficam em memória.

## Limites dos planos gratuitos

Conferido em 22/12/2026. Confirme nas páginas oficiais antes de decidir.

- **Render Free:** o serviço dorme após 15 minutos sem requisições nem mensagens WebSocket e leva cerca de um minuto para acordar. São 750 horas por mês por workspace. Ele pode ser reiniciado a qualquer momento. [Documentação](https://render.com/docs/free)
- **Netlify Free:** 300 créditos por mês, limite rígido. Cada publicação em produção gasta 15 e cada GB transferido gasta 20. Contas antigas podem ter outro plano. [Documentação](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work/)

## Problemas comuns

| O que aparece | O que fazer |
|---|---|
| Tela preta ou "não abriu a parte 3D" | Ative a aceleração de hardware no navegador, atualize o driver de vídeo e recarregue. Em `chrome://gpu`, WebGL precisa estar ativo. |
| Convite dá 404 | O arquivo `_redirects` não foi junto. Envie a pasta inteira do ZIP. |
| "O jogo online não respondeu" | Abra `/health` do servidor e espere um minuto. Se responder, confira `ALLOWED_ORIGINS`: precisa ser idêntico ao endereço do site. |
| Funciona aqui e não para o amigo | O endereço está com `ws://` ou `localhost`. Use `wss://`. |
| Lento | Ajustes → Imagem → Econômico. F3 mostra os números. |

## Comandos

| Comando | Para quê |
|---|---|
| `npm run dev` | Site e servidor em desenvolvimento |
| `npm run lint`, `npm run typecheck`, `npm test` | Validação e testes de física, regras, bot e servidor |
| `npx playwright install chromium` e `npm run build && npm run test:e2e` | Testes no navegador contra o build final |
| `npm run build`, `build:web`, `build:server` | Builds |
| `npm run start:server` | Servidor compilado |
| `npm run zip:web` | `SinucaKrsk-web.zip` |
| `npm run assets` | Refaz o personagem no Blender. Veja `docs/ASSETS.md` |

## Como o código está dividido

- `packages/physics`: simulação e geometria da mesa, usadas por servidor, treino, bot e prévia
- `packages/rules`: cada modalidade, partida, poderes, bot, destaque
- `packages/protocol`: mensagens, validação, replay e código de cenário
- `apps/server`: salas autoritativas em memória
- `apps/web`: jogo em Three.js

Detalhes do modelo físico em `docs/FISICA.md`. Estado do projeto em `PROGRESSO.md`.

## Gravar resultados online (opcional)

Rode `supabase/migrations/001_partidas.sql` no seu projeto Supabase e defina `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` **somente no servidor**. Nunca coloque essa chave no site. Sem isso, nada é gravado e o jogo funciona igual.

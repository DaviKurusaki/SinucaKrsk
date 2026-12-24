# SinucaKrsk — A última mesa

Sinuca em primeira pessoa no navegador. Você anda pelo salão, vê o corpo do adversário mirar, joga com amigos por link, contra o bot, a dois no mesmo PC ou sozinho no treino.

**Modalidades:** Bola 8, Bola 9, Bola 10, Par ou Ímpar de boteco, Snooker de seis vermelhas, Duplas 2×2, Contra o relógio, Arcade com poderes, Treino livre e Laboratório.
**Salões:** Parts Seals (o principal), Última Ficha, Cobertura 019, Clube Meia-Noite e Zumm. Parts Seals e Zumm foram refeitos a partir de fotos dos lugares reais.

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
| C, E | Agachar, interagir (sentar, espelho, música, relógio, geladeira, carrinho, apoiar, pod na tabela, brindar, servir, petisco, churrasqueira, quadro, pelúcias, limpar) |
| G, J | Passar giz, trocar a cor do giz (azul, branco, verde, vinho) |
| K, I | Pod: tirar do bolso, segurar para tragar e soltar para soprar; trocar o truque de fumaça |
| H, O | Beber, soltar o que está na mão (o pod volta ao bolso) |
| U | Guardar o taco no estojo e montar de novo (escolha o estojo em Personagem, aba Taco) |
| Y | Atirar tralha para onde você olha (ou a bebida que estiver na mão) |
| Botão direito ou Espaço | Entrar e sair da mira |
| Mouse, Shift | Mirar, mira fina |
| C na mira | Levantar o taco: salto, massé, normal |
| W e S na mira | Baixar e levantar a cabeça |
| Segurar F e mover | Escolher onde a sola bate na branca |
| Roda | Na mira, elevar o taco. Fora dela, trocar a ação do E |
| Botão esquerdo: puxar e avançar | Bater. A velocidade do avanço vira força |
| V, N, P | Trocar caçapa anunciada, anunciar defesa, push-out |
| Q e Enter | Escolher e confirmar poder no Arcade |
| R, T, Tab, Esc | Gestos e dancinhas, chat, jogadores, pausa |
| X, Z, B, L | No treino: prévia, voltar jogada, mover bolas, painel |
| F3 | Desempenho e rede |

**Giz:** com giz na sola o taco não espana, nem com o efeito no limite. Cada tacada gasta a camada, e efeito gasta mais: dura cerca de 7 tacadas no centro ou 4 com muito efeito. Sem giz, só o miolo da branca é seguro.

**Bebidas:** a geladeira tem cerveja, guaraná e água; o carrinho tem café e copo americano. Quando há mais de uma opção, a roda do mouse escolhe e E confirma. Com algo na mão não dá para mirar: apoie na tabela com E. Cabem quantas garrafas a madeira aguentar.

**Derrubar:** se o taco encostar numa garrafa enquanto você mira, ela cai: no chão, onde quebra e suja, ou no pano, onde faz poça. A poça freia as bolas por oito tacadas, ou até alguém secar com E. A bola também derruba: uma tacada saltada que acerte a garrafa em cheio a joga no chão, e a bola desvia. A tecla O solta o que está na mão.

**Tontura:** da segunda cerveja em diante a mira começa a balançar sozinha. Shift segura a mão; água, petisco, espetinho e tempo aliviam, e uma xícara de café corta de vez. Dá para desligar em Ajustes.

**Atirar coisas:** de mãos vazias, quase sempre sai um giz do bolso, mas pode vir sapato, vassoura, pino de boliche, pato de borracha, chinelo, abacaxi ou frigideira. É só farra: as bolas não se mexem, e a mesa se limpa sozinha quando alguém mira. Acertar uma pessoa ou uma garrafa conta.

**Cadeiras e chão molhado:** toda cadeira solta pode ser puxada, largada e usada em qualquer lugar do salão. Quem passa andando por uma poça escorrega e derruba o que tem na mão; devagar (Shift) ou agachado, passa.

**Personagens:** em Personagem, aba Corpo, escolha uma das 22 pessoas realistas ou monte o seu do zero. Os bots são o Thomas, o Davi e o José, com rostos só deles, que piscam, mexem os olhos e falam: o Davi comemora quando acerta e reclama quando erra, o Thomas grita quando matam uma bola dele e o José comenta cada bola que cai. A voz usa o português do próprio navegador, quando existe, e desliga em Ajustes, aba Jogo.

**Pod:** cada jogador tem o seu, com cor escolhida em Personagem, aba Acessórios. K tira do bolso; segurar enche o pulmão e soltar sopra para onde você olha. I troca o truque (a roda também, enquanto traga): baforada, argolas, argola gigante, argola dupla, água-viva, dragão, fantasma e tornado, que nasce no ponto do pano para onde você olha. Truque difícil pede mais fumaça, e quem puxa demais engasga. Na tabela, E deixa ou pega o pod; ele sai sozinho do caminho do taco. Argola que bate no pano se espalha, e na cara de alguém, estoura. Os bots têm o deles. É só visual: não mexe com a mira nem com as bolas.

**Brinde e servir:** com uma bebida na mão, chegue perto de alguém. Dá para brindar com quem também tem a sua, ou servir um copo da sua garrafa a quem está de mãos vazias. O bot também bebe, brinda e aceita.

**Salto e massé:** na mira, C levanta o taco para o salto e, de novo, para o massé. A roda faz o ajuste fino. No salto, bata forte no centro. No massé, escolha efeito de lado e a branca faz a curva. Bola que pula da mesa rola pelo chão: chegue nela e pegue com E.

**Quadro de giz e pelúcias:** todo salão tem um quadro em que se escreve com o mouse (no online, todos veem) e uma máquina de bichinhos com seis para colecionar.

**Churrasqueira (Parts Seals):** E acende, põe os espetinhos, vira depois de uns 18 s e pega a partir de 40 s. Se esquecer, queima.

**Bolas lisas:** Parts Seals e Zumm usam as quinze de cor cheia. Em Ajustes dá para escolher o tipo em qualquer salão.

**Montar o triângulo:** antes da sua saída, chegue nas bolas e aperte E. Clique ou arraste cada bola para o lugar. O jogo confere a regra da modalidade (a 8 no centro, a 1 na ponta da Bola 9) e a saída vale com a ordem que você montou. Funciona também no online. Snooker não tem.

**Celular como taco:** em Ajustes ou na pausa, escolha "Usar o celular como taco" e leia o QR code. No aparelho: arraste para mirar, toque na bola para o efeito, segure o botão grande, puxe o braço e empurre. Quem não liberar o sensor bate deslizando o dedo. Precisa do servidor de salas para parear, mesmo contra o bot; na mesma rede os dois conversam direto quando o navegador permite.

**Desempenho:** em Ajustes, aba Imagem, "Testar meu PC" roda a mesma cena em dois perfis por 10 segundos cada, com a página recarregando entre eles, e deixa o mais bonito que segurar 60 FPS.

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

Um `git push` republica site e servidor. Quando o protocolo muda (agora é o 10), os dois precisam ser publicados juntos. Para voltar, use **Deploys → Publish deploy** no Netlify e **Rollback** no Render. Publicar o servidor encerra as salas abertas, porque elas ficam em memória.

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

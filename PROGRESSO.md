# Progresso

Atualizado em 23/12/2026.

## Funciona

- **Física:** núcleo único para servidor, treino, bot, prévia e replay. Efeito, bicos, caçapas com queda real, abertura com contato simultâneo
- **Modalidades:** as dez do README, cada uma com montagem, jogada válida, falta, fim e reinício testados
- **Corpo e mira:** andar, agachar, sentar, espelho, mira em primeira pessoa, mão de apoio no pano ou na madeira, descanso mecânico, canhoto, gestos
- **Giz:** quatro cores, animação com o cubo girando na sola e pó; com giz não espana
- **Cerveja:** pegar na geladeira com porta, beber, apoiar na tabela para poder mirar; visível para os outros jogadores
- **Festa:** tontura leve, brinde, bot que bebe, petiscos nos cinco salões, churrasqueira que acende, assa e queima, dez gestos novos (quatro danças); tudo visível no online (protocolo 7)
- **Copa:** cinco bebidas, garrafas sem limite na tabela, taco e bola que derrubam, poça que freia a bola, copo que quebra, servir os amigos, café contra a tontura
- **Farra:** oito tralhas para atirar (sem mexer nas bolas), cadeiras que se puxam nos cinco salões, escorregão na poça
- **Pod:** um por jogador, na mão, no bolso ou na tabela, oito truques de fumaça, tosse, oito cores, bots que usam; visível no online (protocolo 9)
- **Pessoas realistas:** 22 modelos com texturas de foto, pele com luz difusa, olhos e boca que se mexem (Microsoft Rocketbox, MIT); o corpo montado no editor continua disponível
- **Falas:** Davi, Thomas e José com balão, boca e voz do navegador
- **Bots:** Thomas (fácil), Davi (médio) e José (difícil), com rosto e porte próprios. Davi e José foram moldados por foto: feições, pele, cabelo mecha a mecha, brinco, piercing e corrente. Thomas segue a descrição antiga, sem foto
- **Salto, massé e bola no chão:** taco em pé, bola que sai da mesa, rola pelo salão e volta pela mão
- **Quadro de giz e máquina de pelúcias** nos cinco salões; quadro compartilhado no online
- **Som refeito:** sem chiado contínuo; bolas, tabelas, passos por tipo de piso, vidro, ambiente e música por salão
- **Bolas lisas** brasileiras por salão ou por escolha nos Ajustes
- **Celular como taco:** página própria (`taco.html`), pareamento por código ou QR, mira e efeito pelo toque, batida pelo sensor ou pelo dedo, ligação direta entre os aparelhos com o servidor de reserva
- **Montagem à mão:** triângulo e losango, com a regra de cada modalidade, conferida também no servidor
- **Taco:** nome gravado em três acabamentos e estojo em quatro modelos, que fica nas costas e abre no gesto
- **Teste de desempenho:** em Ajustes, escolhe o perfil de imagem sozinho
- **Personagem:** sete tipos de corpo, nove tatuagens com escolha do braço, onze chapéus, modelo próprio com esqueleto e dedos, editor com aleatório, desfazer e três conjuntos salvos
- **Cinco salões**: três inventados e dois refeitos por fotos, Parts Seals (galpão inteiro pela planta: mesa vermelha sob telha azul, churrasqueira, Belina, ping-pong, fornos, serra, eixos) e Zumm (bar de neon, mesa azul, fachada no menu), placar de parede real, letreiro que reage à série, som espacial e música gerados por código
- **Online:** salas por convite, código ou lista, senha, equipes, espectadores, chat, silenciar, expulsar, reconexão por 60 s, abandono, bot substituto
- **Arcade, tacada da noite, "Eu faria melhor", replay em arquivo, desafios, laboratório por código, Desafio da Meia-Noite**
- **Publicação:** Netlify, Vercel, Render, ZIP, CI e migração Supabase escritos. No ar em sinucakrsk.netlify.app, com o servidor de salas no Render (o repositório está no protocolo 10). Banco Supabase não ligado

## Verificado

| Prova | Onde | Resultado |
|---|---|---|
| Física, regras, bot, protocolo, servidor real | `npm test` | 110 testes passam |
| Navegador contra o build final | `npm run test:e2e` | 35 testes passam |
| Colisão frontal ideal | `tests/fisica.test.ts` | variação de energia abaixo de 1e-12 |
| Puxada, parada, seguida | idem | branca para em −1,03 m, −0,09 m e +0,63 m (contato em −0,06 m) |
| 800 tacadas ao acaso e 200 com bolas encostadas | idem | nenhuma bola escapa, nenhuma trava, sem ganho de energia |
| 150 ms de atraso, queda após o envio | `tests/servidor.test.ts` | retoma sem repetir tacada nem energia |

Ambiente dos testes: Chromium 153 sem janela, renderização por software (SwiftShader), 2 núcleos, sem placa de vídeo.

## Otimização

- Luzes do salão calculadas por vértice (`render/fastlight.ts`); móveis e paredes com material fosco barato. Perdem-se alguns reflexos coloridos no piso
- Personagem distante e sombra usam uma malha única; quem está fora da tela não é desenhado
- Resolução dinâmica nos três perfis, com alvo de 60 FPS. Se o mínimo não bastar, o jogo passa para o econômico e avisa
- O perfil inicial vem da placa: médio com placa dedicada, econômico com vídeo integrado ou sem aceleração. Escolha manual nos Ajustes prevalece
- Materiais e física são aquecidos na tela de carregamento
- Corrigido: quem saía da sala e reabria o convite podia ser expulso por um aviso atrasado do servidor. Repetido 24 vezes sem falha

## Medidas

- Transferência até o menu: 2,8 MB sem compressão, meta era 15 MB. ZIP com 1,7 MB
- Cena após a otimização de 22/12/2026, antes de Parts Seals, Zumm, tralha e cadeiras (refazer a medida): 83 a 105 chamadas de desenho e 297 a 334 mil triângulos no médio (antes 158 a 224 e 381 a 425 mil), no mesmo ponto de cada salão
- Tempo por quadro, só como comparação relativa por software, 1280×720, duas rodadas de cada versão no mesmo perfil. Médio: antes 530 a 742 ms, depois 437 a 703 ms. Econômico: antes 193 a 280 ms, depois 130 a 200 ms. A variação entre rodadas é grande; não converta em FPS
- Física: abertura forte simulada em 50 a 110 ms nesta máquina
- Rede: abertura com três pessoas na sala gera cerca de 340 KB no total
- **FPS na RX 570: não medido.** Por software o quadro leva segundos, o que não diz nada sobre a sua placa. Abra F3 no seu PC e anote p50 e p95

## Limitações conhecidas

- Trajetórias não comparadas com mesa real. Parâmetros em `docs/FISICA.md`
- Snooker sem bola livre e sem regra de "miss"
- Regras conferidas com a edição WPA de 15/09/2025 por resumo do documento, não artigo por artigo. As de snooker não foram conferidas na fonte
- Captura do mouse testada só pelo modo de arraste, porque o navegador sem janela distorce o movimento capturado
- Celular como taco: testado no Chromium com toque e com aceleração simulada, nunca em um aparelho de verdade. Falta calibrar a força do braço (`FULL` em `apps/web/src/core/gesto.ts`) e conferir no iPhone
- Firefox e Safari não testados
- Texturas são geradas no carregamento, sem formato comprimido de GPU
- Supabase: gravação de resultados pronta e testada com servidor simulado. Progresso por usuário tem tabela e políticas, mas o jogo ainda salva só no navegador
- Salas vivem na memória: reiniciar o servidor encerra as partidas

## Próxima tarefa

1. Rodar o teste de desempenho no Ryzen 5 1600 com RX 570 e guardar o resultado
2. Testar o celular como taco em um Android e em um iPhone
3. Calibrar a força do gesto (`power` em `apps/web/src/game/player.ts`) com o seu mouse
4. Testar uma partida online com um amigo em outra rede

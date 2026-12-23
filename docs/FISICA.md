# Modelo físico

Unidades SI, passo fixo de 1/240 s, contato mais próximo resolvido primeiro dentro do passo. Depois da tacada, só há `+ - * / sqrt`, então navegador e servidor chegam ao mesmo resultado. O replay guarda a velocidade inicial da branca, não o ângulo, pelo mesmo motivo.

| Parâmetro | Pool 9 pés | Snooker 12 pés | Origem |
|---|---|---|---|
| Área útil | 2,54 × 1,27 m | 3,569 × 1,778 m | medida oficial |
| Bola | 57,15 mm, 0,17 kg | 52,5 mm, 0,142 kg | medida oficial, massa aproximada |
| Boca do canto e do meio | 119 e 131 mm | 90 e 100 mm | aproximado |
| Atrito de deslizamento, rolamento | 0,20 e 0,010 | 0,20 e 0,0085 | aproximado |
| Restituição bola com bola | 0,95 | 0,95 | aproximado |
| Restituição da borracha | 0,86 caindo com a velocidade, mínimo 0,60 | igual | aproximado |
| Velocidade máxima do taco | 6,1 m/s (branca a 9,3 m/s) | igual | escolha de jogo |

**Taco:** impulso fora do centro com taco de 0,54 kg, torque `r × J`, desvio lateral de até cerca de 1,3°. Com giz a zona segura é 0,72 R, mais do que o alcance do efeito no jogo, então a sola não escorrega. Sem giz ela cai para 0,28 R. Cada tacada gasta 0,16 da camada mais 0,22 vezes a distância do centro.
**Pano:** deslizamento até a velocidade no ponto de contato zerar, depois rolamento e repouso, sem inversão.
**Bolas:** atrito tangencial que cai com a velocidade, responsável pelo desvio de corte e pela transferência de efeito.
**Bolas encostadas:** quando três ou mais se tocam, como na abertura, a compressão é integrada com contato de Hertz (passo de 2 µs, restituição próxima de 0,95). Resolver par a par concentrava a energia nas pontas do triângulo. Nesse caso não há atrito entre as bolas.
**Borracha:** contato acima do centro da bola, atrito limitado, efeito lateral altera o rebote.
**Caçapa:** a bola só cai quando o centro sai da laje. Pode voltar da boca se cruzar o furo rápido. Nada puxa a bola.

**Salto e saída da mesa:** a componente vertical da tacada comprime a bola contra a ardósia e a devolve para cima; em voo vale só a gravidade, com quiques amortecidos. Quem passa por cima da tabela gera o evento `off` e sai do jogo. O taco vai até cerca de 80°.

**Garrafas na tabela:** para a bola em voo, cada uma é um cilindro de pé (ombro e gargalo) com massa própria. O choque tem restituição 0,4, desvia a bola e gera o evento `glass`. Cliente e servidor usam a mesma lista, ordenada por identificador.

**Pano molhado:** cada poça é um círculo com atrito de rolamento maior (`WET_ROLL`), igual no cliente e no servidor.

**Fora do modelo:** deformação, inclinação da mesa, desgaste do pano. A queda da bola pelo chão do salão é só visual.

As trajetórias não foram comparadas com uma mesa real medida.

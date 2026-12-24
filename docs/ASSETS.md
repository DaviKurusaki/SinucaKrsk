# Assets e licenças

| Item | Origem | Licença |
|---|---|---|
| `apps/web/public/modelos/personagem.glb` | Próprio, gerado por `scripts/personagem.py`. Fonte editável em `fontes/personagem.blend` | do projeto |
| `apps/web/public/modelos/pessoas/` | 22 pessoas da [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox), adaptadas por `scripts/pessoas.py` | MIT, cópia em `LICENCA.txt` na mesma pasta |
| `apps/web/public/modelos/pessoas/23` a `25` | Davi, José e Thomas: malhas da Rocketbox remodeladas; pele do Davi e do José tirada das fotos deles; cabelo, corrente e brincos feitos por código em `scripts/turma/` | base MIT; rostos de pessoas reais, usados a pedido do dono do projeto: não reaproveitar fora do jogo |
| Mesa, bolas, taco, salões, texturas | Próprios, gerados por código em `apps/web/src/render` | do projeto |
| Sons e música | Próprios, sintetizados em `apps/web/src/core/audio.ts` | do projeto |
| Fonte Bevan | Fontsource | SIL OFL 1.1 |
| Fonte Barlow Semi Condensed | Fontsource | SIL OFL 1.1 |
| Three.js, ws | npm | MIT |

## Refazer as pessoas realistas

```bash
pip install bpy==5.3.1 pillow
git clone --depth 1 https://github.com/microsoft/Microsoft-Rocketbox /tmp/rocketbox
python3 scripts/pessoas.py /tmp/rocketbox
```

Cada pessoa leva uns 30 segundos e vira até 1,4 MB, baixados só quando alguém a usa. O script leva as articulações para as medidas do esqueleto do jogo, por isso todos os gestos servem sem mudança. O jogo refina a malha ao carregar. A ordem da lista `GENTE` no script é o número guardado em `look.pessoa` e precisa bater com a de `apps/web/src/render/pessoa.ts`. `rostos.webp` são os retratos do seletor, em seis colunas.

## Refazer o personagem

Precisa de Python 3.13:

```bash
pip install bpy==5.3.1 scikit-image scipy
npm run assets
```

Leva cerca de um minuto. O script modela por campos de distância, reduz a malha, calcula os pesos do esqueleto no Blender e comprime com meshopt. Cada peça tem uma versão leve com sufixo `_lo`.

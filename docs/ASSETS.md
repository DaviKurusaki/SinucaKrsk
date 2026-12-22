# Assets e licenças

| Item | Origem | Licença |
|---|---|---|
| `apps/web/public/modelos/personagem.glb` | Próprio, gerado por `scripts/personagem.py`. Fonte editável em `fontes/personagem.blend` | do projeto |
| Mesa, bolas, taco, salões, texturas | Próprios, gerados por código em `apps/web/src/render` | do projeto |
| Sons e música | Próprios, sintetizados em `apps/web/src/core/audio.ts` | do projeto |
| Fonte Bevan | Fontsource | SIL OFL 1.1 |
| Fonte Barlow Semi Condensed | Fontsource | SIL OFL 1.1 |
| Three.js, ws | npm | MIT |

## Refazer o personagem

Precisa de Python 3.13:

```bash
pip install bpy==5.3.1 scikit-image scipy
npm run assets
```

Leva cerca de um minuto. O script modela por campos de distância, reduz a malha, calcula os pesos do esqueleto no Blender e comprime com meshopt. Cada peça tem uma versão leve com sufixo `_lo`.

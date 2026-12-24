# Rostos da casa

Ferramentas que fizeram o Davi (23), o José (24) e o Thomas (25) em `apps/web/public/modelos/pessoas/`.

1. Ponha `davi.jpg` e `jose.jpg` em `scripts/turma/_trabalho/`. Essa pasta fica fora do git.
2. Nessa pasta, rode `npm pack @mediapipe/face_mesh && tar xf *.tgz`.
3. Rode `node ../fm.mjs fotos.json $PWD/davi.jpg $PWD/jose.jpg` para achar os pontos do rosto.
4. Rode `python3 ../fotos.py` para moldar as cabeças e projetar a pele, e `python3 ../quem.py davi jose thomas` para pôr cabelo, roupa e metal.

Precisa de `numpy scipy opencv-python-headless pillow matplotlib`. O corte do cabelo na foto é marcado à mão em `CORTE`, no `texf.py`; cores e intensidades ficam em `DAVI` e `JOSE`, no `comp.py`; cabelo, corrente e brincos ficam em `quem.py`.

O Thomas não tem foto: segue a descrição que o jogo já usava (cabelo na máquina, cavanhaque, sobrancelha grossa, piercings, moletom preto e porte cheio).

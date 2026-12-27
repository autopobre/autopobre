# Torcida fotográfica (26/12/2026)

Quatro folhas com 8 pessoas cada, geradas pelo Codex (`image_gen`), 1536×1024 com fundo transparente. Pessoas inventadas,
todas adultas; roupas sem marcas. O recorte, as máscaras das camisetas e o empacotamento são de
`pista_interlagos/scripts/gerar_torcida.py`, que escreve `torcida_v1.webp`, `torcida_camisas_v1.webp` e `crowd-figures.js`.

## Prompts

> Use the built-in image_gen tool (the imagegen skill) to make the images described below, one call per image, then copy each PNG into the current folder under the given file name. Do nothing else: no code, no other files.
> Common to every image: a photorealistic sprite sheet for a racing game's grandstand crowd. Exactly 8 different invented adult Brazilian motor racing fans (mixed ages, skin tones, body types, men and women) in a regular grid, 4 columns by 2 rows, each person alone in the middle of an equal cell, whole body from head to shoes visible, same scale, wide empty gaps so nobody touches a neighbour or the cell's edge. Fully transparent background (real alpha), no seat, no floor, no cast shadow, no frame, no text, no numbers, no logos or brands on the clothes. Seen straight from the front at chest height with a long lens. Soft even overcast light from above, natural colours, not saturated. Plain casual clothes for a warm day at the track: T-shirts, polo shirts, a few caps, sunglasses, jeans, shorts, sneakers. Sharp clean cut-out edges. Landscape 3:2, the highest resolution available.

- Image 1, file sentados_a.png: all 8 sit upright as on a grandstand bench (thighs toward the camera, knees bent, feet down), relaxed, hands on the thighs, arms folded, one holding a drink, looking toward the viewer's lower left or right.
- Image 2, file sentados_b.png: 8 other people, sitting the same way, leaning forward with elbows on the knees, clapping, one filming with a phone, one shading the eyes, one with a sun hat.
- Image 1, file de_pe_a.png: 8 people standing, watching the race: hands in pockets, arms folded, one pointing, one filming with a phone, one with binoculars, one holding a plastic cup.
- Image 2, file festa_a.png: 8 people standing and cheering a car going by: both arms up, one fist raised, clapping over the head, jumping, shouting for joy, one waving a plain green and yellow cloth, one waving a plain red cloth.

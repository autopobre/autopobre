# Mural do Autódromo de Interlagos (27/12/2026)

O mural do jogo, 225 m por 8,17 m, no muro sobre a área de escape do Laranjinha. É um desenho novo, em homenagem ao mural
"Nós Somos São Paulo", de Eduardo Kobra (2026). O de verdade mostra Ayrton Senna e cinco pessoas da cidade; o do jogo mostra,
com o Senna, os pilotos brasileiros que a crítica pública sentiu falta (decisão do dono do jogo, 27/12/2026): Wilson
Fittipaldi, Nelson Piquet, Emerson Fittipaldi, José Carlos Pace, Rubens Barrichello, Felipe Massa e Chico Landi. Nenhuma das
pessoas comuns pintadas no mural real aparece aqui.

Quem pediu os nomes:
- Reginaldo Leme, citado pelo O Globo e repetido em https://brasilemfolhas.com.br/2026/11/novo-mural-de-ayrton-senna-em-interlagos-gera-polemica/
  (Pace, Piquet, Emerson Fittipaldi, Barrichello, Massa);
- FlatOut, "O excesso de Ayrton Senna em Interlagos", https://flatout.com.br/o-excesso-de-ayrton-senna-em-interlagos/
  (Emerson Fittipaldi, Pace, Chico Landi, Wilson Fittipaldi).

## Como foi feito

Cada peça foi gerada pelo Codex (`image_gen`) só a partir da descrição em palavras que está abaixo, uma por vez, em PNG de
1536×1024 com fundo transparente. Nenhuma foto foi dada ao gerador, traçada ou colada. Aqui cada peça fica em dois arquivos:
`<peça>.jpg` (as cores, levadas um pouco além do recorte) e `<peça>_recorte.png` (o recorte, em cinza).
`pista_interlagos/scripts/gerar_mural_interlagos.py` monta a faixa (céu, morros, árvores, prédios, retratos, nomes pintados
por traços de pincel do próprio script, tinta fosca, juntas dos painéis, poeira no pé) e escreve
`teste/assets/texturas/mural_interlagos_v1.webp` e `mural_interlagos_v1_p.webp`. As mesmas peças dão sempre os mesmos arquivos.

O barranco cobre o pé do muro nas duas pontas (até 5,9 m no começo e 4,4 m no fim), por isso os oito retratos ficam entre 20 e
200 m, inteiros, e as pontas levam o que pode ficar num morro: o Pateo do Collegio e, no fim, a Oca e as palmeiras.

## As pessoas

Fotos públicas foram olhadas só para conferir os fatos e a semelhança; nenhuma está no repositório. As cores dos rostos são as
do capacete de cada um. Tentativas: quantas imagens foram geradas até a escolhida (até três na pintura e mais duas na revisão).

| peça | quem e quando | gesto e por quê | cores | tentativas |
|---|---|---|---|---|
| senna | Ayrton Senna, por volta de 1990 | segura o mastro da bandeira do Brasil, como no mural real | variadas | 1 |
| wilson | Wilson Fittipaldi Júnior, por volta de 1974 | uma chave de boca: construiu o primeiro carro brasileiro de Fórmula 1 | verde-escuro e amarelo-canário; na mão, a gota amarela do capacete | 5 |
| piquet | Nelson Piquet, por volta de 1985 | meio sorriso, a cabeça apoiada na mão | vermelho e branco, com a gota | 1 |
| emerson | Emerson Fittipaldi, por volta de 1973 | acena para o público | azul-marinho e laranja-avermelhado | 1 |
| pace | José Carlos Pace, no dia da vitória em Interlagos, 1975 | a coroa de louros daquele pódio e o punho fechado | preto e amarelo, com a flecha em blocos do capacete | 3 |
| barrichello | Rubens Barrichello, por volta de 2003 | o capacete dele junto do rosto, sem marcas | azul, branco e vermelho | 1 |
| massa | Felipe Massa, no dia da vitória em Interlagos, 2008 | o punho no peito, como no pódio | amarelo, verde e azul | 1 |
| landi | Chico Landi, por volta de 1950 | levanta os óculos sobre o capacete de meia casca, preto com a faixa de cobre | cobre, terracota, areia e verde-garrafa: o cobre da faixa do capacete e o verde do Brasil | 2 |

O que não ficou aprovado: o primeiro Pace (rosto largo demais, nariz curto), o primeiro Wilson (as gotas do capacete pareciam
lágrimas) e o segundo (uma faixa amarela que parecia uma tiara), e a primeira Oca (alta demais). Na
revisão: o terceiro Wilson (rosto de modelo, costeletas pesadas que lembravam o irmão), o quarto (gotas grandes na testa e no
queixo pareciam maquiagem), o segundo Pace (cabelo liso, a flecha por cima do cabelo), o primeiro Landi (gorro de couro no lugar
do capacete, as cores do Massa ao lado) e o primeiro Pacaembu (fachada reta, sem as janelas redondas). O Theatro Municipal foi
gerado cinza-azulado e o script o leva à cor de arenito do prédio.

Onde os fatos foram conferidos:
- capacetes: desenhos e fotos do Wikimedia Commons (categorias dos pilotos e "Integralhelm": Piquet 1983, Emerson 1972 e 1974,
  Pace 1975, Wilson 1973, Barrichello 2005; capacetes de Massa) e as páginas de Pace
  (https://www.diariomotor.com/competicion/2015/07/28/cascos-historicos-carlos-pace-y-pedro-diniz/) e de Wilson
  (https://www.diariomotor.com/competicion/2015/09/29/cascos-historicos-wilson-y-christian-fittipaldi/);
- o capacete de Chico Landi: desenho "Chico Landi Helm Halbschale 1954" do Wikimedia Commons e fotos de época; os prédios: as
  fotos dos artigos deles na Wikipédia em português;
- Wilson nos anos 1970: https://www.motorsportmagazine.com/articles/single-seaters/f1/not-just-emmos-brother-remembering-daredevil-wilson-fittipaldi/;
- o pódio de Pace em 1975: https://motorsportmagazine.com/articles/uncategorised/carlos-pace;
- Massa batendo a mão no peito em 2008: https://ferrari.com/en-ER/history/moments/2008/still-champions;
- Wilson em 1975: https://www.f1forgottendrivers.com/drivers/wilson-fittipaldi/;
- Landi de gorro, óculos e bigode: https://pt.wikipedia.org/wiki/Chico_Landi e
  https://www.motor.es/formula-1/chico-landi-gp-bari-1948-202291007.html.

Sem marcas, patrocinadores, equipes ou logotipos em roupas, bonés e capacetes. Homenagem do jogo, sem ligação com o artista, os
pilotos, as famílias ou as equipes.

## Prompts

Cada pedido começou assim, com o nome do arquivo:

```
Use the built-in image_gen tool (the imagegen skill) to make the one image described below, then copy the PNG into the current folder under the file name {name}.png. Do nothing else: no code, no other files, no retouching.
```

Os trechos comuns:

```
[ESTILO] A detail of a large hand-painted street mural: spray paint and brush on a smooth concrete wall, realistic drawing and shading, crisp confident edges, matt paint, natural daylight from the upper left. Only the subject itself on a fully transparent background (real alpha): no sky, no wall, no floor, no frame, no drop shadow, no text, no signature, no logos or brands. Landscape 3:2, the highest resolution available.

[ROSTO] (o Senna) Kaleidoscope colouring: the realistic face, neck and hand keep every shade, wrinkle and highlight of a detailed portrait, and over them lie large translucent geometric facets with hard straight edges (triangles, rhombi, long diagonal bands that cross the whole face), each facet tinting the skin beneath in one saturated colour. The skin has no natural colour anywhere. The hair stays natural. The eyes stay natural, dark, bright and lively, looking at the viewer. Very tight framing: the head is huge, nearly as tall as the picture, the top of the head and the chin just inside the edges, seen from the front at eye level.

[RETRATO] (os outros sete) Kaleidoscope colouring: the realistic face, neck and hand keep every shade, wrinkle and highlight of a detailed portrait, and over them lie large translucent geometric facets with hard straight edges (triangles, rhombi, long diagonal bands that cross the whole face), each facet tinting the skin beneath in one saturated colour. The skin has no natural colour anywhere. The hair stays natural. The eyes stay natural, dark, bright and lively. Very tight framing: the head is huge, nearly as tall as the picture, the top of the head and the chin just inside the edges, at eye level. The likeness matters most: his own proportions and features as described, not a generic handsome face.

[CIDADE] The building is painted in realistic detail and in natural restrained colours, slightly soft like brushwork, seen from the front at eye level with almost no perspective, standing on a flat base line at the bottom edge of the picture, whole and centred, filling the width.
```

E cada peça:

```
senna: [ESTILO] [ROSTO] Subject: a warm, respectful painted tribute to the late Brazilian Formula 1 champion Ayrton Senna, about 30 years old: dark brown curly hair, gentle dark eyes, a soft closed-mouth smile, serene and kind. The head is in the right two thirds of the picture. At the left his closed fist, large, at chin height, grips a slim dark flagpole that runs from the bottom edge to the top edge, leaning slightly to the left at the top. Only the pole: no flag. No cap, no helmet. Facet colours: golden yellow, orange, emerald green, cobalt blue, turquoise and a little crimson.

wilson: [ESTILO] [RETRATO] Subject: a warm, respectful painted tribute to the late Brazilian Formula 1 driver and car builder Wilson Fittipaldi Junior as he was about 1974, aged 30. A sunny, open, sturdy man's face, broad across the cheekbones and just as broad at the jaw, with full firm cheeks and a strong wide chin; a straight nose of medium length with a fleshy rounded tip; nearly straight light brown eyebrows, not heavy; small narrow light hazel eyes, almost closed by a big happy smile, fine laughing wrinkles beside them; the smile wide and warm, natural, the row of even upper teeth showing, the lower teeth hidden, a thin upper lip, deep curved lines round the mouth; clean shaven, no moustache, no beard, only short thin sideburns half hidden by the hair. Thick straight light chestnut brown hair with sun-lightened strands, clearly lighter than dark brown, long: parted above one eye, loose locks falling across the forehead down to one eyebrow, covering the ears completely and reaching the collar. The head is in the left two thirds of the picture, turned a little to the right, the eyes looking at the viewer. At the right his fist, large, at the height of the cheek, holds up a plain steel open-ended spanner, upright: he built the first Brazilian Formula 1 car. A plain ivory turtleneck. Plain clothes with no patches and no lettering. Facet colours, and no others, the colours of his own racing helmet: bottle green, racing green, emerald, fresh leaf green, bright canary yellow and pale lemon, yellow and green in equal parts; many facets of several sizes, triangles, rhombi and long diagonal bands with straight edges, crossing the nose, the cheeks, the forehead and the chin without any symmetry, so that it never looks like make-up or a mask; and only on the back of the hand one single big yellow drop shape on dark green, pointed at the top and round at the bottom.

piquet: [ESTILO] [RETRATO] Subject: a warm, respectful painted tribute to the Brazilian Formula 1 champion Nelson Piquet as he was about 1985, aged 33. Thick dark brown wavy tousled hair of medium length, swept across the forehead and covering the tops of the ears; a long face with high cheekbones and slightly hollow cheeks; straight thick dark eyebrows set low; narrow deep-set dark brown eyes with an amused glint; a long strong nose, broad at the tip; a wide thin-lipped mouth in a wry closed half smile, one corner higher, with deep smile lines; a light beard shadow, tanned, lean. The head is in the left two thirds of the picture, turned a little to the right and tilted a little, the eyes looking at the viewer with mischief. At the right his hand, large, props the head: the bent index finger along the cheek and the thumb under the chin. Plain clothes with no patches and no lettering. Facet colours, and no others, the colours of his own racing helmet: bright scarlet red, deep crimson, white and pale warm grey; one of the red facets is a long teardrop shape lying across the temple and cheek.

emerson: [ESTILO] [RETRATO] Subject: a warm, respectful painted tribute to the Brazilian Formula 1 champion Emerson Fittipaldi as he was about 1973, aged 26. Long straight dark brown hair down to the neck, parted at the side, a lock across the forehead; huge bushy dark sideburns that widen down to the jaw; a long narrow face with hollow cheeks; a big aquiline nose with a marked bridge; heavy straight dark eyebrows and deep-set dark eyes; a big open happy grin with large front teeth; no moustache, no beard on the chin. The head is in the right two thirds of the picture, turned a little to the left, the eyes looking at the viewer. At the left his open hand, large, raised at the height of the eyes, waves to the crowd, palm to the viewer. A plain cream turtleneck collar just shows at the bottom. Plain clothes with no patches and no lettering. Facet colours, and no others, the colours of his own racing helmet: very dark navy blue, royal navy, bright orange red and vermilion orange.

pace: [ESTILO] [RETRATO] Subject: a warm, respectful painted tribute to the late Brazilian Formula 1 driver Jose Carlos Pace on the day he won at Interlagos in 1975, aged 30. A long rectangular manly face with a high forehead, long lean cheeks and a firm square chin; a big long straight nose with a high bridge, the most marked feature of the face; dark straight eyebrows of medium thickness close over narrow, slightly slanted, heavy-lidded dark brown eyes with fine crow's feet; long creases down the cheeks beside the mouth; a natural open laugh with ordinary teeth, a thin upper lip; a blueish beard shadow, no moustache. Very dark brown hair, thick and wavy, brushed back and to one side in loose waves off the forehead, over the tops of the ears, curling at the nape; dark sideburns of medium width down to the ear lobes. The head is in the middle of the picture, turned a little to the left so that the long nose shows, the chin raised a little, happy and proud, the eyes looking at the viewer. A big winner's wreath of green laurel leaves hangs round his neck, its leaves rising at both sides of the jaw and filling the lower corners, and at the right his fist, large, clenched in joy at the height of the cheek. The laurel keeps its natural green. A plain ivory turtleneck. Plain clothes with no patches and no lettering. Facet colours, and no others, the colours of his own racing helmet: charcoal black, graphite, bright yellow and golden yellow; across the cheek lies one short broad yellow arrow, its shaft as wide as the ear is tall and cut into two or three separate blocks, its head a big plain triangle, all of it on the skin of the cheek and jaw, never over the hair, tinting the skin like the other facets.

barrichello: [ESTILO] [RETRATO] Subject: a warm, respectful painted tribute to the Brazilian Formula 1 driver Rubens Barrichello as he was about 2003, aged 31. Short brown hair brushed up from a high forehead with receding temples; a broad roundish face with full cheeks and a soft wide jaw; light straight eyebrows; small narrow brown eyes, crinkled by the smile; a nose with a rounded broad tip; a big warm smile with teeth and thin lips, deep dimple lines beside the mouth; clean shaven. The head is in the left two thirds of the picture, turned a little to the right, the eyes looking at the viewer, joyful. At the right, close to his cheek, he holds up his racing helmet with one hand: a full-face helmet with a blue crown, a white body with thin blue and red lines, a large red disc on the side and a blue lower edge, with absolutely no lettering, no logos and no numbers. A plain dark collar. Plain clothes with no patches and no lettering. Facet colours, and no others, the colours of his own racing helmet: bright red, royal blue, sky blue, white and light silver grey.

massa: [ESTILO] [RETRATO] Subject: a warm, respectful painted tribute to the Brazilian Formula 1 driver Felipe Massa as he was in 2008, the day he won at Interlagos, aged 27. Short dark brown hair with a short uneven fringe brushed forward and up, a little longer at the nape; a compact boyish face with a low forehead; thick dark eyebrows close to the eyes; large dark brown eyes, a little droopy at the outer corners, shining with emotion; a small nose with a rounded tip; a full lower lip, a small rounded chin; two days of dark stubble. The head is in the right two thirds of the picture, seen from the front, the chin raised a little, the mouth closed in a moved, proud, brave expression, the eyes looking just above the viewer. At the left his right fist, large, is pressed over his heart, at the height of the chin and below. A plain dark high collar. Plain clothes with no patches and no lettering. Facet colours, and no others, the colours of his own racing helmet: vivid lemon yellow, golden yellow, bright green, emerald and deep blue.

landi: [ESTILO] [RETRATO] Subject: a warm, respectful painted tribute to the late Brazilian Grand Prix pioneer Chico Landi (Francisco Landi) as he was about 1950, aged 43. A narrow, long, lean, weathered face with hollow cheeks, deep lines from the nose to the corners of the mouth and across the forehead; big round lively dark eyes set wide open, with soft bags beneath; dark eyebrows raised in the middle; a long strong aquiline nose; a small neat short dark moustache, narrower than the mouth, a little grey; a thin mouth; a firm clean-shaven chin. He wears a period racing helmet of the early fifties, a hard round half shell, glossy black with one broad band of copper-coloured leather round it above a short stiff black peak, brown leather flaps over the ears and a buckled chin strap; round period goggles with a metal frame are pushed up on the front of the shell. The head is in the right two thirds of the picture, turned a little to the left, a friendly knowing half smile, the eyes looking at the viewer. At the left his bare hand, large, has just pushed the goggles up and still touches their rim, painted in facets like the face. The helmet and its leather keep their natural colours. A plain white open shirt collar. Plain clothes with no patches and no lettering. Facet colours, and no others, the copper of his own helmet beside the deep green of his country: copper orange, terracotta, warm sand, cream, deep bottle green and petrol blue, only one small facet of pale yellow.

bandeira: [ESTILO] Subject: the national flag of Brazil, alone, large, waving gently, realistic cloth with a few broad soft folds, light and shade. The hoist is the straight right edge of the cloth, leaning slightly to the left at the top; the cloth hangs and flies to the left of it, its lower left corner falling. No pole. The flag must be exactly right: green field, one large yellow rhombus, a dark blue disc in the middle, across the disc one curved white band that rises to the left and falls to the right with the motto in green capitals reading exactly ORDEM E PROGRESSO from left to right, and small white five-pointed stars of several sizes, nearly all of them below the band. The motto is the only text.

pateo: [ESTILO] [CIDADE] Subject: the Pateo do Collegio in central Sao Paulo: a white colonial Jesuit church with a plain triangular pediment, a small round window, a row of rectangular windows and a tall dark door, on its left a square white bell tower with arched openings and a pointed terracotta tiled spire with a small cross, and further left a long low two-storey white wing with many windows and a terracotta tiled roof. A row of low dark iron bollards in front.

se: [ESTILO] [CIDADE] Subject: the Catedral da Se in Sao Paulo: the grey granite neo-gothic cathedral with two tall slender pointed towers with pinnacles, a rose window and a deep pointed portal between them, and behind, at the left, the large ribbed green copper dome with its lantern. A few low green trees at both sides of the base.

pacaembu: [ESTILO] [CIDADE] Subject: the 1940 art deco front of the Pacaembu stadium in Sao Paulo, by day: one long low facade of smooth warm greyish ochre stone, gently curved like the outside of a drum, its two ends turning away; in the middle a tall wide portal of square stone pillars with dark openings between them, rising nearly to the top, and over it a plain flat stone band; at each side of the portal, along the curved wing, one row of seven round porthole windows and below it a row of tall narrow dark openings between slim pillars; a thin line of small slots under the plain top edge; two tall slim flagpoles standing in front of the facade, one at each side of the portal, one with a small plain green and yellow flag and one with a small plain white flag. Absolutely no lettering anywhere. Low clipped green bushes at both ends.

masp: [ESTILO] [CIDADE] Subject: the MASP art museum on Avenida Paulista in Sao Paulo: the long glass and concrete box hung high above an open span from two huge bright red concrete beams, with its square red pillars at both ends, seen slightly from the left; behind it two or three tall office buildings of blue grey glass. A few green trees under and beside it.

municipal: [ESTILO] [CIDADE] Subject: the Theatro Municipal in Sao Paulo: the ornate 1911 eclectic opera house in pale blue grey stone, three tall arched doors, columns and arched windows on the main floor, a rich cornice, curved broken pediments with statues and torch lamps at both sides of the roof, and a central dome-like attic behind. No lettering.

bandeiras: [ESTILO] [CIDADE] Subject: the Monumento as Bandeiras by the Ibirapuera park in Sao Paulo: the long pale grey granite sculpture of two riders on powerful stylised horses leading, at the right, a compact column of stylised heavy walking figures that lean forward and pull a big canoe behind them, at the left, all in one block rising to the right on a low stone plinth. Seen from the side. Strong light and shade on the carved granite.

oca: [ESTILO] [CIDADE] Subject: the Oca pavilion of the Ibirapuera park in Sao Paulo: a very wide, very low, perfectly smooth white concrete dome, a shallow cap like an upturned saucer, five times as wide as it is tall, with one row of small round porthole windows close to the ground, on a green lawn that ends at the bottom edge, with one slender tree in front, right of the middle, and low bushes at both ends.

arvores: [ESTILO] Subject: a natural group of leafy Brazilian city trees painted in fresh greens: five or six trees of different heights and kinds side by side, crowns touching, a few thin trunks showing, dense low bushes along the whole bottom edge, which is a straight horizontal line. The group fills the full width and is highest left of the middle.

arvores2: [ESTILO] Subject: another natural group of leafy Brazilian city trees painted in fresh and deep greens, lower and wider than tall: one old spreading fig-like tree with a thick trunk at the right, two slim light green trees at the left, one with a few red flowers, a jeriva palm among them, and dense low bushes along the whole bottom edge, which is a straight horizontal line. The group fills the full width and is highest right of the middle.

arvores3: [ESTILO] Subject: a row of Brazilian city trees painted in deep, cool and olive greens, no flowers: at the left a dense round dark tree, in the middle a tall slender araucaria pine with its flat candelabra crown, at the right two rounded mid green trees of different heights with thin pale trunks, a space of open air between some of the crowns, and low bushes along the whole bottom edge, which is a straight horizontal line. Both ends of the group finish naturally in leaves inside the picture, not cut by its edges.

arvores4: [ESTILO] Subject: three broad umbrella-shaped Brazilian street trees (sibipiruna, tipuana) with fine feathery light green leaves and dark forked trunks, of different heights, the middle one lower, one slim eucalyptus with a pale trunk at the right end, and low grass and small bushes along the whole bottom edge, which is a straight horizontal line. No flowers. Both ends of the group finish naturally in leaves inside the picture, not cut by its edges.

palmeiras: [ESTILO] Subject: a group of tall Brazilian palms painted in fresh and dark greens: four imperial and jeriva palms of different heights with thin trunks, two small round leafy trees between them, and dense low bushes along the whole bottom edge, which is a straight horizontal line. The group fills the full width.

mata: [ESTILO] Subject: a long low hedge-like band of bushes and small leafy trees for the bottom of a mural, painted in fresh and dark greens with varied leaves, a gently uneven top line, no trunks, running from the left edge to the right edge of the picture and standing on its bottom edge, about one third of the picture's height; everything above is transparent.

mata2: [ESTILO] Subject: a long low band of small garden shrubs and leafy bushes for the bottom of a mural, seen from some metres away, the leaves small and fine, painted in fresh, olive and dark greens, a few tiny white and yellow flowers, round uneven tops of different heights, no trunks, running from the left edge to the right edge of the picture and standing on its bottom edge, about one quarter of the picture's height; everything above is transparent.
```

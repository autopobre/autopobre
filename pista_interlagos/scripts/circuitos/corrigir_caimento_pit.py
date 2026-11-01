"""Aplica a pista_<id>.json ja gerado o caimento do pit lane que segue o plano da pista onde corre junto dela.

    python corrigir_caimento_pit.py velocitta [cascavel ...]

Perto da volta (junto) o pit lane segue o plano da pista: a altura do centro ja vinha certa (superficie: z + grade *
ao longo + bank * ao lado), mas o caimento so projetava o bank da pista na normal da faixa e deixava de fora o grade.
Onde o pit lane cruza a pista em diagonal numa rampa, o grade dela tambem inclina a faixa de lado: no Velocitta a
entrada cruza a saida da curva 11 (grampo) a uns 20 graus numa descida de 10%, e faltavam 3,5% de caimento. Na faixa
que se sobrepoe ao asfalto da volta o chao do jogo e o do pit lane (physics.js sample), e na borda dela voltava a ser o
da volta: um degrau de ate 12 cm atravessado na saida do grampo, que batia o batente da suspensao ("IMPACTO" sem
nada na frente, pilotos em 31/10/2026). gerar_pista.montar_pit e gerar_variante.montar_pit ja gravam o caimento
certo; isto e para quando as fontes nao podem ser reprocessadas (regerar tudo mexe em outras coisas).

O caimento novo e o declive do plano da pista ao longo da normal da faixa, (bank * (normal . E) + grade * (normal . T))
* junto, na estacao da volta mais perto; junto vem da coluna gap como em montar_pit. Os pontos dos muros do pit (que
nasceram de z + bank * deslocamento) sobem ou descem com ele. So grava se o caimento gravado for o da regra antiga
ou ja o da nova (idempotente); outro gerador, outra regra: para.
"""
import json
import sys

import numpy as np

from compat_scipy import gaussian_filter1d
from config import DADOS


def caimentos(dados):
    """(antigo, novo) caimento de cada estacao do pit lane, pela regra de montar_pit."""
    A = np.array(dados['samples'])
    pit = dados['pit']
    col = {n: i for i, n in enumerate(pit['columns'])}
    B = np.array(pit['samples'])
    xy, T, E, bank, grade = A[:, [1, 2]], A[:, [7, 8]], A[:, [9, 10]], A[:, 5], A[:, 6]
    pxy, pl = B[:, [col['x'], col['y']]], B[:, [col['lx'], col['ly']]]
    k = np.argmin(((pxy[:, None, :] - xy[None, :, :]) ** 2).sum(-1), axis=1)
    junto = gaussian_filter1d(np.clip((14 - B[:, col['gap']]) / 8, 0, 1), 5, mode='nearest')
    lado = bank[k] * np.einsum('ij,ij->i', pl, E[k])
    return lado * junto, (lado + grade[k] * np.einsum('ij,ij->i', pl, T[k])) * junto


def corrigir(nome):
    arq = DADOS / f'pista_{nome}.json'
    dados = json.loads(arq.read_text(encoding='utf-8'))
    pit = dados.get('pit')
    if not pit:
        print(f'{nome}: sem pista de boxes')
        return
    col = {n: i for i, n in enumerate(pit['columns'])}
    amostras = pit['samples']
    gravado = np.array([p[col['bank']] for p in amostras])
    antigo, novo = caimentos(dados)
    novo = np.round(novo, 4)
    # (Arredondado a 4 casas ao gravar; Chapeco e o ECPA passam de 5e-4.)
    if np.abs(gravado - novo).max() < 2e-4:
        print(f'{nome}: caimento ja corrigido')
        return
    if np.abs(gravado - antigo).max() > 1e-3:
        raise SystemExit(f'{nome}: o caimento gravado nao e o de montar_pit (diferenca {np.abs(gravado - antigo).max():.4f}); nada mudou')
    delta = novo - gravado
    for p, b in zip(amostras, novo):
        p[col['bank']] = float(b)
    B = np.array(amostras)
    xy, tang, normal = B[:, [col['x'], col['y']]], B[:, [col['tx'], col['ty']]], B[:, [col['lx'], col['ly']]]
    muros = 0
    for muro in pit['walls']:
        for ponto in muro['points']:
            # A estacao de onde o ponto nasceu: a unica com o ponto sobre a sua normal (ajustar_muro_barraca.py).
            rel = np.array(ponto[:2]) - xy
            custo = np.abs(np.einsum('ij,ij->i', rel, tang)) + 100 * (np.abs(np.einsum('ij,ij->i', rel, normal)) > 25)
            i = int(np.argmin(custo))
            dz = float(delta[i] * (rel[i] @ normal[i]))
            if abs(dz) >= 5e-4:
                ponto[2] = round(ponto[2] + dz, 3)
                muros += 1
    arq.write_text(json.dumps(dados, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
    i = int(np.argmax(np.abs(delta)))
    print(f'{nome}: caimento de {int((np.abs(delta) >= 5e-4).sum())} estacoes do pit lane corrigido (ate {abs(delta[i]) * 100:.1f}% '
          f'em s={amostras[i][col["s"]]:.0f} m do pit); {muros} pontos de muro acompanharam')


if __name__ == '__main__':
    for nome in sys.argv[1:] or ['velocitta']:
        corrigir(nome)

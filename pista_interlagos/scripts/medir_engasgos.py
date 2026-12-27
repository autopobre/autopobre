"""Which frames of a race stall, and what the game was doing in them.

Usage: medir_engasgos.py <port> [--segundos=45] [--acima=45] [--trecho=grid] [--saida=arquivo.json]
        and medir_vistas.py's --circuito --nivel --gpu --clima --camera --tela --ajustes (dynamic resolution stays on)
The race runs as played (the autopilot at the wheel, the real clock). The frames longer than --acima ms (the fifteen longest) are printed with
what changed since the frame before it: programs, textures and geometries of the video, the picture's size (dynamic
resolution), the longest function call of ours in it (tarefa: the page's own time) and whether the page waited for the video
(espera: the frame was long though its script was short). Without --acima the machine's other work shows too: run it twice,
a stall of the game's comes back in the same place or with the same cause.
"""
import json, sys
from pathlib import Path
import medir_vistas as mv
from medir_vistas import FLAGS, CIRCUIT, LEVEL, GPU, CAMERA, W, H, WEATHER, EXTRA, SETUP, browser_args, browser_executable, open_menu, start_race, wait_js, sync_playwright

PORT, SECONDS, OVER = mv.PORTS[0], float(FLAGS.get('--segundos', 45)), float(FLAGS.get('--acima', 45))
WATCH = """()=>{const r=window.__renderer,raf=window.requestAnimationFrame.bind(window),log=window.__log=[];let last=0,work=0,was=null;const known=new Set(),fresh=window.__fresh=[];
 const look=()=>{const c=interlagos.cinematicInfo();return [r.info.programs.length,r.info.memory.textures,r.info.memory.geometries,c.width+'x'+c.height,c.canvas?.join('x')??''];};
 window.requestAnimationFrame=cb=>raf(t=>{const a=performance.now();cb(t);work+=performance.now()-a;});
 const tick=t=>{const now=look(),dt=t-last;for(const p of r.info.programs)if(!known.has(p)){known.add(p);if(was)fresh.push([Math.round(t),p.name||p.type]);}if(last)log.push([Math.round(t),+dt.toFixed(1),+work.toFixed(1),was&&now.some((v,k)=>v!==was[k])?now.map((v,k)=>v!==was[k]?`${['programas','texturas','geometrias','imagem','tela'][k]} ${was[k]}>${v}`:'').filter(Boolean).join(', '):'']);last=t;work=0;was=now;raf(tick);};raf(tick);return true;}"""


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=browser_executable(), headless=True, args=browser_args())
        ctx = b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=1, reduced_motion='no-preference')
        prefs = {'circuit': CIRCUIT, 'immersive': False, 'camera': CAMERA, 'laps': 3, 'debugOverlay': 'off', 'timeOfDay': WEATHER[0], 'rain': WEATHER[1], 'graphics': {'level': LEVEL, 'overrides': EXTRA}}
        ctx.add_init_script('if(!localStorage.getItem("opala99-preferences-v1"))localStorage.setItem("opala99-preferences-v1",JSON.stringify(' + json.dumps(prefs) + '));')
        page = ctx.new_page(); page.set_default_timeout(240000); errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
        open_menu(page, f'http://127.0.0.1:{PORT}/pista_interlagos/teste/?intro=0&circuito={CIRCUIT}', timeout=240000); page.evaluate(SETUP, 1)
        if page.is_visible('#pilotName') and not page.input_value('#pilotName'):
            page.fill('#pilotName', 'Piloto medida')
        page.click('#start'); page.wait_for_timeout(300)
        if page.is_visible('#cars'):
            page.click('#carsNext')
        start_race(page, '#singleRace'); wait_js(page, 'window.interlagos?.ready&&!interlagos.state.paused', timeout=240000); page.evaluate('interlagos.skipIntro?.()')
        wait_js(page, '!interlagosGraficos.info().compiling&&!!window.__renderer', timeout=120000); page.evaluate(WATCH); page.evaluate('interlagos.setTour(true)')
        page.wait_for_timeout(int(SECONDS * 1000)); log = page.evaluate('__log'); fresh = page.evaluate('__fresh'); info = page.evaluate('interlagosGraficos.info().resolution'); b.close()
    t0, dts = log[0][0], sorted(r[1] for r in log); long = [r for r in log if r[1] > OVER]
    print(f"{PORT} {CIRCUIT} {LEVEL} {GPU}: {len(log)} quadros em {(log[-1][0] - t0) / 1000:.0f} s, mediana {dts[len(dts) // 2]}, p99 {dts[int(len(dts) * .99)]}, pior {dts[-1]}; {len(long)} acima de {OVER:g} ms; trocas de resolução {info['changes']}")
    changed = [r for r in log if r[3]]
    for r in sorted(sorted(long, key=lambda r: -r[1])[:15]):   # (the fifteen longest, in order)
        print(f"  {(r[0] - t0) / 1000:6.2f} s  {r[1]:6.1f} ms  tarefa {r[2]:6.1f}  {'espera' if r[2] < r[1] * .5 else 'nossa '}  {r[3]}")
    print('  mudanças em quadros curtos:', len([r for r in changed if r[1] <= OVER]), '| em longos:', len([r for r in changed if r[1] > OVER]))
    names = {}
    for t, name in fresh:
        names.setdefault(name, []).append(round((t - t0) / 1000, 1))
    print(f'  programas feitos com a corrida andando: {len(fresh)}', ' '.join(f'{k}×{len(v)}@{v[0]}' for k, v in sorted(names.items(), key=lambda kv: -len(kv[1]))[:14]))
    if errors:
        print('ERROS', errors[:3])
    if FLAGS.get('--saida'):
        Path(str(FLAGS['--saida'])).write_text(json.dumps(log), encoding='utf-8')


if __name__ == '__main__':
    main()

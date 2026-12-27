"""The bodywork dents when the car crashes (car-dents.js, race-bodywork.js), and what flies off it (crash-parts.js).
The player's car is thrown into the guardrail and into a rival at known speeds, in a race: how deep the dents are, that
both cars get theirs, that the paint key (V), R, Box 99 and a restart do what they should, and that the car drawn joined
(Médio, Baixo) wears the same ones. With an output folder, photos before and after from the side that was hit.

Usage: verificar_amassados.py [port] [out_dir] [--nivel=alto] [--so=parede,rival,...]"""
import json, sys
from pathlib import Path
import browser_config as bc
from browser_config import browser_args, browser_executable, open_menu, race_options, enter_track, wait_js, wait_race_start
from playwright.sync_api import sync_playwright

ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]; OPTIONS = dict(a[2:].split('=', 1) for a in sys.argv[1:] if a.startswith('--') and '=' in a)
PORT = ARGS[0] if ARGS else None
URL = bc.GAME_URL.replace(':8799', ':' + PORT) if PORT else bc.GAME_URL
OUT = Path(ARGS[1]).resolve() if len(ARGS) > 1 else None
LEVEL = OPTIONS.get('nivel', 'medio'); ONLY = OPTIONS.get('so', '').split(',') if OPTIONS.get('so') else None
PREFS = {'timeOfDay': 'dia', 'rain': 'seco', 'circuit': 'interlagos', 'immersive': False, 'camera': 'chase', 'graphics': {'level': LEVEL, 'overrides': {}}}
results, errors = {}, []


def check(name, ok, detail=''):
    results[name] = bool(ok); print('PASS' if ok else 'FAIL', name, detail if not ok or detail else '', flush=True)


# In the page: view() looks at a car from points of its own frame (x forward, y up, z to its right); wall() throws the
# player's car at the guardrail of the main straight, `turn` radians off square to it (0 nose first, 1.57 along it).
PAGE = """()=>{
 window.crashView=(e,t,k=0)=>{const o=interlagos.raceCars()[k].pose(),w=v=>[o.x+o.forward[0]*v[0]-o.left[0]*v[2]+o.up[0]*v[1],o.z+o.forward[2]*v[0]-o.left[2]*v[2]+o.up[2]*v[1],-(o.y+o.forward[1]*v[0]-o.left[1]*v[2]+o.up[1]*v[1])];interlagos.peek(w(e),w(t));};
 window.crashWall=(speed,turn,side=1,s=380)=>{interlagos.reposition(s);const c=interlagos.car,p=c.sample(c.x,c.y),along=Math.atan2(p.ty,p.tx),out=Math.atan2(p.ly*side,p.lx*side),h=out-turn*Math.sign(Math.sin(out-along)),d=p.width/2-Math.abs(p.d)*0;
  c.x+=p.lx*side*(d-p.d*side-2.6);c.y+=p.ly*side*(d-p.d*side-2.6);c.heading=h;c.surface=c.sample(c.x,c.y);c.index=c.surface.i;c.settle?.();c.vx=Math.cos(h)*speed;c.vy=Math.sin(h)*speed;c.yaw=0;c.gear=speed>20?3:speed>10?2:1;return [c.x,c.y];};
 // The player's car behind a rival, faster than it by `speed`, `across` metres to its left.
 window.crashRival=(k,speed,across=0)=>{const c=interlagos.car,r=interlagos.raceCars()[k],h=r.heading,v=Math.max(0,r.vx*Math.cos(h)+r.vy*Math.sin(h))+speed;c.x=r.x-Math.cos(h)*6.2-Math.sin(h)*across;c.y=r.y-Math.sin(h)*6.2+Math.cos(h)*across;c.heading=h;c.surface=c.sample(c.x,c.y);c.index=c.surface.i;c.settle?.();c.vx=Math.cos(h)*v;c.vy=Math.sin(h)*v;c.yaw=0;c.gear=v>30?4:3;return v;};
}"""
VIEWS = {'frente': [[4.7, 1.45, 1.6], [1.6, .55, 0]], 'perto': [[3.5, 1.05, 1.5], [1.9, .55, .1]], 'direita': [[.7, 1.2, 3.5], [.3, .55, .5]], 'canto_dir': [[3.9, 1.3, 2.7], [1.5, .55, .4]], 'esquerda': [[.7, 1.2, -3.5], [.3, .55, -.5]], 'canto_esq': [[3.9, 1.3, -2.7], [1.5, .55, -.4]], 'atras': [[-4.6, 1.5, 1.5], [-1.6, .6, 0]]}

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=browser_executable(), args=browser_args())
    page = browser.new_page(viewport={'width': 1280, 'height': 720}); page.set_default_timeout(120000)
    page.on('pageerror', lambda e: errors.append(str(e))); page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.add_init_script('if(!localStorage.getItem("opala99-preferences-v1"))localStorage.setItem("opala99-preferences-v1",JSON.stringify(' + json.dumps(PREFS) + '));')
    open_menu(page, URL + '?circuito=interlagos&intro=0')
    race_options(page, camera='chase'); enter_track(page, 'Piloto lata'); wait_race_start(page)
    wait_js(page, '!interlagosGraficos.info().compiling'); page.evaluate(PAGE)
    dents = lambda: page.evaluate('interlagos.dentInfo()')
    wants = lambda name: ONLY is None or name in ONLY

    def kept(was, now, name):
        # Every dent it had is still there, the same. The car stands on the lap of a race here: a rival may run into it, and push it into the wall.
        key = lambda f: (f['kind'], f['speed'], tuple(f['point'])); new = [f for f in now if key(f) not in {key(g) for g in was}]
        if new:
            print('  ', name, 'new since:', json.dumps(new), flush=True)
        return {key(f) for f in was} <= {key(f) for f in now} and (not new or new[0]['kind'] == 'car')

    def settled():
        page.wait_for_timeout(700); wait_js(page, '!interlagos.dentInfo().busy', timeout=30000)

    def photo(name, views, car=0):
        if not OUT:
            return
        OUT.mkdir(parents=True, exist_ok=True); page.keyboard.press('KeyP'); wait_js(page, 'interlagos.state.paused')
        style = page.add_style_tag(content='body>*:not(#view):not(canvas),#view~*{visibility:hidden!important}')
        for view in views:
            page.evaluate('([v,k])=>crashView(v[0],v[1],k)', [VIEWS[view], car]); page.wait_for_timeout(420)
            page.screenshot(path=str(OUT / f'{name}_{view}.jpg'), type='jpeg', quality=90)
        page.evaluate('interlagos.peek(null)'); style.evaluate('e=>e.remove()'); page.keyboard.press('KeyP')
        try:
            wait_js(page, '!interlagos.state.paused&&!interlagos.state.resuming', timeout=12000)
        except TimeoutError:
            pass

    check('no_dents_at_the_start', dents()['cars'] == 0 and not dents()['player'], dents())
    if wants('parede'):
        for speed in (5, 10, 20):
            for name, turn, views in (('nariz', .05, ['frente', 'perto']), ('canto', .75, ['canto_esq', 'canto_dir'])):
                page.evaluate('interlagos.undent()'); page.evaluate('([v,t])=>crashWall(v,t)', [speed / max(.3, __import__('math').cos(turn)), turn]); page.wait_for_timeout(1500); settled(); d = dents()
                worst = max([f['most'] for f in d['player']] or [0]); print(' ', name, speed, json.dumps([[f['kind'], f['speed'], f['most'], f['point'], f['normal']] for f in d['player']]), 'worst ms', round(d['worst'], 1), 'spent', round(d['spent'], 1), page.evaluate('JSON.stringify(interlagos.debrisInfo())'), flush=True)
                low, high = {5: (.02, .09), 10: (.07, .20), 20: (.14, .33)}[speed]; check(f'wall_{name}_{speed}', low <= worst <= high, worst)
                photo(f'parede_{name}_{speed:02d}', views)
    if wants('rival'):
        for speed in (6, 12, 18):
            page.evaluate('interlagos.undent()'); page.evaluate('([v,k])=>crashRival(k,v,.5)', [speed, 1]); page.wait_for_timeout(1500); settled(); d = dents()
            other = page.evaluate('interlagos.dentInfo(1)'); print('  rival', speed, [[f['speed'], f['most']] for f in d['player']], [[f['speed'], f['most']] for f in other['player']], 'worst ms', round(d['worst'], 1), flush=True)
            check(f'rival_{speed}_both_dented', d['player'] and other['player'], [d['player'][:1], other['player'][:1]]); photo(f'rival_{speed:02d}_eu', ['frente']); photo(f'rival_{speed:02d}_ele', ['atras'], 1)
    if wants('ciclo'):
        page.evaluate('interlagos.undent()'); page.evaluate('crashWall(14,.4)'); page.wait_for_timeout(1500); settled(); before = dents(); drawn = [v for v in before['drawn'] if v['parts']]
        check('every_drawing_wears_them', drawn and all(v['done'] == len(before['player']) for v in before['drawn']), before['drawn'])
        batch = page.evaluate('interlagos.batchInfo()'); check('joined_car_dented', not batch['built'] or len(drawn) >= 2, [batch, before['drawn']])
        page.keyboard.press('KeyR'); page.wait_for_timeout(900); now = dents()['player']; check('kept_after_R', kept(before['player'], now, 'R'), [before['player'], now])
        page.keyboard.press('KeyV'); wait_js(page, "interlagos.state.livery==='seiva_danilo'&&!document.querySelector('#skinButton').disabled"); page.wait_for_timeout(2600); settled(); after = dents()
        check('kept_with_the_other_paint', kept(before['player'], after['player'], 'V') and any(v['parts'] for v in after['drawn']) and all(v['done'] == len(after['player']) for v in after['drawn']), [after['player'], after['drawn']]); photo('outra_pintura', ['canto_esq', 'frente'])
    if wants('oficina'):
        # Box 99: a job mended straightens the metal round it; fuel alone, with the wear off, all of it.
        page.evaluate("""async()=>{const {PitStop}=await import('./pitstop.js');const info=PitStop.prototype.info;PitStop.prototype.info=function(){window.pit=this;return info.call(this);};interlagos.pitInfo();}""")
        page.evaluate("interlagos.undent();interlagos.dent({point:[2.3,.5,0],normal:[-1,0,0],speed:9});interlagos.dent({point:[-2.2,.5,0],normal:[1,0,0],speed:9})"); settled()
        page.evaluate("pit.setDamage(true);pit.condition.damage('motor',.4);pit.condition.damage('pneus',.5);pit.onMended([{id:'motor'}])"); page.wait_for_timeout(600); left = dents()['player']
        check('box99_beats_out_what_it_mends', len(left) == 1 and left[0]['point'][0] < 0, left)
        page.evaluate("pit.setDamage(false);pit.onMended([{id:'fuel'}])"); page.wait_for_timeout(600); check('box99_leaves_it_straight', not dents()['player'] and not any(v['parts'] for v in dents()['drawn']), dents())
    if wants('recomeco'):
        page.evaluate('interlagos.undent();crashWall(12,.4)'); page.wait_for_timeout(1500); settled(); check('dented_before_the_restart', dents()['player'])
        page.keyboard.press('Escape'); wait_js(page, "interlagos.state.paused&&!document.querySelector('#restartRace').hidden"); page.click('#restartRace'); wait_js(page, 'window.interlagos?.ready&&!interlagos.state.paused'); wait_race_start(page)
        now = dents(); check('straight_after_the_restart', not now['player'] and now['cars'] == 0 and page.evaluate('interlagos.debrisInfo().active') == 0, now)
        page.evaluate("document.querySelector('#carDents').click()"); page.evaluate('crashWall(12,.4)'); page.wait_for_timeout(1500); check('none_with_the_setting_off', not dents()['player'], dents()); page.evaluate("document.querySelector('#carDents').click()")
    check('no_page_errors', not errors, errors); browser.close()
failed = [k for k, ok in results.items() if not ok]
print('ALL PASSED' if not failed else 'FAILED: ' + ', '.join(failed)); sys.exit(1 if failed else 0)

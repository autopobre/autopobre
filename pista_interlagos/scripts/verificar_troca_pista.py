"""Trocar de pista solta a corrida anterior: numa página só, no nível Baixo, Curvelo (com o pitstop, o café e o pódio
abertos), a Arena de Drift, Curvelo, Piracicaba, a mesma pista de novo e Curvelo. De cada corrida deixada, o carro, os
dados do circuito, o modo, o pitstop, o piloto a pé e todo o cenário têm de poder sair da memória (referências fracas
mortas depois de uma coleta), e a mesma pista no fim gasta o que gastou no começo. Depois da troca o pitstop, o pódio, a
caminhada e as teclas respondem como antes, uma vez só.

    python verificar_troca_pista.py [porta] [--pesado]

--pesado: no lugar das leves, Minhocão e Pampulha cinco vezes no nível Alto (uns 4 min e 1 GB de memória livre).
Quando falhar, uma foto da memória pelo CDP (HeapProfiler.takeHeapSnapshot) mostra quem segura: siga os retentores do
objeto até a raiz. Quase sempre é um ouvinte no document ou uma função feita em main.js loadCircuit guardada por algo que
vive mais que a pista."""
import json
import sys
from time import monotonic
from playwright.sync_api import sync_playwright
from browser_config import browser_executable, browser_args, enter_track, open_menu, pause_race, start_race, wait_js, wait_race_start

ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
PORT = ARGS[0] if ARGS else '8799'
HEAVY = '--pesado' in sys.argv
URL = f'http://127.0.0.1:{PORT}/pista_interlagos/teste/'
# The same circuit may cost this much more on its last visit than on its first; no picture may stay per change.
HEAP_GROWTH, TEXTURES_KEPT = 1.15, 12
PREFERENCES = {'circuit': 'minhocao' if HEAVY else 'curvelo', 'immersive': False, 'camera': 'chase', 'timeOfDay': 'dia', 'rain': 'seco',
               'graphics': {'level': 'alto' if HEAVY else 'baixo', 'overrides': {'dynamicResolution': False}}}
# The live objects of the race under way, held weakly: this check may not be what keeps them.
HOOK = """async()=>{const {ImmersiveMode}=await import('./immersive-mode.js'),{PitStop}=await import('./pitstop.js');window.agora={};window.marcas=[];
 for(const [C,k] of [[ImmersiveMode,'modo'],[PitStop,'pit']]){const old=C.prototype.info;C.prototype.info=function(){agora[k]=new WeakRef(this);return old.call(this);};}
 window.modo=()=>{interlagos.immersiveInfo();return agora.modo.deref();};window.pit=()=>interlagos.pitInfo()&&agora.pit.deref();
 // The renderer's own count of what is on the graphics card, taken from the next picture drawn.
 const scene=modo().visual.scene,draw=scene.onBeforeRender;scene.onBeforeRender=function(renderer,...rest){window.placa=renderer.info.memory;scene.onBeforeRender=draw;return draw.call(this,renderer,...rest);};}"""
MARK = """corrida=>{const m=modo(),add=(nome,o)=>{if(o)marcas.push({corrida,nome,ref:new WeakRef(o)});};
 for(const [nome,o] of Object.entries({carro:m.car,dados:m.data,amostras:m.data.samples,modo:m,visual:m.visual,campo:m.field,pitstop:pit(),'a pé':interlagos.walker(),'câmera de TV':interlagos.tvCamera()}))add(nome,o);
 for(const root of m.visual.scene.children)if(!root.isLight)add('raiz '+(root.name||root.type),root);}"""
# What of the races left is still there and no longer in the scene (the car, its marks and the ghost stay from race to race).
HELD = """()=>{const cena=modo().visual.scene,out=[];for(const {corrida,nome,ref} of marcas){const o=ref.deref();if(o&&!cena.children.includes(o))out.push(corrida+': '+nome);}return out;}"""
# The Opala parked in its box: Curvelo's service lane, or the surveyed garage's own spot.
PARK = """()=>{const c=interlagos.car,i=c.a.findIndex(p=>p[0]>=20),p=c.a[i];c.reset(i);c.x=p[1]+p[9]*21.65;c.y=p[2]+p[10]*21.65;c.surface=c.sample(c.x,c.y);pit().departing=false;}"""
PODIUM = """()=>{const m=modo();m.start();for(let i=0;i<60&&m.state.scene;i++)m.action('scene:skip');m.state.scene=null;m.state.phase='podium';m.state.result={position:3,status:'Completou a corrida'};m.freeOrder=null;m.sync();}"""
errors, report, started = [], {'voltas': []}, monotonic()


def shows(page, selector):
    return page.is_visible(selector)


def settle(page):
    page.evaluate('interlagos.skipIntro?.()')
    wait_race_start(page)
    wait_js(page, '!interlagosGraficos.info().compiling')
    page.wait_for_timeout(700)


def to_tracks(page):
    """From a race (or the arena's car screen) to Modo Corrida's track screen."""
    if page.evaluate("document.querySelector('#menu').classList.contains('hidden')"):
        pause_race(page)
        page.click('#leaveRace')
        page.wait_for_timeout(300)
    if not shows(page, '#tracks'):
        if shows(page, '#carsBack'):
            page.click('#carsBack')
        page.click('#start')
        page.click('#carsNext')
    page.wait_for_selector('#tracks', state='visible')


def race(page, circuit):
    to_tracks(page)
    page.click(f'[data-circuit="{circuit}"]')
    start_race(page, '#singleRace')
    wait_js(page, f"interlagos.ready&&interlagos.circuit==='{circuit}'&&!interlagos.state.paused", 180000)
    settle(page)


def arena(page):
    to_tracks(page)
    page.click('#tracksBack')
    page.click('#carsBack')
    page.click('#driftStart')
    page.click('#carsNext')
    wait_js(page, "interlagos.ready&&interlagos.circuit==='arena'&&interlagos.arenaInfo()&&document.querySelector('#menu').classList.contains('hidden')", 180000)
    page.wait_for_timeout(700)


def measure(page, cdp, name):
    """Heap and graphics card with the race on screen, once what can go is gone; then this race is marked."""
    for _ in range(2):
        cdp.send('HeapProfiler.collectGarbage')
        page.wait_for_timeout(250)
    held = page.evaluate(HELD)
    meshes, pictures = wait_js(page, 'window.placa&&[placa.geometries,placa.textures]')
    # The arrays (terrain, meshes, pictures) are counted apart from the objects.
    heap = cdp.send('Runtime.getHeapUsage')
    now = {'pista': name, 'heapMB': round((heap['usedSize'] + heap.get('backingStorageSize', 0)) / 1048576), 'malhas': meshes, 'texturas': pictures}
    report['voltas'].append(now)
    print(json.dumps(now, ensure_ascii=False), flush=True)
    assert not held, f'{name}: still in memory: {held[:12]}'
    page.evaluate(MARK, f"{len(report['voltas'])} {name}")


def pit_and_podium(page, where):
    """The box, out to the café on foot and back, then the podium with its free camera: each answers once."""
    page.evaluate(PARK)
    wait_js(page, 'pit().opened', 20000)
    page.mouse.move(420, 360)
    distance = page.evaluate('pit().view.distance')
    page.mouse.wheel(0, 100)
    wait_js(page, f'pit().view.distance>{distance}+.01', 5000)
    zoom = page.evaluate('pit().view.distance') / distance
    assert abs(zoom - 1.14) < .01, f'{where}: one turn of the wheel moves the pit camera once ({zoom:.3f})'
    page.click('#pitCoffee')
    wait_js(page, 'pit().coffee!==null&&pit().hero.visible')
    before = page.evaluate('pit().hero.position.toArray()')
    page.keyboard.down('w')
    page.wait_for_timeout(450)
    page.keyboard.up('w')
    assert page.evaluate('pit().hero.position.toArray()') != before, f'{where}: the pilot walks out of the box'
    page.keyboard.down('Shift')
    page.wait_for_timeout(60)
    assert page.evaluate('pit().shift') is True, f'{where}: Shift runs'
    page.keyboard.up('Shift')
    # Back in the car the stop is over.
    page.evaluate('pit().returnCar()')
    wait_js(page, '!pit().opened&&!pit().coffee&&!pit().hero.visible')
    page.evaluate(PODIUM)
    wait_js(page, '!!modo().visual.podiumView')
    page.wait_for_timeout(300)
    yaw = page.evaluate('modo().visual.podiumView.yaw')
    page.evaluate("()=>{const v=document.querySelector('#view'),e=(t,x)=>v.dispatchEvent(new PointerEvent(t,{bubbles:true,pointerId:7,pointerType:'touch',clientX:x,clientY:300}));e('pointerdown',300);e('pointermove',400);e('pointerup',400);}")
    turned = page.evaluate('modo().visual.podiumView.yaw') - yaw
    assert abs(turned + .5) < .02, f'{where}: a finger turns the podium camera once ({turned:.3f})'
    page.evaluate('modo().disable()')
    page.wait_for_timeout(200)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=browser_executable(), headless=True, args=browser_args() + ['--enable-precise-memory-info'])
    page = browser.new_page(viewport={'width': 1280, 'height': 800})
    page.set_default_timeout(60000)
    page.on('pageerror', lambda e: (errors.append(str(e)), print('pageerror', e, flush=True)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.add_init_script("if(!localStorage.getItem('opala99-preferences-v1'))localStorage.setItem('opala99-preferences-v1',JSON.stringify(" + json.dumps(PREFERENCES) + '));')
    open_menu(page, URL + '?intro=0')
    cdp = page.context.new_cdp_session(page)
    enter_track(page, 'Piloto troca')
    settle(page)
    page.evaluate(HOOK)
    first = PREFERENCES['circuit']
    if HEAVY:
        measure(page, cdp, first)
        for circuit in ('pampulha', 'minhocao', 'pampulha', 'minhocao'):
            race(page, circuit)
            measure(page, cdp, circuit)
    else:
        pit_and_podium(page, 'first race')
        measure(page, cdp, first)
        # The arena first: the player's car leaves some 70 meshes of its own on the graphics card there, once and for all.
        arena(page)
        measure(page, cdp, 'arena')
        race(page, first)
        measure(page, cdp, first)
        race(page, 'piracicaba')
        measure(page, cdp, 'piracicaba')
        # The same circuit again keeps its scenery and starts at once: the same race's objects, nothing more in memory.
        page.evaluate('void(window.mesma=new WeakRef(modo().visual.root))')
        race(page, 'piracicaba')
        assert page.evaluate('mesma.deref()===modo().visual.root'), 'the same circuit starts again without loading'
        race(page, first)
        measure(page, cdp, first)
        # After the changes everything answers as in the first race, and once: no listener of a race left behind.
        pit_and_podium(page, 'after the changes')
    visits = [v for v in report['voltas'] if v['pista'] == first]
    start, before, end = visits[0], visits[-2], visits[-1]
    assert end['heapMB'] <= start['heapMB'] * HEAP_GROWTH, f'the heap grew: {start} -> {end}'
    assert end['malhas'] <= before['malhas'] + 8, f'meshes left on the graphics card: {before} -> {end}'
    assert end['texturas'] <= before['texturas'] + TEXTURES_KEPT, f'pictures left on the graphics card: {before} -> {end}'
    browser.close()

assert not errors, errors[:5]
print(f'verificar_troca_pista: OK ({monotonic() - started:.0f} s)')

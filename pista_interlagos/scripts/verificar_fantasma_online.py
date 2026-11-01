"""The ghost of an online record (G, signed in) in the real game: the local preview (servidor.py) with the accounts
server on this machine (conta-cloudflare/teste/local.mjs, its stand-in Google, a database of its own), signed in with a
nickname, in a solo practice at Curvelo.
- The pilot's own ghost saved in this browser (a lap driven by the recon lap's racecraft through the game's own
  recorder); in the database, records of other pilots made from it at other speeds: two quicker, one slower, one old
  record (⚠️, no ghost) quicker still.
- G opens the choice over the paused race: the two quicker ones, quickest first, with how much quicker, then "Você",
  where the choice starts; not the slower one nor the old record.
- G goes up the list, Enter picks: the record's ghost comes down and races (the timing panel names its pilot), and the
  race goes on after the quick 3-2-1. G turns it off.
- A ghost gone from the server meanwhile: the choice says so and stays open; Escape closes it, the ghost off.
- "Você": the pilot's own ghost, as before; a click picks too.
- With none quicker and no ghost in this browser, the pilot's own online record's comes on at once (no choice).
Usage: verificar_fantasma_online.py [porta] [pasta das fotos] (the preview's port; the accounts server takes porta+1000).
Needs node (INTERLAGOS_NODE=node.exe when node is not on the PATH). Screens: fantasma_online_*.png."""
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path
from time import sleep, time
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
from browser_config import browser_executable, browser_args, wait_js, start_race

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8873
API = PORT + 1000
ROOT = Path(__file__).resolve().parents[2]
RENDERS = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / 'pista_interlagos' / 'renders'
RENDERS.mkdir(parents=True, exist_ok=True)
GAME = f'http://127.0.0.1:{PORT}/pista_interlagos/teste/?intro=0&cinema=off'
node = os.environ.get('INTERLAGOS_NODE') or shutil.which('node')
assert node, 'node not found: set INTERLAGOS_NODE'
DB = Path(tempfile.mkdtemp()) / 'fantasma_online.sqlite'
SUB = '100000000000000000891'
PILOT = 'Piloto Online'
report = {'errors': [], 'checks': {}}
servers = []
# Two laps alone on the circuit being raced, the recon lap's racecraft recorded as the game records the pilot's: the
# flying one is saved as this pilot's ghost here, and comes back time-scaled (each k: a lap k times as long) and
# encoded, as the game sends a lap, for the records in the database.
MAKE = """async ({pilot,scales})=>{
 const [{TestCar},{RaceField},{GhostRecorder,GhostLap,saveGhost,encodeGhost}]=await Promise.all([import('./physics.js'),import('./race-field.js'),import('./ghost-lap.js')]);
 const data=interlagos.car.data,car=new TestCar(data);car.resetGrid();const field=new RaceField(data,{seed:3});field.reset(car.surface.s,{grid:true,entrants:[]});
 const r=new GhostRecorder(),laps=[];r.step(car,true);
 for(let i=0;i<120*300&&laps.length<2;i++){const c=field.heroInput(car,1/120);car.step(c,1/120);field.step(car,1/120,3);const lap=r.step(car,true,c.brake);if(lap)laps.push(lap);}
 const own=laps[1],saved=saveGhost(localStorage,{circuit:interlagos.circuit,mode:'normal',pilot,lap:own}),replay=new GhostLap(own),pose={};
 const scaled=k=>{const time=own.time*k,rate=20,n=Math.floor(time*rate)+1+(time*rate%1?1:0),values=new Float64Array(n*7);
  for(let j=0;j<n;j++){replay.poseAt((j===n-1?time:j/rate)/k,pose);values.set([pose.x,pose.y,pose.z,pose.heading,pose.pitch,pose.roll,pose.progress],j*7);}
  return encodeGhost({time,rate,values,brakes:[]});};
 return {time:own.time,saved:!!saved,ghosts:scales.map(scaled)};
}"""
INFO = """()=>{const g=interlagos.ghostInfo(),d=document.getElementById('fantasmaEscolha');
 return {enabled:g.enabled,online:g.online,who:g.who,time:g.lap?.time??null,opacity:g.opacity,onTrack:g.onTrack,paused:interlagos.state.paused,
  status:document.getElementById('status').textContent,open:!!d?.open,
  rows:d?[...d.querySelectorAll('#fantasmaLista li')].map(li=>li.querySelector('button')?{name:li.querySelector('b').textContent,time:li.querySelector('span').textContent,gap:li.querySelector('i').textContent,mine:li.querySelector('button').hasAttribute('data-meu'),focused:li.querySelector('button')===document.activeElement}:null):[],
  message:d?.querySelector('#fantasmaAviso').textContent??'',keys:d?.querySelector('#fantasmaTeclas').textContent??''}}"""


def check(name, value, detail=None):
    report['checks'][name] = bool(value)
    print(name, bool(value), detail if detail is not None else '', flush=True)
    assert value, (name, detail)


def start(args, ready):
    proc = subprocess.Popen(args, cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    servers.append(proc)
    for _ in range(150):
        try:
            with urlopen(ready, timeout=1):
                return proc
        except Exception as error:
            if getattr(error, 'code', None):
                return proc
            sleep(.2)
    raise RuntimeError('did not start: ' + ' '.join(args))


def database(sql, params=()):
    with sqlite3.connect(DB) as db:
        cur = db.execute(sql, params)
        return cur.lastrowid


def pilot_with_record(sub, name, ghost, selo='conferido'):
    now = int(time() * 1000)
    user = database('INSERT INTO usuarios (google_sub,apelido,apelido_chave,criado_em,ultimo_login) VALUES (?,?,?,?,?)', (sub, name, name.lower().replace(' ', ''), now, now))
    return record(user, ghost, selo)


def record(user, ghost, selo='conferido', ms=None):
    now = int(time() * 1000)
    return database('INSERT INTO recordes (usuario_id,circuito,modo,carro,selo,volta_ms,versao,feito_em,enviado_em,fantasma) VALUES (?,?,?,?,?,?,?,?,?,?)',
                    (user, 'curvelo', 'normal', 'opala', selo, ms or round(ghost['time'] * 1000), 'teste', now, now, json.dumps(ghost) if selo == 'conferido' else None))


def solo(page):
    page.goto(GAME, wait_until='load')
    wait_js(page, "window.interlagos&&!document.querySelector('#start').disabled&&document.getElementById('pilotAccount')?.hidden===false")
    page.click('#start'); page.click('#carsNext')
    start_race(page, '#soloRace')
    wait_js(page, "interlagos.ready&&interlagos.circuit==='curvelo'&&!interlagos.state.paused")


def taken(port):
    try:
        with urlopen(f'http://127.0.0.1:{port}/', timeout=1):
            return True
    except Exception as error:
        return bool(getattr(error, 'code', None))


assert not taken(PORT) and not taken(API), f'a server already answers on {PORT} or {API}: pass another port'
try:
    start([node, '--no-warnings', 'conta-cloudflare/teste/local.mjs', '--porta', str(API), '--origem', f'http://127.0.0.1:{PORT}', '--banco', str(DB)], f'http://127.0.0.1:{API}/api/conta/eu')
    start([sys.executable, 'pista_interlagos/scripts/servidor.py', str(PORT), '--no-browser', '--conta-porta', str(API)], f'http://127.0.0.1:{PORT}/pista_interlagos/teste/')
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=browser_executable(), headless=True, args=browser_args())
        context = browser.new_context(viewport={'width': 1440, 'height': 900})
        context.add_init_script("""(()=>{if(sessionStorage.getItem('fantasma-prefs'))return;sessionStorage.setItem('fantasma-prefs','1');
         localStorage.setItem('opala99-preferences-v1',JSON.stringify({circuit:'curvelo',immersive:false,camera:'chase',ghost:false}));localStorage.removeItem('autopobre-ghosts-v1');})()""")
        page = context.new_page(); page.set_default_timeout(180000)
        page.on('pageerror', lambda e: (report['errors'].append(str(e)), print(str(e), flush=True)))
        info = lambda: page.evaluate(INFO)

        # Signed in through the stand-in Google, with a nickname, in a solo practice at Curvelo. (servidor.py leaves a
        # preview already on the port as it is: one with no accounts server behind it answers /api/ with 204.)
        with urlopen(f'http://127.0.0.1:{API}/falso-google/proxima?sub={SUB}'):
            pass
        page.goto(f'http://127.0.0.1:{PORT}/api/conta/entrar?volta=' + '/pista_interlagos/teste/privacidade.html')
        page.wait_for_url('**/privacidade.html', timeout=60000)
        status = page.evaluate("fetch('/api/conta/apelido',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({apelido:'%s'})}).then(r=>r.status)" % PILOT)
        check('nickname', status == 200, status)
        solo(page)

        made = page.evaluate(MAKE, {'pilot': PILOT, 'scales': [.95, .97, 1.03, .9, 1]})
        own = made['time']; quick2, quick1, slow, old, mine = made['ghosts']
        check('own_ghost_saved_here', made['saved'] and all(made['ghosts']), own)
        ids = {'Rapido Dois': pilot_with_record('100000000000000000892', 'Rapido Dois', quick2),
               'Rapido Um': pilot_with_record('100000000000000000893', 'Rapido Um', quick1),
               'Lento Tres': pilot_with_record('100000000000000000894', 'Lento Tres', slow)}
        pilot_with_record('100000000000000000895', 'Antigo Quatro', old, selo='nao_verificado')
        report['own_time'] = own

        # G: the choice over the paused race.
        page.keyboard.press('KeyG')
        wait_js(page, "document.getElementById('fantasmaEscolha')?.open===true", timeout=20000)
        state = info(); report['choice'] = state
        check('race_waits_while_choosing', state['paused'], state)
        check('quicker_ones_then_you', [r['name'] for r in state['rows'] if r] == ['Rapido Dois', 'Rapido Um', 'Você'], state['rows'])
        check('gaps_against_your_best', state['rows'][0]['gap'].startswith('−') and state['rows'][1]['gap'].startswith('−') and state['rows'][2]['gap'] == '', state['rows'])
        check('choice_starts_on_you', state['rows'][2]['focused'] and state['rows'][2]['mine'], state['rows'])
        check('keys_said', 'Enter' in state['keys'], state['keys'])
        page.screenshot(path=str(RENDERS / 'fantasma_online_escolha.png'))

        # G goes up, Enter picks: Rapido Um's ghost races.
        page.keyboard.press('KeyG')
        check('g_goes_up', info()['rows'][1]['focused'], info()['rows'])
        page.keyboard.press('Enter')
        wait_js(page, "document.getElementById('fantasmaEscolha').open===false", timeout=20000)
        wait_js(page, '!interlagos.state.paused', timeout=20000)
        page.wait_for_timeout(2500)
        state = info(); report['racing_rapido_um'] = state
        check('record_ghost_on', state['enabled'] and state['online'] and state['online']['id'] == ids['Rapido Um'] and state['online']['pilot'] == 'Rapido Um', state)
        check('its_lap_time', abs(state['time'] - own * .97) < .01, state['time'])
        check('panel_names_it', state['who'] == 'RAPIDO UM', state['who'])
        check('it_races', state['onTrack'] and state['opacity'] > 0, state)
        check('status_says_whose', 'Rapido Um' in state['status'], state['status'])
        page.screenshot(path=str(RENDERS / 'fantasma_online_corrida.png'))
        page.keyboard.press('KeyG')
        state = info()
        check('g_turns_it_off', not state['enabled'] and state['online'] is None, state)

        # A ghost gone from the server meanwhile (the game still lists it): the choice says so and stays open.
        database('DELETE FROM recordes WHERE id=?', (ids['Rapido Dois'],))
        page.keyboard.press('KeyG')
        wait_js(page, "document.getElementById('fantasmaEscolha')?.open===true", timeout=20000)
        page.keyboard.press('ArrowUp'); page.keyboard.press('ArrowUp')
        check('arrows_move', info()['rows'][0]['focused'], info()['rows'])
        page.keyboard.press('Enter')
        wait_js(page, "!!document.getElementById('fantasmaAviso').textContent.includes('não está mais')", timeout=20000)
        state = info()
        check('gone_ghost_said_choice_open', state['open'] and state['paused'] and not state['enabled'], state)
        page.keyboard.press('Escape')
        wait_js(page, "document.getElementById('fantasmaEscolha').open===false", timeout=20000)
        wait_js(page, '!interlagos.state.paused', timeout=20000)
        check('escape_closes_ghost_off', not info()['enabled'], info())

        # "Você": the pilot's own, as before.
        page.keyboard.press('KeyG')
        wait_js(page, "document.getElementById('fantasmaEscolha')?.open===true", timeout=20000)
        page.keyboard.press('Enter')
        wait_js(page, "document.getElementById('fantasmaEscolha').open===false", timeout=20000)
        state = info()
        check('you_is_your_own', state['enabled'] and state['online'] is None and abs(state['time'] - own) < 1e-6 and state['who'] == 'FANTASMA', state)
        page.keyboard.press('KeyG')

        # A click picks too.
        page.keyboard.press('KeyG')
        wait_js(page, "document.getElementById('fantasmaEscolha')?.open===true", timeout=20000)
        page.click('#fantasmaLista li:nth-child(2) button')
        wait_js(page, "document.getElementById('fantasmaEscolha').open===false", timeout=20000)
        check('click_picks', info()['online'] and info()['online']['pilot'] == 'Rapido Um', info())
        wait_js(page, '!interlagos.state.paused', timeout=20000)
        page.keyboard.press('KeyG')

        # A phone held sideways.
        page.set_viewport_size({'width': 844, 'height': 390})
        page.wait_for_timeout(500)
        page.keyboard.press('KeyG')
        wait_js(page, "document.getElementById('fantasmaEscolha')?.open===true", timeout=20000)
        fits = page.evaluate("(()=>{const r=document.getElementById('fantasmaEscolha').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth})()")
        check('fits_a_phone', fits)
        page.screenshot(path=str(RENDERS / 'fantasma_online_celular.png'))
        page.keyboard.press('Escape')
        page.set_viewport_size({'width': 1440, 'height': 900})

        # None quicker, no ghost in this browser: the pilot's own online record's, at once.
        database('DELETE FROM recordes WHERE id=?', (ids['Rapido Um'],))
        with sqlite3.connect(DB) as db:
            user = db.execute('SELECT id FROM usuarios WHERE apelido=?', (PILOT,)).fetchone()[0]
        mine_id = record(user, mine)
        page.evaluate("localStorage.removeItem('autopobre-ghosts-v1')")
        solo(page)
        page.keyboard.press('KeyG')
        wait_js(page, 'interlagos.ghostInfo().enabled', timeout=20000)
        state = info(); report['own_online'] = state
        check('own_online_at_once', not state['open'] and state['online'] and state['online']['id'] == mine_id and state['online']['pilot'] is None and 'sua melhor volta online' in state['status'], state)
        check('no_page_errors', not report['errors'], report['errors'])
        browser.close()
finally:
    for proc in servers:
        proc.terminate()
    (RENDERS / 'fantasma_online.json').write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding='utf-8')
print('verificar_fantasma_online: ok')

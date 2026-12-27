"""An online room's crashes dent in every window (net-cars.js BlowTeller and BlowGate, race-bodywork.js). Two windows of
one browser in a race at Interlagos; both pilots leave their cars standing on the grid (nobody at the keys) and the
check throws them, and one of the host's bots, at the guardrail at a known speed: the car is dented in the window that
drives it and in the other, on the same place and as deep, once a hit; then the guest runs into the host, which each
window works out by itself, and nobody dents twice. With an output folder, each car photographed in both windows.

--servidor: through the room server (wrangler dev of sala-cloudflare on this machine, secrets of this check alone),
else the windows talk by themselves (&local=1).

Usage: verificar_sala_amassados.py [port] [out_dir] [--servidor]   (INTERLAGOS_NODE=node.exe when node is not on the
PATH; INTERLAGOS_WRANGLER=wrangler.js of another copy whose node_modules has it)."""
import atexit, base64, hashlib, hmac, json, os, random, shutil, subprocess, sys, tempfile, threading, time
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_config import browser_args, browser_executable, start_race, wait_js

ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
PORT = ARGS[0] if ARGS else '8799'
OUT = Path(ARGS[1]).resolve() if len(ARGS) > 1 else None
SERVER = '--servidor' in sys.argv
URL = f'http://127.0.0.1:{PORT}/pista_interlagos/teste/?intro=0&cinema=off'
MODE = '&servidor=local' if SERVER else '&local=1'
ROOM = f'lata{random.randrange(10**6)}'
PASS_SECRET, SERVER_KEY, PILOTS_KEY = 'passe-de-teste-dos-amassados', 'anfitriao-dos-amassados', 'pilotos-dos-amassados'
results, errors = {}, []


def check(name, ok, detail=''):
    results[name] = bool(ok); print('PASS' if ok else 'FAIL', name, detail, flush=True)


def b64url(data):
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode()


def room_pass(name, room):
    """A pilot's pass for a room, as the accounts server signs it (sala-cloudflare/src/passe.js)."""
    key = PASS_SECRET.encode(); account = b64url(hmac.new(key, ('conta\ng-' + name).encode(), hashlib.sha256).digest()[:16])
    data = b64url(json.dumps({'v': 1, 'c': account, 'n': name, 's': room, 'e': int(time.time() * 1000) + 300000}).encode())
    return data + '.' + b64url(hmac.new(key, ('sala-passe-v1.' + data).encode(), hashlib.sha256).digest())


def start_server():
    root = Path(__file__).resolve().parents[2] / 'sala-cloudflare'
    node = os.environ.get('INTERLAGOS_NODE') or shutil.which('node'); assert node, 'node not found: set INTERLAGOS_NODE'
    wrangler = os.environ.get('INTERLAGOS_WRANGLER') or str(root / 'node_modules/wrangler/bin/wrangler.js')
    names = {'SALA_PASSE': PASS_SECRET, 'SENHA_ANFITRIAO': SERVER_KEY, 'SENHA_PILOTOS': PILOTS_KEY, 'ORIGENS': f'http://127.0.0.1:{PORT}'}
    process = subprocess.Popen([node, wrangler, 'dev', '--ip', '127.0.0.1', '--port', '8787', '--show-interactive-dev-session=false', '--persist-to', tempfile.mkdtemp(prefix='sala_')] + [x for k, v in names.items() for x in ('--var', f'{k}:{v}')],
                               cwd=root, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8', errors='replace', env={**os.environ, 'WRANGLER_SEND_METRICS': 'false'})
    atexit.register(lambda: process.poll() is None and subprocess.run(['taskkill', '/pid', str(process.pid), '/T', '/F'], capture_output=True) if os.name == 'nt' else process.kill())
    said = []
    for line in process.stdout:
        said.append(line)
        if 'Ready on' in line:
            break
    else:
        raise RuntimeError('wrangler dev: ' + ''.join(said[-12:]))
    threading.Thread(target=lambda: [None for _ in process.stdout], daemon=True).start()


# In the page: carAt(number) is a car's place in the race's list (0 this window's own); hitWall throws a car this window
# drives at the guardrail beside it, `turn` radians off square; lookAt puts the eye on a car's own frame.
PAGE = """()=>{
 window.carAt=n=>interlagosSala.info().number===n?0:interlagosSala.info().cars.findIndex(c=>c.number===n)+1;
 window.hitWall=(n,speed,turn,side=1)=>{const c=interlagos.raceCars()[carAt(n)],p=c.sample(c.x,c.y),along=Math.atan2(p.ty,p.tx),out=Math.atan2(p.ly*side,p.lx*side),h=out-turn*Math.sign(Math.sin(out-along)),d=p.width/2-p.d*side-2.6;
  c.x+=p.lx*side*d;c.y+=p.ly*side*d;c.heading=h;c.surface=c.sample(c.x,c.y);c.index=c.surface.i;c.settle?.();c.vx=Math.cos(h)*speed;c.vy=Math.sin(h)*speed;c.yaw=0;};
 // A car this window drives, at rest `ahead` metres along the track from car `by` (near enough for its close model).
 window.standBy=(n,by,ahead)=>{const c=interlagos.raceCars()[carAt(n)],r=interlagos.raceCars()[carAt(by)],p=r.sample(r.x,r.y),l=Math.hypot(p.tx,p.ty)||1,x=r.x+p.tx/l*ahead,y=r.y+p.ty/l*ahead,q=c.sample(x,y);c.x=x-q.lx*q.d;c.y=y-q.ly*q.d;c.heading=Math.atan2(p.ty,p.tx);c.surface=c.sample(c.x,c.y);c.index=c.surface.i;c.settle?.();c.vx=c.vy=c.yaw=0;};
 // This window's car, faster than car n by `speed` m/s, 6 m behind it.
 window.hitCar=(n,speed)=>{const c=interlagos.raceCars()[0],r=interlagos.raceCars()[carAt(n)],h=r.heading,v=Math.max(0,r.vx*Math.cos(h)+r.vy*Math.sin(h))+speed;c.x=r.x-Math.cos(h)*6;c.y=r.y-Math.sin(h)*6;c.heading=h;c.surface=c.sample(c.x,c.y);c.index=c.surface.i;c.settle?.();c.vx=Math.cos(h)*v;c.vy=Math.sin(h)*v;c.yaw=0;};
 window.lookAt=(e,t,n)=>{const o=interlagos.raceCars()[carAt(n)].pose(),w=v=>[o.x+o.forward[0]*v[0]-o.left[0]*v[2]+o.up[0]*v[1],o.z+o.forward[2]*v[0]-o.left[2]*v[2]+o.up[2]*v[1],-(o.y+o.forward[1]*v[0]-o.left[1]*v[2]+o.up[1]*v[1])];interlagos.peek(w(e),w(t));};
 window.dentsOf=n=>{const d=interlagos.dentInfo(carAt(n));return {dents:d.player,busy:d.busy,drawn:d.drawn};};
}"""
VIEWS = {'esquerda': [[1.6, 1.55, -3.3], [1.5, .5, -.3]], 'direita': [[1.6, 1.55, 3.3], [1.5, .5, .3]], 'atras': [[-4.4, 1.6, -1.6], [-1.6, .55, 0]]}

if SERVER:
    start_server()
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=browser_executable(), args=browser_args())
    context = browser.new_context(viewport={'width': 960, 'height': 600}); opening, pilots = ['Ana'], {}
    context.add_init_script("try{localStorage.setItem('opala99-preferences-v1',JSON.stringify({circuit:'interlagos',immersive:false,laps:3,camera:'chase',timeOfDay:'dia',rain:'seco',graphics:{level:'medio',overrides:{}}}));localStorage.setItem('autopobre-senha-sala'," + json.dumps(SERVER_KEY) + ");}catch{}")
    context.on('page', lambda page: pilots.setdefault(page, opening[0]))

    def give_pass(route):
        room = json.loads(route.request.post_data or '{}').get('sala', '')
        route.fulfill(status=200, content_type='application/json', body=json.dumps({'passe': room_pass(pilots.get(route.request.frame.page, 'Ana'), room), 'validade': 300000}))

    if SERVER:
        context.route('**/api/conta/passe-sala', give_pass)

    def watch(page, name):
        page.set_default_timeout(120000); page.on('pageerror', lambda e: errors.append(f'{name}: {e}'))

    host = context.new_page(); watch(host, 'host')
    host.goto(f'{URL}#desafio={ROOM}{MODE}', wait_until='load')
    wait_js(host, "window.interlagosSala?.info().role==='host'&&window.interlagos&&!document.querySelector('#start').disabled", timeout=60000)
    host.fill('#pilotName', 'Ana'); host.evaluate("()=>localStorage.setItem('autopobre-pilots-v1',JSON.stringify({selected:'Bia',names:['Bia']}))"); opening[0] = 'Bia'
    with context.expect_page() as popup:
        host.evaluate("url=>{window.open(url,'_blank','popup,noopener,width=960,height=600');}", f'{URL}#desafio={ROOM}{MODE}&carro=64')
    guest = popup.value; watch(guest, 'guest'); guest.wait_for_load_state('load')
    if SERVER:
        knock = host.locator('#mpRoom .mp-knocks li', has_text='Bia'); knock.wait_for(state='visible', timeout=60000); knock.get_by_role('button', name='Aceitar').click(timeout=30000)
    wait_js(guest, "window.interlagosSala?.info().number==='64'&&!document.querySelector('#cars').classList.contains('hidden')", timeout=90000)
    guest.click('#carsNext'); wait_js(host, "interlagosSala.info().members.some(m=>m.name==='Bia'&&m.wait)", timeout=20000)
    host.click('#start'); wait_js(host, "!document.querySelector('#cars').classList.contains('hidden')", timeout=20000); host.click('#carsNext'); start_race(host, '#singleRace')
    wait_js(host, "interlagosSala.info().phase==='waiting'&&!document.querySelector('#mpStart').hidden", timeout=240000)
    gid = guest.evaluate('interlagosSala.info().id'); wait_js(host, f"interlagosSala.info().ready.includes({gid!r})", timeout=240000)
    host.click('#mpStart'); windows = {'anfitria': host, 'convidada': guest}
    for page in windows.values():
        wait_js(page, "interlagosSala.info().phase==='racing'&&window.interlagos?.ready&&document.querySelector('#raceCountdown').hidden", timeout=90000); page.evaluate(PAGE)
    mine = host.evaluate('interlagosSala.info().number'); host.wait_for_timeout(1500)

    def both(number, driver, name, views, kinds=('wall', 'post')):
        """Each window's dents of a car once they have settled, and the photos of it in both."""
        host.wait_for_timeout(2600)
        for page in windows.values():
            wait_js(page, 'n=>!dentsOf(n).busy', timeout=30000, arg=number)
        seen = {k: page.evaluate('n=>dentsOf(n)', number) for k, page in windows.items()}; told = {k: [d for d in v['dents'] if d['kind'] in kinds] for k, v in seen.items()}
        for k, v in told.items():
            print('  ', name, k, [[d['kind'], d['speed'], d['most'], d['point']] for d in v], flush=True)
        own, other = told[driver], told['convidada' if driver == 'anfitria' else 'anfitria']
        hard = max(own, key=lambda d: d['speed'], default=None); same = hard and next((d for d in other if abs(d['speed'] - hard['speed']) < .02), None)
        if kinds != ('car',):
            check(f'{name}_dents_in_both_windows', hard and same and hard['most'] > .05 and abs(same['depth'] - hard['depth']) < .03 and max(abs(a - b) for a, b in zip(same['point'], hard['point'])) < .25, [hard, same])
        check(f'{name}_no_more_than_at_home', len(other) <= len(own) + (1 if kinds == ('car',) else 0) and other, [len(own), len(other)])
        shown = seen['convidada' if driver == 'anfitria' else 'anfitria']['drawn']; check(f'{name}_on_the_model_the_other_sees', any(v['parts'] for v in shown), shown)
        if OUT:
            OUT.mkdir(parents=True, exist_ok=True)
            for k, page in windows.items():
                style = page.add_style_tag(content='body>*:not(#view):not(canvas),#view~*{visibility:hidden!important}')
                for view in views:
                    page.evaluate('([v,n])=>lookAt(v[0],v[1],n)', [VIEWS[view], number]); page.wait_for_timeout(500); page.screenshot(path=str(OUT / f'{name}_{view}_{k}.jpg'), type='jpeg', quality=88)
                page.evaluate('interlagos.peek(null)'); style.evaluate('e=>e.remove()')
        return told

    host.evaluate("n=>standBy(n,'64',-9)", mine); host.wait_for_timeout(700)
    guest.evaluate("hitWall('64',15,.45)"); both('64', 'convidada', 'convidada_no_muro', ['esquerda', 'direita'])
    host.evaluate('n=>hitWall(n,15,.45)', mine); both(mine, 'anfitria', 'anfitria_no_muro', ['esquerda', 'direita'])
    # A bot, which the host drives for everybody: the last of the pack still on the straight.
    bot = host.evaluate("interlagosSala.info().cars.filter(c=>!c.remote&&!c.pit).sort((a,b)=>Math.hypot(a.x-interlagos.car.x,a.y-interlagos.car.y)-Math.hypot(b.x-interlagos.car.x,b.y-interlagos.car.y))[0].number")
    host.evaluate('([n,by])=>{standBy(n,by,8);hitWall(n,16,.4);}', [bot, mine]); both(bot, 'anfitria', 'robo_no_muro', ['esquerda', 'direita'])
    # Car against car: each window its own, and nothing told on top of it.
    guest.evaluate('n=>hitCar(n,9)', mine); both(mine, 'anfitria', 'carro_com_carro', ['atras'], ('car',))
    debris = {k: page.evaluate('interlagos.debrisInfo()') for k, page in windows.items()}; check('pieces_fall_in_both', all(d['total'] > 0 for d in debris.values()), debris)
    check('no_page_errors', not errors, errors); browser.close()
failed = [k for k, ok in results.items() if not ok]
print('ALL PASSED' if not failed else 'FAILED: ' + ', '.join(failed)); sys.exit(1 if failed else 0)

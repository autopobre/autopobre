"""The game's look on any circuit, in the same views every time: the before/after photos of a visual change.

Usage: fotografar_visual.py <port> <out_dir> [--circuitos=interlagos,goiania] [--nivel=alto] [--clima=dia/seco]
        [--vistas=grid,volta,capo,perto,tv,cabine] [--pontos=.12,.3,.5,.7,.9] [--tela=1920x1080] [--juntos=2] [--ajustes={"post":"full"}]
clima: time/rain as the settings name them (dia, fim_de_tarde, noite / seco, garoa, chuva...), a comma list for more than one.
Views, one page load per circuit and weather, the interface hidden, on a virtual clock (a frame is 1/60 s of game time
whatever the photo costs), the field and its grid by a fixed seed, so two versions of the game draw the same moment:
- grid: the pack held on the grid, from behind and three quarters;
- volta: the chase camera with the autopilot at each point of the lap (--pontos, fractions of the lap);
- capo: the bonnet at the first point; cabine: the cockpit there;
- --fotos=[{"nome":"torcida","from":[0,1.6,9],"at":[20,6,30],"fov":40}]: any other view from the grid, in metres from the
  car (ahead, up, right), for a look at one thing;
- --calcada=3: the people on a city's sidewalks (city-crowd.js), from the middle of the street, at so many places;
- --par='interlagos.groundInfo(false)|interlagos.groundInfo(true)': every photo again at the same instant with the first
  expression run (and the second one after it): <photo>_par.jpg, one above the other's difference (x4), and in fotos.json how
  many pixels change by more than 10 levels: what a saving costs to the eye;
- perto: the player's car near the lens, wheel height; tv: from beside the road, a long lens.
Circuits run --juntos at a time (one browser each). Output: <circuit>_<weather>_<view>.jpg and folha_<circuit>_<weather>.jpg,
fotos.json (camera, draw calls and triangles per photo, page errors). Not for timing: medir_desempenho.py does that alone.
"""
import json, math, subprocess, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import browser_config  # noqa: E402,F401  headless + in-page pointer lock
from browser_config import browser_executable, browser_args, open_menu, wait_js, start_race  # noqa: E402

FLAGS = {a.split('=')[0]: (a.split('=', 1)[1] if '=' in a else True) for a in sys.argv[1:] if a.startswith('--')}
ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
PORT, OUT = ARGS[0], Path(ARGS[1]).resolve()
OUT.mkdir(parents=True, exist_ok=True)
CIRCUITS = str(FLAGS.get('--circuitos', 'interlagos')).split(',')
LEVEL = str(FLAGS.get('--nivel', 'alto'))
WEATHERS = [w.split('/') for w in str(FLAGS.get('--clima', 'dia/seco')).split(',')]
VIEWS = str(FLAGS.get('--vistas', 'grid,volta,capo,perto,tv,cabine')).split(',')
POINTS = [float(v) for v in str(FLAGS.get('--pontos', '.12,.3,.5,.7,.9')).split(',')]
W, H = (int(v) for v in str(FLAGS.get('--tela', '1920x1080')).split('x'))
TOGETHER = int(FLAGS.get('--juntos', 2))
OWN = json.loads(str(FLAGS.get('--fotos', '[]')))
EXTRA = json.loads(str(FLAGS.get('--ajustes', '{}')))
PAIR = str(FLAGS.get('--par', '')).split('|') if FLAGS.get('--par') else None
SIDEWALK = int(FLAGS.get('--calcada', 0))
HIDE_UI = 'body *{visibility:hidden!important} #view{visibility:visible!important}'
CAMERA = "m=>{const s=document.getElementById('camera');s.value=m;s.dispatchEvent(new Event('change'));return true;}"
CLOCK = """()=>{let t=performance.now(),queue=[];performance.now=()=>t;
 window.requestAnimationFrame=cb=>{queue.push(cb);return queue.length;};
 window.__step=n=>{for(let k=0;k<n;k++){t+=1000/60;const q=queue;queue=[];for(const cb of q)cb(t);}return true;};
 window.__still=n=>{for(let k=0;k<n;k++){t+=.001;const q=queue;queue=[];for(const cb of q)cb(t);}return true;};return true;}"""
SEED = """async s=>{const {RaceField}=await import('./race-field.js');const r=RaceField.prototype.reset;
 RaceField.prototype.reset=function(at,o={}){return r.call(this,at,{...o,seed:o.seed??s});};
 const {ImmersiveMode}=await import('./immersive-mode.js');const info=ImmersiveMode.prototype.info;
 window.__mode=()=>{let m=null;try{ImmersiveMode.prototype.info=function(){m=this;return info.call(this);};interlagos.immersiveInfo();}finally{ImmersiveMode.prototype.info=info;}return m;};return true;}"""
# The car on the racing side of the road at a fraction of the lap, at a speed for the bend there.
PUT = """([f,speed])=>{const c=interlagos.car,a=c.data.samples,i=Math.min(a.length-1,Math.floor(a.length*f));
 interlagos.reposition(i);const p=a[i],h=Math.atan2(p[8],p[7]);c.x=p[1];c.y=p[2];c.heading=h;c.settle?.();c.index=i;
 c.vx=Math.cos(h)*speed;c.vy=Math.sin(h)*speed;c.gear=speed>45?5:speed>30?4:3;c.awaitingStart=false;return true;}"""
# The sidewalk's rows of fans, found by the game's own walk along the lap; a view of some, spread over the lap.
ROWS = """async n=>{const {loadCityMap}=await import('./city-map.js'),{citySpectators}=await import('./city-crowd.js');
 const data=interlagos.car.data;if(!data.scenery?.city)return [];const map=await loadCityMap(data),near=(x,y)=>{let b=null,m=1e9;for(const p of data.samples){const d=(p[1]-x)**2+(p[2]-y)**2;if(d<m){m=d;b=p;}}return b[3];};
 const rows=citySpectators({...data,meta:{...data.meta,roam:null}},{map,ground:near});return Array.from({length:Math.min(n,rows.length)},(_,k)=>{
  const r=rows[Math.floor((k+.5)*rows.length/n)],c=r.corners,x=c.reduce((s,q)=>s+q.x,0)/4,y=c[0].y,z=c.reduce((s,q)=>s+q.z,0)/4,[fx,fz]=r.face;
  return {from:[x+fx*7-fz*4,-(z+fz*7+fx*4),y+1.7],at:[x,-z,y+1],fov:46,world:true};});}"""
INFO = """(()=>{const g=interlagosGraficos.info(),s=interlagos.cameraSnapshot(),r=Object.fromEntries(g.debug.rows);
 return {level:g.level,ratio:g.pixelRatio,mode:interlagos.state.mode,fov:+s.fov.toFixed(1),desenho:r['Desenho']??null};})()"""


def orbit(page, dx, dy=0):
    if not page.evaluate("document.pointerLockElement===document.getElementById('view')"):
        page.mouse.click(W / 2, H / 2)
        wait_js(page, "document.pointerLockElement===document.getElementById('view')", timeout=5000)
        page.wait_for_timeout(200)
    page.evaluate("([x,y])=>{document.dispatchEvent(new MouseEvent('mousemove',{movementX:x,movementY:y,bubbles:true}));return true;}", [dx, dy])


def sheet(files, out, cols=3, width=960):
    from PIL import Image, ImageDraw, ImageFont
    tiles = [Image.open(f).convert('RGB') for f in files]
    if not tiles:
        return
    h = round(width * tiles[0].height / tiles[0].width)
    page = Image.new('RGB', (cols * width, math.ceil(len(tiles) / cols) * (h + 26)), (16, 16, 16)); d = ImageDraw.Draw(page)
    try:
        font = ImageFont.truetype('arialbd.ttf', 18)
    except OSError:
        font = ImageFont.load_default()
    for i, (t, f) in enumerate(zip(tiles, files)):
        x, y = (i % cols) * width, (i // cols) * (h + 26)
        page.paste(t.resize((width, h), Image.LANCZOS), (x, y + 26)); d.text((x + 6, y + 3), Path(f).stem, fill=(255, 220, 0), font=font)
    page.save(out, quality=88)


def pair(path, other):
    """The photo with the saving over the one without it, their difference in the middle, and how much of the picture it is."""
    from PIL import Image, ImageChops
    a, b = Image.open(path).convert('RGB'), Image.open(other).convert('RGB'); a.load(); b.load()
    off = ImageChops.difference(a, b); most = off.convert('L').histogram(); n = sum(most)
    page = Image.new('RGB', (a.width, a.height * 3)); page.paste(a, (0, 0)); page.paste(off.point(lambda v: min(255, v * 4)), (0, a.height)); page.paste(b, (0, a.height * 2))
    page.save(path.with_name(path.stem + '_par.jpg'), quality=90); a.save(path, 'JPEG', quality=94); other.unlink()
    return {'acima_de_10': round(sum(most[11:]) / n, 5), 'acima_de_40': round(sum(most[41:]) / n, 5)}


def shoot(browser, circuit, weather, report):
    tag = f"{circuit}_{'_'.join(weather)}"; files = []
    ctx = browser.new_context(viewport={'width': W, 'height': H}, device_scale_factor=1, reduced_motion='no-preference')
    prefs = {'circuit': circuit, 'immersive': False, 'camera': 'chase', 'debugOverlay': 'full', 'timeOfDay': weather[0], 'rain': weather[1],
             'graphics': {'level': LEVEL, 'overrides': {'dynamicResolution': False, **EXTRA}}}
    ctx.add_init_script('localStorage.setItem("opala99-preferences-v1",JSON.stringify(' + json.dumps(prefs) + '));')
    page = ctx.new_page(); page.set_default_timeout(180000)
    page.on('pageerror', lambda e: report['errors'].append(f'{tag}: {e}'))
    page.on('console', lambda m: report['errors'].append(f'{tag} console: {m.text[:600]}') if m.type == 'error' and not m.text.startswith('Failed to load resource') else None)
    t0 = time.monotonic()
    open_menu(page, f'http://127.0.0.1:{PORT}/pista_interlagos/teste/?circuito={circuit}&intro=0', timeout=180000)
    page.evaluate(SEED, 1)
    if page.is_visible('#pilotName') and not page.input_value('#pilotName'):
        page.fill('#pilotName', 'Piloto foto')
    page.click('#start')
    if page.is_visible('#cars'):
        page.click('#carsNext')
    start_race(page, '#singleRace')
    wait_js(page, 'window.interlagos?.ready&&!interlagos.state.paused', timeout=180000)
    page.evaluate('interlagos.skipIntro?.()')
    page.evaluate('()=>{const m=window.__mode();if(m)m.freeCountdown=1e6;return true;}')   # the field held on the grid
    wait_js(page, '!interlagosGraficos.info().compiling&&!interlagosClima.info().compiling', timeout=120000)
    page.wait_for_timeout(1200)
    page.add_style_tag(content=HIDE_UI); page.evaluate(CLOCK); page.evaluate('interlagosClima.settle()')
    report['load'][tag] = round(time.monotonic() - t0, 1)

    def step(n):
        page.evaluate(f'__step({n})')

    def shot(name):
        path = OUT / f'{tag}_{name}.jpg'; page.screenshot(path=str(path), type='jpeg', quality=94); files.append(path)
        report['shots'][path.name] = page.evaluate(INFO)
        if PAIR:
            page.evaluate('__still(2)'); page.screenshot(path=str(path), type='png')
            page.evaluate(PAIR[0]); page.evaluate('__still(2)'); other = path.with_suffix('.png'); page.screenshot(path=str(other), type='png')
            page.evaluate(PAIR[1]); page.evaluate('__still(1)'); report['shots'][path.name]['par'] = pair(path, other)

    if 'grid' in VIEWS:
        page.evaluate(CAMERA, 'close'); step(50); shot('grid_atras')
        orbit(page, 190, -20); step(20); shot('grid_tres_quartos')
        page.evaluate(CAMERA, 'chase'); step(40); shot('grid_chase')
    if 'perto' in VIEWS:
        for name, pose in (('perto_traseira', {'from': [-4.6, .75, 2.6], 'at': [-.4, .55, 0], 'fov': 42}), ('perto_frente', {'from': [4.8, .8, 2.7], 'at': [.6, .55, 0], 'fov': 42})):
            page.evaluate('p=>interlagosLuz.photo(p)', pose); step(12); shot(name)
        page.evaluate('interlagosLuz.photo(null)')
    for own in OWN:
        page.evaluate('p=>interlagosLuz.photo(p)', {k: v for k, v in own.items() if k != 'nome'}); step(12); shot(own['nome'])
    if SIDEWALK:
        for k, pose in enumerate(page.evaluate(ROWS, SIDEWALK)):
            page.evaluate('p=>interlagosLuz.photo(p)', pose); step(12); shot(f'calcada_{k + 1}')
    if OWN or SIDEWALK:
        page.evaluate('interlagosLuz.photo(null)')
    drive = {'volta', 'capo', 'tv', 'cabine'} & set(VIEWS)
    if drive:
        page.evaluate('()=>{const m=window.__mode();if(m)m.freeCountdown=0;return true;}'); step(30)
        for k, f in enumerate(POINTS):
            page.evaluate(CAMERA, 'chase'); page.evaluate(PUT, [f, 38]); page.evaluate('interlagos.setTour(true)'); step(55)
            if 'volta' in VIEWS:
                shot(f'volta_{round(f * 100):02d}')
            if k == 0:
                if 'capo' in VIEWS:
                    page.evaluate(CAMERA, 'hood'); step(12); shot('capo')
                if 'cabine' in VIEWS:
                    page.evaluate(CAMERA, 'cockpit'); step(20); shot('cabine')
            if k == 1 and 'tv' in VIEWS:
                page.evaluate('p=>interlagosLuz.photo(p)', {'from': [26, 2.2, 9], 'at': [0, .6, 0], 'fov': 16}); step(3); shot('tv')
                page.evaluate('interlagosLuz.photo(null)')
            page.evaluate('interlagos.setTour(false)')
    ctx.close()
    sheet(files, OUT / f'folha_{tag}.jpg')
    print('ok', tag, f"{len(files)} fotos, {time.monotonic() - t0:.0f} s", flush=True)


if len(CIRCUITS) * len(WEATHERS) > 1:
    # One process per circuit and weather, TOGETHER at a time: a circuit's load is most of the wait.
    jobs = [(c, w) for w in WEATHERS for c in CIRCUITS]; running, failed = [], 0
    rest = [a for a in sys.argv[1:] if a.startswith('--') and not a.startswith(('--circuitos', '--clima', '--juntos'))]
    while jobs or running:
        while jobs and len(running) < TOGETHER:
            c, w = jobs.pop(0)
            running.append(subprocess.Popen([sys.executable, __file__, PORT, str(OUT), f'--circuitos={c}', f"--clima={'/'.join(w)}", *rest]))
        for p in [p for p in running if p.poll() is not None]:
            running.remove(p); failed += p.returncode != 0
        time.sleep(.3)
    sys.exit(1 if failed else 0)

from playwright.sync_api import sync_playwright  # noqa: E402
report = {'level': LEVEL, 'load': {}, 'shots': {}, 'errors': []}
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=browser_executable(), headless=True, args=browser_args())
    shoot(browser, CIRCUITS[0], WEATHERS[0], report)
    browser.close()
(OUT / f"fotos_{CIRCUITS[0]}_{'_'.join(WEATHERS[0])}.json").write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding='utf-8')
for e in report['errors'][:6]:
    print('ERRO', e, flush=True)

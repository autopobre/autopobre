"""What a frame costs in the same moments of the same race, on one or more copies of the game: the before/after
measurement of a rendering change (medir_desempenho.py measures the game as played; this one compares like for like).

Usage: medir_vistas.py <port>[,<port>...] [--circuito=interlagos|...|arena] [--nivel=baixo] [--gpu=fraca|placa]
        [--trechos=grid,.12,.5] [--quadros=90] [--voltas=1] [--passes] [--partes] [--clima=dia/seco] [--camera=chase]
        [--tela=1920x1080] [--ajustes={"antialias":0}] [--saida=arquivo.json]
A virtual clock steps the game 1/60 s a frame and a fixed seed sets the field, so frame k shows the same cars in the
same places on every copy. Frames are sent back to back, two in flight, so the video chip runs at its full clock and
nothing waits for the screen: `gpu` is the chip's own time for the frame (EXT_disjoint_timer_query), `cpu` the
processor's (the page's thread), `quadro` the real time between frames (what an unlimited frame rate would show).
Medians over --quadros frames per stretch; --voltas repeats, the copies taking turns (A B A B), against other work on
the machine. --passes: the GPU time by pass (shadow map, mirror, reflection faces, picture, screen passes).
--partes: the GPU time each big part of the scene takes out of the held picture when hidden (perf-probe.js hide).
"""
import json, os, statistics, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
FLAGS = {a.split('=')[0]: (a.split('=', 1)[1] if '=' in a else True) for a in sys.argv[1:] if a.startswith('--')}
GPU = str(FLAGS.get('--gpu', 'fraca'))
if GPU == 'fraca':
    os.environ['INTERLAGOS_LOW_POWER_GPU'] = '1'
import browser_config  # noqa: E402,F401  headless + in-page pointer lock
from browser_config import browser_executable, browser_args, open_menu, wait_js, start_race  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

PORTS = [a for a in sys.argv[1:] if not a.startswith('--')][0].split(',')
CIRCUIT, LEVEL = str(FLAGS.get('--circuito', 'interlagos')), str(FLAGS.get('--nivel', 'baixo'))
STRETCHES = str(FLAGS.get('--trechos', 'grid,.12,.5')).split(',')
FRAMES, ROUNDS = int(FLAGS.get('--quadros', 90)), int(FLAGS.get('--voltas', 1))
WEATHER = str(FLAGS.get('--clima', 'dia/seco')).split('/')
CAMERA = str(FLAGS.get('--camera', 'chase'))
W, H = (int(v) for v in str(FLAGS.get('--tela', '1920x1080')).split('x'))
EXTRA = json.loads(str(FLAGS.get('--ajustes', '{}')))
SETUP = """async s=>{const {RaceField}=await import('./race-field.js');const r=RaceField.prototype.reset;
 RaceField.prototype.reset=function(at,o={}){return r.call(this,at,{...o,seed:o.seed??s});};
 const {ImmersiveMode}=await import('./immersive-mode.js');const info=ImmersiveMode.prototype.info;
 window.__mode=()=>{let m=null;try{ImmersiveMode.prototype.info=function(){m=this;return info.call(this);};interlagos.immersiveInfo();}finally{ImmersiveMode.prototype.info=info;}return m;};
 const THREE=await import('three'),before=THREE.Object3D.prototype.onBeforeRender;
 THREE.Object3D.prototype.onBeforeRender=function(renderer){window.__renderer=renderer;};return true;}"""
CLOCK = """()=>{const real=performance.now.bind(performance);let t=real(),queue=[];performance.now=()=>t;
 window.requestAnimationFrame=cb=>{queue.push(cb);return queue.length;};
 window.__step=n=>{for(let k=0;k<n;k++){t+=1000/60;const q=queue;queue=[];for(const cb of q)cb(t);}return true;};
 const gl=document.getElementById('view').getContext('webgl2'),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
 const channel=new MessageChannel(),turn=()=>new Promise(done=>{channel.port1.onmessage=done;channel.port2.postMessage(0);});
 // Total GPU time of each frame, or (passes) each render's apart: a query cannot hold another.
 window.__bench=async(frames,passes)=>{
  const r=window.__renderer,cpu=[],real_=[],fences=[],queries=[];let open=null;
  const begin=key=>{const q=gl.createQuery();gl.beginQuery(ext.TIME_ELAPSED_EXT,q);open=q;queries.push([key,q,frame]);},end=()=>{if(open)gl.endQuery(ext.TIME_ELAPSED_EXT);open=null;};
  let frame=0,render,shadow;const stack=[];
  if(passes){
   const label=(scene,camera)=>{const target=r.getRenderTarget(),size=target?`${target.width}x${target.height}`:'tela';if(camera.isOrthographicCamera&&!scene.onBeforeRender.length&&scene.children.length<4)return 'passe '+(scene.children[0]?.material?.name||'')+' '+size;return target?.isWebGLCubeRenderTarget?'reflexo '+size:target?.isMainView||!target?'CENA '+size:'alvo '+size;};
   render=r.render;shadow=r.shadowMap.render;
   r.render=function(scene,camera){end();stack.push(label(scene,camera));begin(stack.at(-1));try{return render.apply(this,arguments);}finally{end();stack.pop();if(stack.length)begin(stack.at(-1));}};
   r.shadowMap.render=function(lights){if(!lights.length)return shadow.apply(this,arguments);end();begin('sombra do sol');try{return shadow.apply(this,arguments);}finally{end();if(stack.length)begin(stack.at(-1));}};
  }
  let last=real();const pause=async()=>{while(fences.length>1){const f=fences[0],s=gl.clientWaitSync(f,gl.SYNC_FLUSH_COMMANDS_BIT,0);if(s===gl.TIMEOUT_EXPIRED){await turn();continue;}gl.deleteSync(f);fences.shift();}};
  for(;frame<frames;frame++){
   await pause();await turn();const a=real();if(!passes)begin('quadro');window.__step(1);if(!passes)end();const b=real();cpu.push(b-a);
   fences.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0));gl.flush();real_.push(b-last);last=b;
  }
  if(passes){r.render=render;r.shadowMap.render=shadow;}
  const by={};for(const [key,q,k] of queries){while(!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))await turn();const ms=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;(by[key]??=new Array(frames).fill(0))[k]+=ms;gl.deleteQuery(q);}
  const mid=a=>{const s=[...a].sort((x,y)=>x-y);return s[s.length>>1];},p95=a=>{const s=[...a].sort((x,y)=>x-y);return s[Math.floor(s.length*.95)];},r2=v=>+v.toFixed(2);
  // A pass that does not run every frame (a mirror drawn every third) counts by its mean.
  const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
  return {gpu:passes?null:r2(mid(by.quadro)),gpuP95:passes?null:r2(p95(by.quadro)),cpu:r2(mid(cpu)),cpuP95:r2(p95(cpu)),quadro:r2(mid(real_.slice(2))),passes:passes?Object.fromEntries(Object.entries(by).map(([k,a])=>[k,r2(a.some(v=>!v)?mean(a):mid(a))]).sort((a,b)=>b[1]-a[1])):undefined};
 };
 return !!ext;}"""
PUT = """([f,speed])=>{const c=interlagos.car,a=c.data.samples,i=Math.min(a.length-1,Math.floor(a.length*f));
 interlagos.reposition(i);const p=a[i],h=Math.atan2(p[8],p[7]);c.x=p[1];c.y=p[2];c.heading=h;c.settle?.();c.index=i;
 c.vx=Math.cos(h)*speed;c.vy=Math.sin(h)*speed;c.gear=speed>45?5:speed>30?4:3;c.awaitingStart=false;return true;}"""
COST = """async()=>{const job=interlagosGraficos.cost(6);for(let k=0;k<8;k++)__step(1);const c=await job;let calls=0,tris=0;for(const p of Object.values(c.passes)){calls+=p.calls;tris+=p.triangles;}
 return {calls:Math.round(calls),tris:Math.round(tris/1000),passes:c.passes,parts:Object.fromEntries(Object.entries(c.parts).slice(0,30))};}"""


def open_game(browser, port):
    ctx = browser.new_context(viewport={'width': W, 'height': H}, device_scale_factor=1, reduced_motion='no-preference')
    arena = CIRCUIT == 'arena'
    prefs = {'circuit': 'interlagos' if arena else CIRCUIT, 'immersive': False, 'camera': CAMERA, 'laps': 3, 'debugOverlay': 'off', 'timeOfDay': WEATHER[0], 'rain': WEATHER[1],
             'graphics': {'level': LEVEL, 'overrides': {'dynamicResolution': False, 'fpsLimit': 0, **EXTRA}}}
    ctx.add_init_script('localStorage.setItem("opala99-preferences-v1",JSON.stringify(' + json.dumps(prefs) + '));')
    page = ctx.new_page(); page.set_default_timeout(240000); errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:300]) if m.type == 'error' and not m.text.startswith('Failed to load resource') else None)
    open_menu(page, f'http://127.0.0.1:{port}/pista_interlagos/teste/?intro=0' + ('' if arena else f'&circuito={CIRCUIT}'), timeout=240000)
    page.evaluate(SETUP, 1)
    if page.is_visible('#pilotName') and not page.input_value('#pilotName'):
        page.fill('#pilotName', 'Piloto medida')
    page.click('#driftStart' if arena else '#start')
    page.wait_for_timeout(300)
    if page.is_visible('#cars'):
        page.click('#carsNext')
    if arena:
        wait_js(page, "interlagos.ready&&interlagos.circuit==='arena'&&interlagos.arenaInfo()&&document.querySelector('#menu').classList.contains('hidden')", 240000)
    else:
        start_race(page, '#singleRace')
        wait_js(page, 'window.interlagos?.ready&&!interlagos.state.paused', timeout=240000)
        page.evaluate('interlagos.skipIntro?.()')
        page.evaluate('()=>{const m=window.__mode();if(m)m.freeCountdown=1e6;return true;}')
    # (before 12-26 the arena, with no lake, had no graphics info to give: a longer wait there)
    wait_js(page, '(()=>{try{return !interlagosGraficos.info().compiling&&!interlagosClima.info().compiling;}catch{return true;}})()', timeout=120000)
    page.wait_for_timeout(8000 if arena else 1500)
    if not page.evaluate(CLOCK):
        raise SystemExit('this browser has no GPU timer')
    return ctx, page, errors


def stretch(page, name):
    """Puts the race at the stretch (the pack on the grid, or a fraction of the lap at speed) and warms it up."""
    if name == 'grid':
        page.evaluate('__step(40)'); return
    if CIRCUIT == 'arena':
        page.evaluate("()=>{document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyT',key:'t',bubbles:true}));return true;}")
        page.evaluate('__step(120)'); return
    page.evaluate('()=>{const m=window.__mode();if(m)m.freeCountdown=0;return true;}'); page.evaluate('__step(30)')
    page.evaluate(PUT, [float(name), 38]); page.evaluate('interlagos.setTour(true)'); page.evaluate('__step(45)')


def main():
    results = []
    with sync_playwright() as p:
        for turn in range(ROUNDS):
            for port in PORTS if turn % 2 == 0 else PORTS[::-1]:
                browser = p.chromium.launch(executable_path=browser_executable(), headless=True, args=browser_args() + ['--disable-gpu-vsync', '--disable-frame-rate-limit'])
                t0 = time.monotonic(); ctx, page, errors = open_game(browser, port)
                load = round(time.monotonic() - t0, 1)
                info = page.evaluate("(()=>{try{const i=interlagosGraficos.info();return {ratio:i.pixelRatio,device:i.device.renderer,film:i.cinematic};}catch{return {ratio:null,device:'',film:null};}})()")
                if turn == 0:
                    print(f"{port} {CIRCUIT} {LEVEL} {GPU}: carga {load} s, {info['ratio']}x, {info['device'][:60]}", flush=True)
                for name in STRETCHES:
                    stretch(page, name)
                    row = {'port': port, 'turn': turn, 'circuit': CIRCUIT, 'level': LEVEL, 'gpuKind': GPU, 'stretch': name, 'ratio': info['ratio'], **page.evaluate('n=>__bench(n,false)', FRAMES)}
                    if turn == 0:
                        c = page.evaluate(COST); row.update(calls=c['calls'], tris=c['tris'], drawPasses=c['passes'], drawParts=c['parts'])
                    if FLAGS.get('--passes'):
                        row['gpuPasses'] = page.evaluate('n=>__bench(n,true)', max(24, FRAMES // 2))['passes']
                    if FLAGS.get('--partes'):
                        # The picture held (the race paused), each big part hidden in turn against the whole before and after it.
                        page.keyboard.press('KeyP'); page.evaluate('__step(4)')
                        n = max(16, FRAMES // 4); whole = page.evaluate('n=>__bench(n,false)', n)['gpu']; parts = {}
                        for part in list(row.get('drawParts') or page.evaluate(COST)['parts'])[:26]:
                            page.evaluate('p=>{interlagosGraficos.hide([p],true);__step(1);return true;}', part)
                            without = page.evaluate('n=>__bench(n,false)', n)['gpu']
                            page.evaluate('p=>{interlagosGraficos.hide([p],false);__step(1);return true;}', part)
                            again = page.evaluate('n=>__bench(n,false)', n)['gpu']
                            parts[part] = round((whole + again) / 2 - without, 2); whole = again
                        row['gpuParts'] = dict(sorted(parts.items(), key=lambda kv: -kv[1])); row['gpuHeld'] = whole
                        page.keyboard.press('KeyP'); page.evaluate('__step(4)')
                    results.append(row)
                    print(f"  {port} volta {turn + 1} {name:5} gpu {row['gpu']:6} (p95 {row['gpuP95']}) cpu {row['cpu']:5} (p95 {row['cpuP95']}) quadro {row['quadro']:6}" + (f" · {row['calls']} chamadas {row['tris']} mil tri" if 'calls' in row else ''), flush=True)
                    if 'gpuPasses' in row:
                        print('     passes', json.dumps(row['gpuPasses'], ensure_ascii=False), flush=True)
                    if 'gpuParts' in row:
                        print('     partes', json.dumps(row['gpuParts'], ensure_ascii=False), flush=True)
                if errors:
                    print('   ERROS', errors[:3], flush=True)
                browser.close()
    if len(PORTS) > 1 or ROUNDS > 1:
        print(f"\n{'trecho':6} " + ' '.join(f'{port:>26}' for port in PORTS))
        for name in STRETCHES:
            cells = []
            for port in PORTS:
                rows = [r for r in results if r['port'] == port and r['stretch'] == name]
                cells.append('gpu {:6.2f} cpu {:5.2f} q {:6.2f}'.format(*(statistics.median(r[k] for r in rows) for k in ('gpu', 'cpu', 'quadro'))))
            print(f'{name:6} ' + ' '.join(cells))
    if FLAGS.get('--saida'):
        Path(str(FLAGS['--saida'])).write_text(json.dumps(results, indent=1, ensure_ascii=False), encoding='utf-8')


if __name__ == '__main__':
    main()

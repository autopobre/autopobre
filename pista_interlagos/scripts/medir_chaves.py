"""What one thing costs the video chip, measured inside a single held picture: each switch is thrown on and off in turn,
many times over, so the machine's other work falls on both sides alike (medir_vistas.py compares whole copies of the game;
on a busy PC its by-part numbers move by a millisecond, these by a tenth or two).

Usage: medir_chaves.py <port> [--trechos=.12,.5] [--rodadas=7] [--quadros=14] [--partes=8] [--saida=arquivo.json]
        [--chaves={"chao":["interlagos.groundInfo(false)","interlagos.groundInfo(true)"]}]
        and medir_vistas.py's --circuito --nivel --gpu --clima --camera --tela --ajustes
Each switch: [expression without it, expression with it, (expression that puts all back, else the second)]; the figure is with minus without, in rulers (see regua) and ms: the median over the
rounds, and the middle half of them. Always measured:
- pixels: the picture with every pixel against the same draws cut to one pixel (what is left is the triangles' cost);
- sombreado: the materials against one flat colour on everything (what is left is triangles and filling);
- regua: a fixed drawing of its own (arithmetic, texture reads and triangles), timed after every stretch: how fast the chip
  runs at that moment, for its clock follows the machine's other work (the same frame took 10 or 17 ms). `quadro na regua`
  is the frame against it, the figure to set two copies of the game side by side with (one page after the other);
- mirror and screen passes apart, by medir_vistas.py --passes, at the end.
--partes=8: also the eight parts of the scene with the most triangles, hidden in turn (perf-probe.js hide).
--objeto=Carro_em_lote:12: also the twelve heaviest pieces of the object of that name, each left out in turn.
--cores=Asfalto,Terreno,Pintura_preta: each material whose name starts so in one flat colour (what its shading costs).
--filtro=1,2,4: every texture's anisotropic filter held to so many samples, against the game's own.
--corte: everything with the picture cut to one pixel: what each switch costs in triangles alone.
"""
import json, statistics, sys
from pathlib import Path
import medir_vistas as mv
from medir_vistas import FLAGS, STRETCHES, LEVEL, GPU, CIRCUIT, COST, browser_args, browser_executable, open_game, stretch, sync_playwright

PORT = mv.PORTS[0]
OBJECT, CUT = str(FLAGS['--objeto']).split(':') if FLAGS.get('--objeto') else None, bool(FLAGS.get('--corte'))
ROUNDS, FRAMES, PARTS = int(FLAGS.get('--rodadas', 7)), int(FLAGS.get('--quadros', 14)), int(FLAGS.get('--partes', 0) or 0)
# The big picture's own render (not a mirror's, a screen pass's or a small scene's): cut to a pixel, or in one flat colour.
HOOK = """async()=>{const THREE=await import('three'),r=window.__renderer,render=r.render,flat=new THREE.MeshBasicMaterial({color:0x808080});window.__cut=window.__flat=false;
 r.render=function(scene,camera){const t=r.getRenderTarget(),big=camera.isPerspectiveCamera&&scene.children.length>20&&(!t||t.width>=r.domElement.width*.4);
  if(big)window.__scene=scene;if(!big||!(window.__cut||window.__flat))return render.apply(this,arguments);
  const old=scene.overrideMaterial;if(window.__flat)scene.overrideMaterial=flat;
  if(window.__cut){if(t){t.scissor.set(0,0,1,1);t.scissorTest=true;r.setRenderTarget(t);}else{r.setScissor(0,0,1,1);r.setScissorTest(true);}}
  try{return render.apply(this,arguments);}finally{scene.overrideMaterial=old;if(window.__cut){if(t){t.scissorTest=false;t.scissor.set(0,0,t.width,t.height);r.setRenderTarget(t);}else r.setScissorTest(false);}}};
 // The ruler: three layers of a costly full-screen shader over noise, and 200 thousand small triangles, into a target of its own.
 const S=new THREE.Scene(),cam=new THREE.OrthographicCamera(-1,1,1,-1,0,1),out=new THREE.WebGLRenderTarget(960,540),noise=new Uint8Array(512*512*4);let s=7;for(let i=0;i<noise.length;i++)noise[i]=s=(s*73+41)&255;
 const map=new THREE.DataTexture(noise,512,512);map.wrapS=map.wrapT=THREE.RepeatWrapping;map.magFilter=map.minFilter=THREE.LinearFilter;map.needsUpdate=true;
 const m=new THREE.ShaderMaterial({uniforms:{map:{value:map}},depthTest:false,depthWrite:false,vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'uniform sampler2D map;varying vec2 u;void main(){vec4 c=vec4(0.);for(int i=0;i<6;i++){vec4 t=texture2D(map,u*(1.7+float(i))+c.xy*.03);c=c*.6+sqrt(t*t+c*.3)*inversesqrt(1.+dot(t,t));}gl_FragColor=c;}'});
 for(let k=0;k<3;k++){const q=new THREE.Mesh(new THREE.PlaneGeometry(2,2),m);q.frustumCulled=false;q.renderOrder=k;S.add(q);}
 const grid=new THREE.Mesh(new THREE.PlaneGeometry(1.6,1.6,316,316),m);grid.frustumCulled=false;grid.renderOrder=4;S.add(grid);
 window.__ruler=async n=>{const gl=r.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2'),q=[];for(let k=0;k<n;k++){const was=r.getRenderTarget(),a=gl.createQuery();r.setRenderTarget(out);gl.beginQuery(ext.TIME_ELAPSED_EXT,a);render.call(r,S,cam);gl.endQuery(ext.TIME_ELAPSED_EXT);r.setRenderTarget(was);q.push(a);gl.flush();}
  const ms=[];for(const a of q){while(!gl.getQueryParameter(a,gl.QUERY_RESULT_AVAILABLE))await new Promise(f=>{const c=new MessageChannel();c.port1.onmessage=f;c.port2.postMessage(0);});ms.push(gl.getQueryParameter(a,gl.QUERY_RESULT)/1e6);gl.deleteQuery(a);}return ms.sort((a,b)=>a-b)[n>>1];};
 const painted=new Map();window.__paint=(name,on)=>{if(on){for(const [o,m] of painted)o.material=m;painted.clear();return;}
  window.__scene.traverse(o=>{if(o.isMesh&&!Array.isArray(o.material)&&o.material.name.startsWith(name)){painted.set(o,o.material);const c=flat.clone();c.side=o.material.side;c.transparent=o.material.transparent;c.depthWrite=o.material.depthWrite;o.material=c;}});};
 const seen=new Map();window.__filter=most=>{const gl=r.getContext(),ext=gl.getExtension('EXT_texture_filter_anisotropic');if(!seen.size){const add=t=>{if(!t?.isTexture)return;const h=r.properties.get(t).__webglTexture;if(h)seen.set(t,[h,t.isDataArrayTexture||t.isCompressedArrayTexture?gl.TEXTURE_2D_ARRAY:t.isCubeTexture?gl.TEXTURE_CUBE_MAP:gl.TEXTURE_2D]);};
   window.__scene.traverse(o=>{for(const m of [o.material].flat()){if(!m)continue;for(const k in m)add(m[k]);for(const u of Object.values(r.properties.get(m).uniforms??{}))add(u?.value);}});}
  for(const [t,[h,kind]] of seen)if((t.anisotropy??1)>1){r.state.bindTexture(kind,h);gl.texParameterf(kind,ext.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(t.anisotropy,most));}return [...seen.keys()].filter(t=>t.anisotropy>1).map(t=>t.anisotropy);};
 window.__piece=(name,k,on)=>{const o=window.__scene.getObjectByName(name).children[k];o.userData.mask??=o.layers.mask;o.layers.mask=on?o.userData.mask:0;};
 window.__pieces=name=>window.__scene.getObjectByName(name).children.map((o,k)=>[k,o.visible?Math.round(Math.min(o.geometry?.index?.count??o.geometry?.attributes.position.count??0,o.geometry?.drawRange.count??0)/3):0,`${o.name||o.type} ${[o.material].flat().map(m=>`${m?.name}/${m?.type?.replace('Mesh','').replace('Material','')}${m?.transparent?'/transp':''}`).slice(0,2).join('+')}`]).sort((a,b)=>b[1]-a[1]);
 return true;}"""
WHOLE = ('pixels', 'sombreado')   # (their second side is the picture as the game draws it)
RUN = "([code])=>{(0,eval)(code);__step(2);return true;}"


def main():
    switches = {'pixels': ['window.__cut=true', 'window.__cut=false'], 'sombreado': ['window.__flat=true', 'window.__flat=false'], **json.loads(str(FLAGS.get('--chaves', '{}')))}
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=browser_executable(), headless=True, args=browser_args() + ['--disable-gpu-vsync', '--disable-frame-rate-limit'])
        ctx, page, errors = open_game(browser, PORT); page.evaluate(HOOK)
        for name in STRETCHES:
            stretch(page, name); cost = page.evaluate(COST); keys = dict(switches)
            for part in sorted(cost['parts'], key=lambda k: -cost['parts'][k]['triangles'])[:PARTS]:
                q = json.dumps(part); keys[f"parte {part} ({cost['parts'][part]['triangles'] // 1000} mil)"] = [f'interlagosGraficos.hide([{q}],true)', f'interlagosGraficos.hide([{q}],false)']
            page.keyboard.press('KeyP'); page.evaluate('__step(6)')
            if OBJECT:
                for k, tris, label in page.evaluate('n=>__pieces(n)', OBJECT[0])[:int(OBJECT[1])]:
                    keys[f'{label[:52]} ({tris / 1000:.1f} mil)'] = [f"__piece('{OBJECT[0]}',{k},false)", f"__piece('{OBJECT[0]}',{k},true)"]
            for part in [x for x in str(FLAGS.get('--cores', '')).split(',') if x]:
                keys[f'cor lisa em {part}'] = [f"__paint('{part}',false)", f"__paint('{part}',true)"]
            for n in [x for x in str(FLAGS.get('--filtro', '')).split(',') if x]:
                keys[f'filtro do jogo e nao {n}x'] = [f'__filter({n})', '__filter(16)']
            if CUT:
                page.evaluate('()=>{window.__cut=true;return true;}'); keys = {k: v for k, v in keys.items() if k not in ('pixels', 'sombreado')}
            for off, on, *back in keys.values():   # (every program built before the clock counts)
                page.evaluate(RUN, [off]); page.evaluate('__step(3)'); page.evaluate(RUN, [on]); page.evaluate(RUN, [(back or [on])[0]])
            page.evaluate('n=>__bench(n,false)', 30)
            whole, ruled, rulers, gain = [], [], [], {k: [] for k in keys}
            for turn in range(ROUNDS):
                for k, (off, on, *back) in keys.items():
                    sides = {}
                    for side in ((off, 0), (on, 1)) if turn % 2 else ((on, 1), (off, 0)):
                        page.evaluate(RUN, [side[0]]); sides[side[1]] = page.evaluate('n=>__bench(n,false)', FRAMES)['gpu']
                    page.evaluate(RUN, [(back or [on])[0]]); ruler = page.evaluate('__ruler(5)'); rulers.append(ruler); gain[k].append((sides[1] - sides[0]) / ruler)
                    if k in WHOLE:
                        whole.append(sides[1]); ruled.append(sides[1] / ruler)
            row = {'port': PORT, 'circuit': CIRCUIT, 'level': LEVEL, 'gpuKind': GPU, 'stretch': name, 'calls': cost['calls'], 'tris': cost['tris'], 'gpu': statistics.median(whole or [0]), 'regua': statistics.median(rulers), 'ruled': statistics.median(ruled or [0]), 'passes': page.evaluate('n=>__bench(n,true)', 40)['passes'], 'costs': {}}
            print(f"{PORT} {CIRCUIT} {LEVEL} {GPU} {name}: quadro {row['gpu']:.2f} ms, régua {row['regua']:.2f} ms, quadro na régua {row['ruled']:.2f}; {cost['calls']} chamadas, {cost['tris']} mil tri; passes {json.dumps(row['passes'], ensure_ascii=False)}", flush=True)
            for k, v in gain.items():
                q = statistics.quantiles(v, n=4) if len(v) > 1 else [v[0]] * 3
                row['costs'][k] = [round(x, 3) for x in (statistics.median(v), q[0], q[2])]; print(f"   {k:44} {row['costs'][k][0]:6.2f}   ({q[0]:.2f} a {q[2]:.2f}) réguas   {row['costs'][k][0] * row['regua']:6.2f} ms", flush=True)
            results.append(row); page.keyboard.press('KeyP'); page.evaluate('__step(4)')
        if errors:
            print('ERROS', errors[:3], flush=True)
        browser.close()
    if FLAGS.get('--saida'):
        Path(str(FLAGS['--saida'])).write_text(json.dumps(results, indent=1, ensure_ascii=False), encoding='utf-8')


if __name__ == '__main__':
    main()

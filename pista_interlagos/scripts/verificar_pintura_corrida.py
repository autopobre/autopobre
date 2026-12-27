"""The paint changed (V) with the race under way: the car drawn is the new one, whole, its wheels on it.
At Baixo and Médio the player's car is drawn joined (car-batch.js); that picture once kept the old model, whose wheels
stood on the road where the key was pressed while the car drove on in the old paint.

Usage: verificar_pintura_corrida.py [port] [out_dir]"""
import json, sys
from pathlib import Path
import browser_config as bc
from browser_config import browser_args, browser_executable, choose_race, open_menu, race_options, enter_track, wait_js, wait_race_start
from playwright.sync_api import sync_playwright

PORT = sys.argv[1] if len(sys.argv) > 1 else None
URL = bc.GAME_URL.replace(':8799', ':' + PORT) if PORT else bc.GAME_URL
OUT = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else None
PREFS = {'timeOfDay': 'dia', 'rain': 'seco', 'circuit': 'interlagos', 'immersive': False, 'camera': 'chase', 'graphics': {'level': 'medio', 'overrides': {}}}
results, errors = {}, []


def check(name, ok, detail=''):
    results[name] = bool(ok); print('PASS' if ok else 'FAIL', name, '' if ok else detail, flush=True)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=browser_executable(), args=browser_args())
    page = browser.new_page(viewport={'width': 1280, 'height': 720}); page.set_default_timeout(90000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script('if(!localStorage.getItem("opala99-preferences-v1"))localStorage.setItem("opala99-preferences-v1",JSON.stringify(' + json.dumps(PREFS) + '));')
    open_menu(page, URL + '?circuito=interlagos&intro=0')
    race_options(page, camera='chase'); enter_track(page, 'Piloto pintura'); wait_race_start(page)
    wait_js(page, '!interlagosGraficos.info().compiling')
    info = lambda: page.evaluate('({...interlagos.batchInfo(),livery:interlagos.state.livery})')
    first = info(); check('joined_car_whole', first['built'] and 0 < first['reach'] < 4, first)
    for k in (1, 2):
        page.evaluate('interlagos.setTour(false)'); page.keyboard.press('KeyV')
        wait_js(page, f"interlagos.state.livery==='{'seiva_danilo' if k == 1 else 'assinaturas_omp'}'&&!document.querySelector('#skinButton').disabled")
        page.evaluate('interlagos.setTour(true)'); page.evaluate('window.__from=[interlagos.car.x,interlagos.car.y]')
        page.wait_for_timeout(2200)   # (joined again at most every two seconds; then well away from where the key was pressed)
        wait_js(page, 'Math.hypot(interlagos.car.x-__from[0],interlagos.car.y-__from[1])>12', timeout=30000)
        now = info(); check(f'paint_{k}_joined_again', now['built'] and now['builds'] > first['builds'], now)
        check(f'paint_{k}_wheels_on_the_car', 0 < now['reach'] < 4, now)
        if OUT:
            OUT.mkdir(parents=True, exist_ok=True); page.screenshot(path=str(OUT / f'pintura_{k}.jpg'), type='jpeg', quality=90)
        first = now
    check('no_page_errors', not errors, errors); browser.close()
failed = [k for k, ok in results.items() if not ok]
print('ALL PASSED' if not failed else 'FAILED: ' + ', '.join(failed)); sys.exit(1 if failed else 0)

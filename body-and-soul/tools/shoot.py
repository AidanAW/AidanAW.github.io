"""Turns the drawings from art.js into files in img/. Needs playwright, Pillow and Chrome."""
import io, json, pathlib, sys
from PIL import Image
from playwright.sync_api import sync_playwright
out = pathlib.Path(__file__).resolve().parent.parent / 'img'; out.mkdir(exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg = b.new_page()
    for name, a in json.load(open(sys.argv[1])).items():
        pg.set_viewport_size(dict(width=a[1], height=a[2])); pg.set_content('<body style="margin:0">' + a[0])
        im = Image.open(io.BytesIO(pg.screenshot(omit_background=len(a) > 3)))
        if name.endswith('.jpg'): im.convert('RGB').save(out / name, quality=80)
        else: im.save(out / name, quality=86, alpha_quality=90, method=6)
    b.close()

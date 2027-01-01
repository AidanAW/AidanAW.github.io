"""Packs the game into one page with only the practice patents and no Firebase. Run: python3 tools/build_practice.py OUT.html"""
import base64, json, pathlib, re, sys
r = pathlib.Path(__file__).resolve().parent.parent; rd = lambda p: (r / p).read_text()
css = re.sub(r'url\((fonts/[^)]+)\)', lambda m: 'url(data:font/woff2;base64,' + base64.b64encode((r / m[1]).read_bytes()).decode() + ')', rd('style.css'))
d = json.loads(rd('tools/deck-SPOILERS.json')); d['deck'] = []
js = 'window.PATENTS=' + json.dumps(base64.b64encode(json.dumps(d).encode()).decode()) + ';\n' + ''.join(rd('js/' + f) for f in ('rules.js', 'bots.js', 'app.js'))
h = rd('index.html'); h = h.replace('<link rel="stylesheet" href="style.css">', '<style>' + css + '</style>')
h = h.replace('</title>', '</title>\n<meta name="claude:search" content="Practice version of Patently False, a bluffing game about dating real patents. You play four rounds against two computer opponents, claiming how closely you can date each patent or calling a bluff. Styled as an old patent sheet with a red stamp. Similar to Hitster and liar\'s dice.">', 1)
a = h.index('<script src="js/deck.js">'); h = h[:a] + '<script>\n' + js + '</script>\n</body>\n</html>\n'
pathlib.Path(sys.argv[1]).write_text(h)

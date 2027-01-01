"""Build a separate GitHub Pages tree from a clean checkout of test."""
from pathlib import Path
import subprocess, sys, shutil, json
def git(*args):
 return subprocess.check_output(['git',*args],text=True).strip()
if git('branch','--show-current') != 'test' or git('status','--porcelain'):
 sys.exit('Build only from a clean test branch')
out=Path(sys.argv[1]).resolve()
out.mkdir(exist_ok=True)
if any(out.iterdir()): sys.exit('Choose an empty build directory')
version=git('rev-parse','--short','HEAD')
for file in git('ls-files','index.html','app.html','sw.js','css','js','data','assets','icon.svg','manifest.webmanifest','.nojekyll','previews').splitlines():
 src=Path(file)
 dest=out/file
 dest.parent.mkdir(exist_ok=True,parents=True)
 if src.suffix not in ('.html','.js','.webmanifest'):
  shutil.copyfile(src,dest)
  continue
 s=src.read_text()
 for k,v in [('athan.','athan-test.'),('athan-db','athan-test-db'),('athan_masjid','athan_test_masjid'),('athan-shell-v','athan-test-shell-v')]:
  s=s.replace(k,v)
 if file=='index.html':
  s=s[:s.index('      // The one usage')]+s[s.index('      // Normal load:'):]
  s=s[:s.index('      // ...and record')]+s[s.index('    })();'):]
 if file=='js/app.js':
  s=s.replace('function pingMasjid(id) {','function pingMasjid(id) { return;')
  s=s.replace('silent:    [false','silent:    [true')
 if file=='app.html':
  s=s.replace('<header class="top">',f'''<div style="text-align:center;font-size:.85em;padding:.3em;color:var(--text2)">TEST · {version} · <a target="_top" href="./">Classic</a> · <a target="_top" href="./?palette=stone">Classic + Stone</a> · <a target="_top" href="./previews/distance.html">Distance</a> · <a target="_top" href="./previews/">XL</a> · Sample layouts</div>
  <header class="top">''')
 if file=='sw.js':
  s=s.replace("new URL(req.url).origin !== self.location.origin","!req.url.startsWith(self.registration.scope)")
  s=s.replace("return caches.match(req.url.split('?')[0]).then(function (r) { return r || caches.match('index.html'); });","return caches.open(CACHE).then(function(c){ return c.match(req.url.split('?')[0]).then(function(r){ return r || c.match('index.html'); }); });")
 if file=='manifest.webmanifest':
  data=json.loads(s)
  data.update(name='Athan Display Test',short_name='Athan Test',scope='./',id='./')
  s=json.dumps(data,indent=2)
 if file.endswith('.html'):
  s=s.replace('<title>','<meta name="robots" content="noindex"><title>TEST · ')
 dest.write_text(s)
assert 'athan-test.settings.v1' in (out/'js/app.js').read_text()
assert 'athan-test-db' in (out/'js/audio-store.js').read_text()
assert 'athan-test-shell-v' in (out/'sw.js').read_text()
(out/'build.txt').write_text(git('rev-parse','HEAD')+'\n')

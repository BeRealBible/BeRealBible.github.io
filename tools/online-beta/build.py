"""Rebuild /beta from an exact production Git revision. No credentials, hosting or push."""
from pathlib import Path
from urllib.parse import urlsplit
import argparse,hashlib,io,json,re,subprocess,tempfile
from html import unescape
HERE=Path(__file__).resolve().parent
ap=argparse.ArgumentParser();ap.add_argument('--repo',required=True,type=Path);ap.add_argument('--base',required=True);ap.add_argument('--out',required=True,type=Path);args=ap.parse_args()
repo=args.repo.resolve();out=args.out.resolve()
if out==repo or out.name not in {'beta','publish'}:raise ValueError('Use a dedicated output directory named beta or publish')
def git(*a):return subprocess.check_output(['git','-C',str(repo),*a])
rev=git('rev-parse','--verify',args.base+'^{commit}').decode().strip()
def source(name):return git('show',rev+':'+name)
def hash(b):return hashlib.sha256(b).hexdigest()
def put(name,b):
    f=(out/name).resolve()
    if not f.is_relative_to(out) or f.is_symlink():raise ValueError(name)
    f.parent.mkdir(parents=True,exist_ok=True);f.write_bytes(b)
html=source('index.html').decode('utf8')
tag_exp=r'<script\b[^>]*\bsrc="[^"]+"[^>]*>\s*</script>|<link\b[^>]*>'
attr_exp=r'\b(?:src|href)="([^"]+)"'
omit={'v25/account-config.js','v25/account.js','v25/note-sync.js','v25/question-inbox.js','manifest.webmanifest'}
assets=set()
for m in re.finditer(tag_exp,html,re.I):
    attr=re.search(attr_exp,m[0])
    if not attr:continue
    u=urlsplit(unescape(attr[1]))
    if u.scheme or not u.path or u.path in omit:continue
    assert not u.path.startswith('/') and '..' not in Path(u.path).parts
    assets.add(u.path)
# Include only the edition actually referenced by this production snapshot.
packs={'paper-pages/'+p for p in re.findall(r'part-\d+-[0-9a-f]+\.json',source('v25-original-data.js').decode())}
assert len(packs)>20
assets |= packs|{'fonts','data/study-qa.json'}
# Read Git objects, NOT a checkout or archive: autocrlf may expand text in
# archives on Windows. The manifest describes the exact published bytes.
tree=git('ls-tree','-r','-z',rev,'--',*sorted(assets)).split(b'\0')
blobs={}
for entry in filter(None,tree):
    meta,name=entry.split(b'\t',1);mode,kind,oid=meta.split()
    assert mode==b'100644' and kind==b'blob',name
    blobs[name.decode()]=oid
buf=io.BytesIO(subprocess.check_output(['git','-C',str(repo),'cat-file','--batch'],input=b'\n'.join(blobs.values())+b'\n'))
files={}
for name,oid in blobs.items():
    actual,kind,size=buf.readline().split();assert (actual,kind)==(oid,b'blob')
    files[name]=buf.read(int(size));assert buf.read(1)==b'\n'
# Take production versions of these actual modules; apply just the reviewed experiment.
# Unrelated production changes survive; a conflicting experiment fails instead of overwriting newer code.
patch=(HERE/'motion.patch').read_text(encoding='utf8').encode()
names=re.findall(r'^\+\+\+ b/(.+)$',patch.decode(),re.M)
assert set(names)<=set(files) and len(names)>0
with tempfile.TemporaryDirectory(prefix='bible-beta-patch-') as stage:
    for name in names:
        f=Path(stage)/name;f.parent.mkdir(parents=True,exist_ok=True);f.write_bytes(files[name])
    for options in [['--check'],[]]:
        subprocess.run(['git','-c','core.autocrlf=false','apply','--whitespace=nowarn',*options,'-'],cwd=stage,input=patch,check=True)
    for name in names:files[name]=(Path(stage)/name).read_text(encoding='utf8').encode()
def stamp(m):
    tag=m[0];a=re.search(attr_exp,tag)
    if not a:return tag
    u=urlsplit(unescape(a[1]))
    if u.path in omit or 'rel="canonical"' in tag:return ''
    if u.scheme or u.path not in files:raise ValueError('Unexpected runtime asset '+a[1])
    return tag.replace('"'+a[1]+'"','"'+u.path+'?v=index-25&amp;h='+hash(files[u.path])[:12]+'"')
html=re.sub(tag_exp,stamp,html,flags=re.I)
# One desktop surface, from the first visible board until the reader settles.
desk=re.search(r'\.paper-immersive \.stage,\.pcz-intro\s*\{\s*background:([^;{}]+);',files['paper-cover-zoom.css'].decode())
assert desk and desk[1].startswith('radial-gradient(') and '#reader-rule-loading{' in html
html=html.replace('</head>','<style>#reader-rule-loading{background:'+desk[1]+'}</style></head>',1)
# This sandbox installs a second document in the frame. Its PerformanceNavigationTiming
# still refers to the gate; the production boot must not mistake that first DOMContentLoaded
# for this document having finished its parser-deferred modules. Preserve the actual
# production JS and enforce its dependencies by the browser's native defer ordering.
boot=re.search(r'<script\b[^>]*\bsrc="v25-original-boot\.js\?[^"]*"[^>]*>\s*</script>',html)
assert boot and re.search(r'\bdefer\b',boot[0])
html=html[:boot.start()]+html[boot.end():]
html=html.replace('</body>',boot[0]+'\n</body>',1)
csp=("default-src 'none'; script-src __BETA_PUBLIC_ORIGIN__/beta/assets/; style-src 'unsafe-inline' __BETA_PUBLIC_ORIGIN__/beta/assets/; "
     "img-src __BETA_PUBLIC_ORIGIN__/beta/assets/ data: blob:; font-src __BETA_PUBLIC_ORIGIN__/beta/assets/ data:; connect-src __BETA_PUBLIC_ORIGIN__/beta/assets/; "
     "form-action 'none'; frame-src 'none'; object-src 'none'; base-uri __BETA_PUBLIC_ORIGIN__/beta/assets/;")
html=html.replace('<head>','<head><base href="/beta/assets/"><meta http-equiv="Content-Security-Policy" content="'+csp+'"><meta name="referrer" content="no-referrer"><meta name="robots" content="noindex,nofollow">',1)
html=html.replace('href="./"','href="/beta/reader.html"').replace('<h2 id="study-settings-heading">阅读设置</h2>','<h2 id="study-settings-heading">阅读设置 · 线上测试版</h2><p style="font-size:13px">读经进度等测试记录只保存在此浏览器的测试区。这里不读取或同步正式账号和私人笔记。</p>')
html=re.sub(r'(<small>)纸质圣经(</small>)',r'\1线上测试版\2',html,count=1)
for f,b in files.items():put('assets/'+f,b)
# Fail closed on obsolete generated assets: rebuild in a clean output if upstream removes files.
expected={'assets/'+f for f in files}
if (out/'assets').exists():
    actual={f.relative_to(out).as_posix() for f in (out/'assets').rglob('*') if f.is_file()}
    if actual!=expected:raise ValueError('Unexpected stale assets, use a new empty candidate: '+str(actual-expected))
template=json.dumps(html,ensure_ascii=False).encode();put('reader-template.json',template)
gate=(HERE/'gate.js').read_text(encoding='utf8').replace('__TEMPLATE_TAG__',hash(template)[:12]).encode()
host=(HERE/'host.js').read_text(encoding='utf8').encode();put('gate.js',gate);put('host.js',host)
# Inline only the tiny trusted bootstrap. The full reader travels as inert
# JSON in the opaque frame (never in the privileged host). Escape HTML raw-text
# terminators; the previous standalone assets remain valid for older shells.
assert all(b'</script' not in js.lower() for js in [host,gate,files['v25/opening-cover.js']])
inert=template.decode().replace('<',r'\u003c')
assert json.loads(inert)==html
frame=(HERE/'reader.html').read_text(encoding='utf8').replace('__GATE_CODE__',gate.decode()).replace('__INERT_TEMPLATE_JSON__',inert).encode()
entry=(HERE/'index.html').read_text(encoding='utf8').replace('__HOST_CODE__',host.decode()).replace('__GRAIN_TAG__',hash(files['v25/binding-goatskin.webp'])[:12]).replace('__COVER_PAINTER__',files['v25/opening-cover.js'].decode('utf8')).replace('__DESK_BACKGROUND__',desk[1]).encode()
put('reader.html',frame);put('index.html',entry)
manifest={'channel':'beta','path':'/beta/','buildId':hash(b'\0'.join([rev.encode(),patch,template,gate,host,frame,entry]))[:16],
          'basedOn':rev,'productionIndexSHA256':hash(source('index.html')),'experiment':'bound-paper-directory+target-first-cover','patchSHA256':hash(patch),
          'guestStorage':'beta-local-only','cloudWrites':False,'editionPacks':len(packs),'overrides':{n:hash(files[n]) for n in names},'assets':{n:hash(b) for n,b in sorted(files.items())}}
put('version.json',(json.dumps(manifest,indent=2,ensure_ascii=False)+'\n').encode())
print(rev, len(files),'runtime files;',len(packs),'edition packs;',len(names),'experiment modules.',sum(len(b) for b in files.values()),'bytes')

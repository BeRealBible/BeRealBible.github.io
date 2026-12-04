"""Regenerate the motion bitmap from this checkout's licensed font bytes ONLY.

Requires Python 3.11+, Pillow (FreeType with WOFF2), Node. No system font
lookup, network, write to the original fonts, or rendering of whole pages.
Run python tools/build-v25-motion-ink.py [--check] in the reader checkout.
"""
import argparse,base64,gzip,hashlib,io,json,subprocess
from pathlib import Path
from PIL import Image,ImageFont,__version__ as pillow,features

repo=Path(__file__).resolve().parents[1]
fontdir=repo/'fonts'
special={'𬸊','𣎴','𮙋'}  # existing PaperGlyph* already handles these; don't redistribute its outlines
def sha(b):return hashlib.sha256(b).hexdigest()
def build():
    wanted=json.loads(subprocess.check_output(['node',repo/'tools/collect-v25-motion-chars.cjs']))
    faces=[];meta=[]
    def load(path,license):
        b=path.read_bytes()
        ft=ImageFont.truetype(io.BytesIO(b),32)
        m=ft.getmask(chr(0x10ffff),'L')
        faces.append((ft,(m.size,bytes(m))))
        meta.append(dict(file=path.name,hash=sha(b),license=license,used=0))
        return len(faces)-1
    body=[load(f,'LICENSE.txt') for f in sorted(fontdir.glob('serif-*'))]
    body.extend(load(next(fontdir.glob(pattern)),lic) for pattern,lic in [
        ('paper-rares-*.woff2','paper-rares-OFL.txt'),('paper-study-serif-*.woff2','paper-study-serif-OFL.txt')])
    head=load(next(fontdir.glob('paper-heading-*.woff2')),'paper-heading-OFL.txt')
    def glyph(ch,indices):
        if ch in special:return
        for i in indices:
            ft,no=faces[i];m=ft.getmask(ch,'L');b=bytes(m)
            if no==(m.size,b) or not m.size[0] or not m.size[1]:continue
            im=Image.frombytes('L',m.size,b);box=im.getbbox()
            if box:
                meta[i]['used']+=1
                return im.crop(box).resize((16,16),Image.Resampling.LANCZOS).tobytes()
    missed=[];raw=bytearray();groups={}
    for field,fonts in [('body',body+[head]),('titles',[head])]:
        chars=[]
        for ch in wanted[field]:
            image=glyph(ch,fonts)
            if image is None:
                if ch.strip():missed.append(ch)
            else:chars.append(ch);raw.extend(image)
        groups[field]=''.join(chars)
    assert set(missed)==special,'Changed physical character coverage: audit fonts or narrow fallback.'
    q=bytes(min(15,(a+8)//17) for a in raw);packed=bytes((q[i]<<4)|q[i+1] for i in range(0,len(q),2))
    gz=bytearray(gzip.compress(packed,9,mtime=0));gz[9]=255  # independent of host OS tag
    obj=dict(size=16,body=groups['body'],head=groups['titles'],gz=base64.b64encode(gz).decode())
    js=(repo/'tools/motion-ink-runtime.js.in').read_text('utf8').replace('/*__ATLAS__*/null',json.dumps(obj,ensure_ascii=False,separators=(',',':')))
    info=f"""# 途中翻页字形来源

只用于掠过的中间印面。静态页、起止印面、实际经文字型和用户的批注仍由原渲染器负责。数据按原页字框排布，不预制经文页图，不以仿造线条代替经文。

- 正文及勘误字：{len(groups['body'])}；专用标题字：{len(groups['titles'])}。所有入集字来自本仓库已提供的字体。下列 SIL Open Font License 1.1 许可证以及原版权声明保留在 fonts 下；此字形表是阅读器生成的像素数据，不是原字体文件。
- 项目另有三个内嵌字形（U+2CE0A、U+233B4、U+2E64B）。未把它们的轮廓或像素重新打包，只在原页命中时由原渲染器按原物理字框绘制。将来出现未覆盖字也须走真实印字回退，不得静默省略。
- 过程：逐一读取固定字库字形（不查系统字体）→ 32px 灰度墨框 → 裁边缩至 16×16 → 16 级墨色 → GZIP。相同字形复用；每页的真实文字与坐标仍取已校纸本。
- 复现：`python tools/build-v25-motion-ink.py --check`。生成环境 Pillow {pillow} / FreeType {features.version_module('freetype2')}；像素表 SHA-256：`{sha(packed)}`；压缩 {len(gz):,} 字节。

| 字体文件 | 许可证 | 入集字形 | 源文件 SHA-256 |
| --- | --- | ---: | --- |
"""
    for a in meta:info+='| '+a['file']+' | ['+a['license']+'](../fonts/'+a['license']+') | '+str(a['used'])+' | `'+a['hash']+'` |\n'
    return {repo/'v25/motion-ink.js':js,repo/'docs/v25-motion-ink-fonts.md':info}
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('--check',action='store_true');args=ap.parse_args()
    for path,content in build().items():
        if args.check:assert path.read_text('utf8')==content,path
        else:path.write_text(content,encoding='utf8',newline='\n')
        print(path.name,len(content.encode('utf8')),'OK')

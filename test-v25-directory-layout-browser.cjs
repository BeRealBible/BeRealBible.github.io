'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {groups}=require('./v25/search.js');
const entry=process.argv[2],origin='http://127.0.0.1:37167',shots=process.env.V25_DIRECTORY_SCREENSHOTS;
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json',
  '.woff2':'font/woff2','.ttf':'font/ttf','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
const fixtures=[
  {width:1280,height:840,touch:false},{width:520,height:570,touch:false},
  {width:640,height:360,touch:false,scroll:true},{width:1024,height:768,touch:true},
  {width:390,height:844,touch:true},{width:320,height:690,touch:true},
  {width:844,height:390,touch:true,scroll:true},{width:320,height:460,touch:true,scroll:true}
];
const url=new URL(entry||origin);url.searchParams.set('ref','GEN.4:1');

(async()=>{
  if(shots)await fs.mkdir(shots,{recursive:true});
  const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE});
  try{
    for(const {width,height,touch,scroll=false} of fixtures){
      const context=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,reducedMotion:'reduce'});
      try{
        await context.addInitScript(()=>localStorage.setItem('paper:v25:first-guide:1','seen'));
        if(!entry)await context.route('**/*',async route=>{
          const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
          const file=path.resolve(__dirname,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
          if(!file.startsWith(__dirname+path.sep))return route.abort();
          try{await route.fulfill({status:200,contentType:mime[path.extname(file)],body:await fs.readFile(file)});}
          catch{await route.fulfill({status:404,body:'Not found'});}
        });
        const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
        await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:90000});
        await page.waitForSelector('html[data-rule-layout=ready]',{state:'attached',timeout:90000});
        const state=()=>page.evaluate(()=>{
          const d=document.getElementById('stage').dataset;
          return {camera:[d.spread,d.book,d.x,d.y,d.scale],history:PAPER_READER_STORAGE.getItem('paper-bible-v25-compare-trails-v1')};
        });
        const before=await state(),activate=el=>touch?el.tap():el.click(),dialog=page.locator('#verse-finder .vf-directory'),
          content=dialog.locator('.v25-book-directory__scroll');
        await page.evaluate(()=>PaperImmersion.showChrome());
        const trigger=page.getByRole('button',{name:'目录与搜索',exact:true});
        const tool=await trigger.boundingBox();
        await activate(trigger);
        await dialog.waitFor();
        assert.ok(await page.locator('#vf-input').evaluate(e=>document.activeElement===e));
        if(!touch){
          const r=await page.locator('#verse-finder').boundingBox(),gap=tool.y-r.y-r.height;
          assert.ok(gap>=2&&gap<=12&&Math.abs(r.x-tool.x)<=4&&r.y>=0&&r.x+r.width<=width,
            'the desktop finder sits right over its button: '+JSON.stringify({tool,r}));
          assert.ok(await trigger.isVisible());
        }
        assert.deepEqual(await state(),before,'merely opening the directory does not move or bookmark a page');
        const metric=await dialog.evaluate(el=>{
          const content=el.querySelector('.v25-book-directory__scroll'),sc=content.getBoundingClientRect(),
            grid=content.querySelector('#v25-book-directory-groups'),
            book=[...el.querySelectorAll('button[data-book]')],rect=el.getBoundingClientRect();
          const canHit=n=>{
            const p=n.getBoundingClientRect(),cx=p.x+p.width/2,cy=p.y+p.height/2;
            return p.top>=sc.top-.7&&p.bottom<=sc.bottom+.7&&p.left>=sc.left-.7&&p.right<=sc.right+.7&&
              n.contains(document.elementFromPoint(cx,cy));
          };
          const cells=book.map(b=>b.getBoundingClientRect()),rows=[...new Set(cells.map(r=>r.top))];
          const name=b=>el.querySelector('[data-book="'+b+'"] .v25-book-directory__name');
          const columns=Number(getComputedStyle(grid).getPropertyValue('--dir-columns'));
          const tint=b=>getComputedStyle(b).getPropertyValue('--dir-wash').trim(),
            category=b=>b.closest('section');
          const adjoiningTintsDiffer=book.every((b,i)=>[i-columns,i%columns?i-1:-1].every(j=>
            j<0||category(b)===category(book[j])||tint(b)!==tint(book[j])));
          const groupInfo=[...el.querySelectorAll('section[aria-label]')].map(n=>{
            const tag=n.querySelector('.v25-book-directory__label');
            return {name:n.getAttribute('aria-label'),tag:tag?.textContent,
              wash:getComputedStyle(n).getPropertyValue('--dir-wash').trim(),
              linked:!!tag&&[...n.querySelectorAll('button[data-book]')].every(b=>b.getAttribute('aria-describedby')===tag.id)};
          });
          return {size:[Math.round(rect.width),Math.round(rect.height)],
            content:[content.clientWidth,content.scrollWidth,content.clientHeight,content.scrollHeight],
            books:book.length,visible:book.filter(canHit).length,
            minW:Math.min(...cells.map(r=>r.width)),minH:Math.min(...cells.map(r=>r.height)),
            rowCounts:rows.map(y=>cells.filter(r=>r.top===y).length),
            packed:cells.every((r,i)=>i===0||cells[i-1].top!==r.top||Math.abs(cells[i-1].right-r.left)<.5),
            columns,adjoiningTintsDiffer,
            paper:{
              grain:getComputedStyle(el).getPropertyValue('--index-paper-grain').trim(),
              ink:getComputedStyle(el.querySelector('[data-book="EXO"]')).color,
              current:getComputedStyle(el.querySelector('[data-book="GEN"]')).color,
              ring:getComputedStyle(name('GEN'),'::after').borderTopColor
            },
            categoryLabels:groupInfo,namesRatio:name('1KI').getBoundingClientRect().width/name('GEN').getBoundingClientRect().width,
            groups:[...el.querySelectorAll('section[aria-label]')].map(n=>[n.getAttribute('aria-label'),
              [...n.querySelectorAll('button[data-book]')].map(b=>b.dataset.book).join(' ')]),
            fullWords:book.every(b=>{
              const tag=b.querySelector('.v25-book-directory__label'),g=b.querySelector('.v25-book-directory__name');
              const r=g.getBoundingClientRect(),cell=b.getBoundingClientRect();
              return r.left>=cell.left&&r.right<=cell.right&&r.bottom<=cell.bottom&&b.getAttribute('aria-label')&&
                (!tag||(tag.scrollWidth<=tag.clientWidth+1&&tag.getBoundingClientRect().bottom<=r.top+.5));
            }),
            current:[...el.querySelectorAll('[aria-current=true]')].map(n=>n.dataset.book)};
        });
        assert.equal(metric.books,66);
        assert.equal(await dialog.locator('[aria-current=true]').getAttribute('aria-label'),'创世记');
        assert.deepEqual(metric.groups,Object.entries(groups),'the printed order and all search categories match');
        assert.deepEqual(metric.current,['GEN'],'mark only the chapter’s current book');
        assert.ok(metric.fullWords&&metric.content[1]<=metric.content[0]+1,JSON.stringify(metric));
        assert.ok(metric.minW>=44&&metric.minH>=32&&metric.minH<=38,JSON.stringify(metric));
        assert.ok(metric.namesRatio>=1.30&&metric.namesRatio<=1.52,'two-character label ratio '+metric.namesRatio);
        assert.equal(metric.columns,6);
        assert.ok((await dialog.boundingBox()).width<=(touch?390:344));
        assert.deepEqual(metric.rowCounts,Array(66/metric.columns).fill(metric.columns));
        assert.ok(metric.packed,'neighboring cells touch with no unused track');
        assert.ok(metric.categoryLabels.every(g=>g.name===g.tag&&g.linked));
        assert.equal(new Set(metric.categoryLabels.map(g=>g.wash)).size,7,'shared warm shades, not eleven unrelated colors');
        assert.ok(metric.adjoiningTintsDiffer,'touching categories always differ in tint in both layouts');
        if(scroll&&metric.content[3]>metric.content[2]+1){
          assert.ok(metric.visible<66&&metric.content[3]>metric.content[2],'short viewport only uses normal vertical scrolling');
          await content.evaluate(el=>el.scrollTop=el.scrollHeight);
          const last=dialog.locator('[data-book="REV"]');
          assert.ok(await last.evaluate(el=>{
            const p=el.getBoundingClientRect();return document.elementFromPoint(p.x+p.width/2,p.y+p.height/2)===el;
          }),'the last book is actually reachable at the end of the short page');
          await content.evaluate(el=>el.scrollTop=0);
        }else{
          assert.equal(metric.visible,66,JSON.stringify(metric));
          assert.ok(metric.content[3]<=metric.content[2]+1,'the entire index fits without scrolling');
        }
        if(shots)await page.screenshot({path:path.join(shots,`directory-${width}x${height}.png`)});
        if(!touch){
          if(width===1280){
            const input=page.locator('#vf-input');
            await activate(trigger);await dialog.waitFor({state:'hidden'});
            assert.ok(!await page.locator('#vf-tab').isVisible());
            await activate(trigger);await input.fill('CSJ');
            for(const w of [639,640,width]){
              await page.setViewportSize({width:w,height});
              await page.waitForFunction(w=>document.querySelector('#stage').clientWidth===w,w);
              assert.ok(await input.evaluate(el=>el.value==='CSJ'&&el===document.activeElement));
              const r=await page.locator('#verse-finder').boundingBox(),b=await trigger.boundingBox();
              assert.ok(Math.abs(r.x-b.x)<=4&&Math.abs(b.y-r.y-r.height-7)<=1);
            }
            await input.fill('');await dialog.waitFor();
          }
          await page.keyboard.press('ArrowDown');
          assert.ok(await dialog.locator('[data-book="GEN"]').evaluate(el=>el===document.activeElement),'enter the grid from the input');
          await page.keyboard.press('ArrowDown');
          assert.ok(await dialog.locator('[data-book="JDG"]').evaluate(el=>el===document.activeElement),'move one visible row down');
          await page.emulateMedia({forcedColors:'active'});
          const rule=code=>dialog.locator('[data-book="'+code+'"]').evaluate(el=>getComputedStyle(el,'::before').borderLeftColor);
          assert.notEqual(await rule('JOS'),await rule('DEU'),'category boundaries survive without colored backgrounds');
          await page.emulateMedia({forcedColors:'none'});
        }
        if(touch)await activate(page.getByRole('button',{name:'关闭目录与搜索',exact:true}));
        else await page.keyboard.press('Escape');
        await dialog.waitFor({state:'hidden'});assert.deepEqual(await state(),before);
        if(width===320&&!scroll){
          // The small suffix is typography; each name must still target the
          // intended member of the shared printed bookmark.
          const sheet=page.locator('.edge-chapters:not([hidden])');
          for(const [code,name] of [['1KI','列王纪上'],['2KI','列王纪下']]){
            await page.evaluate(()=>PaperImmersion.showChrome());
            await activate(trigger);
            await activate(dialog.getByRole('button',{name,exact:true}));
            await sheet.waitFor();
            assert.equal(await sheet.locator('.edge-chapters__title').textContent(),name);
            assert.equal(await sheet.locator('.edge-chapters__book[aria-pressed=true]').evaluate(el=>V25OriginalData.books[el.dataset.book].code),code);
            if(code==='1KI'){
              const leaf=await sheet.locator('.edge-chapters__sheet').evaluate(el=>{
                const s=getComputedStyle(el);
                return {grain:s.getPropertyValue('--index-paper-grain').trim(),
                  ink:getComputedStyle(el.querySelector('.edge-chapters__chapter:not([aria-current])')).color,
                  current:s.getPropertyValue('--index-current-ink').trim(),
                  ring:s.getPropertyValue('--index-current-ring').trim()};
              });
              assert.ok(leaf.grain.startsWith('url('));
              assert.equal(metric.paper.grain,leaf.grain);
              assert.equal(metric.paper.ink,leaf.ink);
              assert.equal(metric.paper.current,'rgb(133, 71, 62)');
              assert.equal(leaf.current,'#85473e');
              assert.equal(metric.paper.ring,'rgba(147, 72, 59, 0.6)');
              assert.equal(leaf.ring,'#93483b99');
              if(shots)await page.screenshot({path:path.join(shots,'chapter-leaf-320x690.png')});
            }
            const after=await state();
            assert.deepEqual(after.camera.slice(0,2),before.camera.slice(0,2));
            assert.equal(after.history,before.history,'choosing a book only opens its chapter sheet');
            await page.keyboard.press('Escape');await sheet.waitFor({state:'hidden'});
          }
        }
        assert.deepEqual(errors,[]);
        console.log(`PASS ${width}×${height}: ${metric.columns}×${66/metric.columns}, ${metric.visible}/66 above fold, panel ${metric.size.join('×')}, content ${metric.content[3]}px, smallest target ${metric.minW.toFixed(1)}×${metric.minH.toFixed(1)}px, suffix ratio ${metric.namesRatio.toFixed(2)}`);
      }finally{await context.close();}
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

'use strict';
// Exercise the common glyph and the actual cascade in isolation. The two
// hosts' interaction suites separately cover promotion and in-place pinning.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const source=file=>fs.readFileSync(path.join(__dirname,'v25',file),'utf8');
const glyph=source('compare.js').match(/action\('pin','[^']+','([^']+)'/)[1];
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true});
  try{
    const page=await browser.newPage({viewport:{width:390,height:780}});
    await page.setContent('<aside class="compare-slip" data-role="preview"><header class="compare-slip__head">'+
      '<div class="compare-slip__tools"><button class="compare-slip__action" data-action="pin">'+
      '<svg viewBox="0 0 24 24"><path d="'+glyph+'"/></svg></button></div></header></aside>');
    for(const file of ['compare.css','reading-theme.css'])await page.addStyleTag({content:source(file)});
    const button=page.locator('[data-action=pin]');
    for(const theme of ['', 'dim','black']){
      await page.evaluate(t=>document.documentElement.dataset.readingTheme=t,theme);
      for(const fixed of [null,false,true,false]){
        await button.evaluate((b,value)=>{
          b.closest('aside').toggleAttribute('data-local-pin',!!value);
          if(value===null)b.removeAttribute('aria-pressed');
          else b.setAttribute('aria-pressed',String(value));
        },fixed);
        for(const active of [false,true]){
          if(active){await button.hover();await page.mouse.down();}
          else await page.mouse.move(380,760);
          const state=await button.evaluate(b=>{
            const icon=getComputedStyle(b.querySelector('path')),style=getComputedStyle(b);
            return {fill:icon.fill,color:icon.color,stroke:icon.stroke,background:style.backgroundColor,
              image:style.backgroundImage,shadow:style.boxShadow};
          });
          if(active)await page.mouse.up();
          assert.equal(state.fill,fixed?state.color:'none',JSON.stringify({theme,fixed,active,state}));
          assert.equal(state.stroke,state.color);
          assert.equal(state.background,'rgba(0, 0, 0, 0)');
          assert.equal(state.image,'none');
          assert.equal(state.shadow,'none');
        }
      }
    }
    console.log('PASS: pin outline, solid, outline; transparent even on hover/press; 3 themes');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

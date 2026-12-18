'use strict';
const assert=require('node:assert/strict');

// Measure a rendered character as well as the declared size: zoom on any
// ancestor can shrink the former without changing the latter.
module.exports=async function checkReadingPreview(page,panel,widths,height){
  const cited=panel.locator('.compare-slip__verse[data-cited]').first();
  await cited.waitFor();
  const id=await cited.getAttribute('data-verse-id');
  for(const width of widths){
    await page.setViewportSize({width,height});
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    const info=await cited.evaluate(verse=>{
      const slip=verse.closest('.compare-slip'),box=slip.getBoundingClientRect();
      const area=verse.closest('.compare-slip__scroll').getBoundingClientRect();
      const text=[...verse.childNodes].find(n=>n.nodeType===3&&n.textContent.trim());
      const range=new Range();range.setStart(text,0);range.setEnd(text,1);
      const glyph=range.getBoundingClientRect();
      return {id:verse.dataset.verseId,font:getComputedStyle(verse).fontSize,zoom:getComputedStyle(slip).zoom,
        rendered:glyph.height,visible:glyph.top>=area.top-1&&glyph.bottom<=area.bottom+1,
        fits:box.left>=0&&box.top>=0&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1};
    });
    assert.ok(info.id===id&&info.font==='18px'&&Number(info.zoom)===1&&info.rendered>=16&&info.visible&&info.fits,
      'fold preview at '+width+': '+JSON.stringify(info));
  }
};

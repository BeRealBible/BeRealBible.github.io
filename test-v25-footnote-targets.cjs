'use strict';
const assert=require('node:assert/strict');
const passages=require('./footnote-passages'),{targets,bodyTargets}=require('./v25/targets');
const meta=require('./test-footnote-pages.cjs');
assert.equal(meta.sha,passages.seal);
let count=0,printedPages=0,markers=0;
const separate=(a,b)=>a.x+a.width<=b.x+1e-8||b.x+b.width<=a.x+1e-8||a.y+a.height<=b.y+1e-8||b.y+b.height<=a.y+1e-8;
for(let page=0;page<meta.pages.length;page++){
    const p=meta.get(page);
    if(!p)continue;
    const notes=passages.notesForPage(p[0]),boxes=targets(p,notes);
    const bodies=bodyTargets(p,boxes);
    markers+=p[3].filter(w=>/^[①-⑳]$/.test(w[4])).length;
    assert.equal(bodies.length,notes.length,'all audited body links on '+p[0]);
    assert.equal(boxes.length,notes.length,'all and only independently verified footer citations match original ink on '+p[0]);
    if(notes.length)printedPages++;
    for(const [i,a] of boxes.entries()){
      assert.equal(a.note,notes[i]);
      const [x,y,w,h,marker]=p[3][a.note.footerIndex];
      assert.equal(marker,a.note.marker);
      assert.ok(x>=a.x&&y>=a.y&&x+w<=a.x+a.width&&y+h<=a.y+a.height);
      assert.ok(a.y>p[2]*.90&&a.x>=0&&a.x+a.width<=p[1]&&a.y+a.height<=p[2]);
      const host=p[3][a.note.bodyIndex];
      assert.ok(host[1]+host[3]<a.y,'body and footer are distinct');
      const hit=bodies[i];
      assert.equal(hit.note,a.note);
      assert.equal(host[4],a.note.marker);
      assert.ok(hit.x<host[0]&&hit.y<host[1]&&hit.x+hit.width>host[0]+host[2]&&hit.y+hit.height>host[1]+host[3]);
      for(const b of boxes.slice(i+1))assert.ok(separate(a,b),'footer overlap on '+p[0]);
      for(const b of bodies.slice(i+1))assert.ok(separate(hit,b),'marker overlap on '+p[0]);
      for(const [j,[l,t,w,h]] of p[3].entries()){
        if(j===a.note.bodyIndex||p.line11.words[j].hideHatch)continue;
        assert.ok(separate(hit,{x:l+w/2,y:t+h/2,width:0,height:0}),'covered adjacent ink on '+p[0]+':'+j);
      }
      count++;
    }
    if(p[0]===1095){
      assert.equal(notes[0].citation,'赛53:7、8。');
      assert.ok(boxes[0].x<=60&&boxes[0].x+boxes[0].width>=251,'includes the entire printed passage, including its trailing punctuation');
      assert.equal(targets(p,[{...notes[0],citation:'赛53:7。'}]).length,0,'do not associate the wrong passage');
      assert.equal(targets(p,[{...notes[0],footerIndex:notes[0].bodyIndex}]).length,0,'do not decorate a matching number in the body');
      for(const bodyIndex of [-1,notes[0].footerIndex,notes[0].bodyIndex+1])
        assert.equal(bodyTargets(p,[{...boxes[0],note:{...notes[0],bodyIndex}}]).length,0,'wrong marker');
    }
}
assert.equal(count,287);assert.equal(printedPages,125);assert.equal(markers,574);
console.log('Verified '+count+' body/footer pairs on '+printedPages+' pages, with disjoint touch margins.');

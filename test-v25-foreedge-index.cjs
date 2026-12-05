'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path'),fs=require('node:fs');
const A=require('./v25/foreedge-index.js'),E=require('./edge-index.js'),M=require('./book-material.js'),scope={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'v25-original-data.js'),'utf8'),scope);
const {books,pages}=scope.window.V25OriginalData.meta,first=8,total=M.compute(8,pages.length,[],first).totalSheets;
assert.equal(total,632);
const marks=A.positions(E,books,total,first);
assert.equal(marks.length,39);assert.deepEqual(Array.from(marks.flatMap(g=>g.bookIndices)),Array.from({length:66},(_,i)=>i));
assert.deepEqual([...new Set(marks.map(g=>g.track))],['ot-a','ot-b','nt-a','nt-b']);
for(const m of marks){
 assert.equal(m.carrier,Math.max(0,Math.ceil(books[m.bookIndices[0]].first/2)-first/2-1));assert.ok(Math.abs(m.x/A.paperWidth*total-.5-m.carrier)<1e-8);
 assert.ok(Math.abs(m.y/704*100-m.percent)<1e-8);
 assert.equal(m.label,E.GROUPS[m.groupIndex].label);
 for(let spread=first;spread<pages.length;spread+=2){
   const seam=A.paperWidth*((spread-first)/2)/total;
   assert.equal(m.x<seam?'left':'right',E.sideOf(books[m.bookIndices[0]],spread),'carrier disagrees with the real thumb cut at '+spread);
 }
}
for(const b of books)for(const f of [8,Math.max(8,b.first&~1),1270]){
 const st=M.compute(f,pages.length,[],first);assert.equal(st.leftSheets+st.rightSheets,total);
 const seam=A.paperWidth*st.leftSheets/total;assert.ok(seam>=0&&seam<=A.paperWidth);
 const front=marks.filter(m=>m.x<seam),rest=marks.filter(m=>m.x>=seam);assert.equal(front.length+rest.length,39);
}
console.log('PASS 632 actual sheets, 39 calibrated thumb cuts/66 books in four original tracks and the real carrier order');

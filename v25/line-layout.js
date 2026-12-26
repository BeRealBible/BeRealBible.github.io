/* Fixed Chinese print. Geometry stops at the physical line. All glyph
   rectangles, hit regions and command indices are short-lived page data. */
(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.V25LineLayout = api;
})(typeof window !== 'undefined' ? window : globalThis, function() {
  'use strict';
  const VERSION = 'PAPER1', PAGE_WIDTH = 1578, PAGE_HEIGHT = 2442;
  const PRINT_WIDTH = 652, BODY_EM = 40.93125;
  const PRINT_VIEW = Object.freeze({
    narrow: Object.freeze({share:.84, center:.52}),
    wide: Object.freeze({share:.72, center:.43}),
  });
  const clamp = (v,min,max) => v < min ? min : v > max ? max : v;
  const round2 = v => Math.round(v*100)/100;
  const regularMarks = /^[，。、；：？！“”‘’（）]+$/u;
  const asBody = line => line.style === 'body' || line.style === 'rubric';

  // A drop-cap is not a very short print line: place it across two rows
  // in the indent. Only the column and the first row are persistent.
  function dropCaps(page) {
    const {baseEm,lineStep,gutter,lines} = page;
    const height = Math.min(baseEm*.96,lineStep*.84);
    const width = Math.min(2*baseEm,84);
    const columns = [0,1].map(col => {
      const sorted = lines.filter(l=>l.col===col).sort((a,b)=>a.centerY-b.centerY);
      const starts = sorted.filter(asBody).map(l=>l.left).sort((a,b)=>a-b);
      const nominal = starts[Math.floor(starts.length*.1)] ?? (col ? gutter+24 : 138);
      const minX = col ? clamp(nominal,gutter+3,PAGE_WIDTH-140) : clamp(nominal,16,gutter-120);
      return {sorted,minX};
    });
    const caps=[];
    for (const chapter of page.chapters) {
      const {col,line,mode} = chapter;
      const row = lines[line], {sorted,minX} = columns[col];
      if (mode!==2 || !row || row.col!==col || !asBody(row))
        throw Error('章号缺少对应的两行缩进 '+page.n);
      const start = row.centerY;
      const next = sorted.find(l=>l.centerY>start+4 && l.centerY-start<=lineStep*1.65);
      const end = next ? next.centerY : start;
      let top = start-height*(next ? .46 : .48);
      let bottom = next ? end+height*.46 : top+Math.min(2*height,lineStep*1.42);
      let indent = Infinity;
      for(const l of sorted)
        if(l.centerY>=top-4 && l.centerY<=bottom+4) indent=Math.min(indent,l.left);
      let left = Number.isFinite(indent) && indent>minX+width+6 ? indent-width-4 : minX;
      for(const l of lines) {
        if (l.left>=left+width || l.right<=left) continue;
        if (l.centerY<start-6) top=Math.max(top,(l.centerY+start)*.5+.6);
        else if (l.centerY>end+6) bottom=Math.min(bottom,(end+l.centerY)*.5-.6);
      }
      for (const prev of caps)
        if (prev.col===col && prev.right>left && prev.left<left+width && prev.bottom>=top-.8 && prev.top<top)
          top=prev.bottom+.8;
      left = clamp(left,2,PAGE_WIDTH-width-2);
      top = clamp(top,2,PAGE_HEIGHT-12);
      bottom = clamp(Math.max(top+6,bottom),top+6,PAGE_HEIGHT-2);
      caps.push({left,right:left+width,top,bottom,col});
    }
    return caps;
  }

  // Typographic style (including raised numerals) does not determine
  // ownership. A digit in a sentence can be printed as a two-figure group
  // and still belong to the same verse as its surrounding characters.
  function shape(text, run, cap) {
    const n = [...text].length;
    if (cap) return {weight:1,hScale:.96,yOff:0,visible:true};
    if (run.role==='hairspace') return {weight:.03,hScale:.76,yOff:0,visible:false};
    if (/^\p{Script=Han}+$/u.test(text)) return {weight:n,hScale:.96,yOff:0,visible:true};
    if (run.raised) return {
      weight:n===1?.51:n===2?.82:Math.min(1.4,.42*n),
      hScale:.74,yOff:-.1,visible:true,
    };
    if (run.rangeDash || /^[—―─…]+$/u.test(text))
      return {weight:Math.min(2,.95*n),hScale:.84,yOff:0,visible:true};
    let stops=0, brackets=0;
    for (const ch of text) {
      if (/[，。、；：？！]/u.test(ch)) stops++;
      else if (/[“”‘’（）()\[\]〔〕【】〈〉《》·\-–~'"\x60]/u.test(ch)) brackets++;
      else break;
    }
    if (stops+brackets===n) return {weight:.46*stops+.5*brackets,hScale:.88,yOff:0,visible:true};
    if (/^[0-9A-Za-z.,:/]+$/.test(text)) return {weight:.56*n,hScale:.86,yOff:0,visible:true};
    if (/^\s+$/u.test(text)) return {weight:.35,hScale:.76,yOff:0,visible:false};
    if (/[\u3400-\u9FFF\uF900-\uFAFF\u3000-\u303F\uFF00-\uFFEF\u{20000}-\u{323AF}]/u.test(text))
      return {weight:n,hScale:.96,yOff:0,visible:true};
    return {weight:.9*n,hScale:.92,yOff:0,visible:true};
  }
  // Populate temporary glyphs for a *single* page, never a whole book.
  function compose(runs, col, cap) {
    if(!Array.isArray(runs)||!runs.length) throw Error('印刷行内容缺失');
    const tokens=[];
    let side=-1;
    for (const run of runs) {
      const {role,text,hang=0,ligature=false} = run;
      const blank=role==='hairspace';
      if (!role || role==='other' || (!blank && (typeof text!=='string'||!text)) || (blank && text))
        throw Error('未定义的印刷内容');
      if (hang<side || ![-1,0,1].includes(hang)) throw Error('无效的悬挂顺序');
      side=hang;
      if (ligature && !blank && [...text].length>3)
        throw Error('不支持的连排样式 '+text);
      let at=0;
      for (const part of (blank ? [''] : ligature ? [text] : text)) {
        const word=blank ? null : {...run,text:part,printColumn:col};
        if (word && run.dashFace) word.rangeDash=run.dashFace;
        if (word && Number.isInteger(run.start)) word.start=run.start+at;
        at += [...part].length;
        if (word && Number.isInteger(run.end) && Number.isInteger(run.start)) word.end=run.start+at;
        tokens.push({word,hang,text:part,cat:shape(part,run,cap)});
      }
    }
    return tokens;
  }
  function allocateSpanBoxes(tokens, x0, x1, cy, halfH, lineEm, allowJustify) {
    const m = tokens.length;
    if (!m) return;
    const minNeeded = m * 0.12;
    let left = clamp(x0, 0.5, PAGE_WIDTH - 1 - minNeeded);
    let right = clamp(Math.max(left + minNeeded, x1), left + minNeeded, PAGE_WIDTH - 0.5);
    const span = right - left;

    let totalW = 0;
    let visCount = 0;
    for (let i = 0; i < m; i++) {
      totalW += tokens[i].cat.weight;
      if (tokens[i].cat.visible) visCount++;
    }
    if (totalW <= 0) totalW = m * 0.1;
    const natW = totalW * lineEm;

    const rawL = new Array(m);
    const rawR = new Array(m);

    if (!allowJustify || visCount <= 1) {
      const used = Math.min(span, Math.max(Math.min(span, 6), natW));
      let cur = left;
      for (let i = 0; i < m; i++) {
        const adv = used * (tokens[i].cat.weight / totalW);
        rawL[i] = cur;
        rawR[i] = cur + adv;
        cur += adv;
      }
    } else if (span <= natW * 1.22 || m === 1) {
      let cur = left;
      for (let i = 0; i < m; i++) {
        const adv = span * (tokens[i].cat.weight / totalW);
        rawL[i] = cur;
        rawR[i] = cur + adv;
        cur += adv;
      }
    } else {
      const gw = new Array(m);
      let sumGw = 0;
      for (let i = 0; i < m; i++) {
        gw[i] = Math.min(span * (tokens[i].cat.weight / totalW), tokens[i].cat.weight * lineEm * 1.12);
        sumGw += gw[i];
      }
      const stepGap = m > 1 ? Math.max(0, (span - sumGw) / (m - 1)) : 0;
      let cur = left;
      for (let i = 0; i < m; i++) {
        rawL[i] = cur;
        rawR[i] = cur + gw[i];
        cur += gw[i] + stepGap;
      }
    }

    const lineTop = Math.max(0.2, cy - halfH);
    const lineBot = Math.min(PAGE_HEIGHT - 0.2, cy + halfH);
    const availH = Math.max(0.8, lineBot - lineTop);

    for (let i = 0; i < m; i++) {
      const tok = tokens[i];
      let rEnd = rawR[i];
      if (i + 1 < m && rEnd - rawL[i] > 1.0) {
        rEnd -= Math.min(0.28, (rEnd - rawL[i]) * 0.06);
      }
      const bx = round2(Math.max(0, rawL[i]));
      const limitR = i + 1 < m ? round2(Math.max(bx + 0.03, rawL[i + 1] - 0.02)) : round2(Math.min(PAGE_WIDTH, right));
      const br = Math.max(bx + 0.02, Math.min(limitR, round2(rEnd)));
      const bw = round2(Math.max(0.02, br - bx));

      const th = Math.max(0.6, Math.min(availH, availH * tok.cat.hScale));
      const idealY = cy + availH * tok.cat.yOff - th * 0.5;
      const by = round2(clamp(idealY, lineTop, Math.max(lineTop, lineBot - th)));
      const bh = round2(Math.max(0.4, Math.min(PAGE_HEIGHT - by, lineBot - by, th)));
      if (tok.word) tok.word.box = [bx, by, bw, bh, tok.text];
    }
  }


  function fillLine(page,line,all) {
    const {baseEm,n}=page;
    const {style,col,from,to,cy,hh}=line;
    const body = asBody(line), rubric=style==='rubric', title=style==='title';
    if (![from,to,cy,hh,line.left,line.right,line.centerY].every(Number.isFinite) ||
        from<0 || from>=to || to>PAGE_WIDTH || cy<0 || cy>PAGE_HEIGHT ||
        hh<=0 || ![0,1,2].includes(col) || !(body || title || style==='aux'))
      throw Error('无效印刷行 '+n);
    const pitch = title ? baseEm*2 : rubric ? 35.5 : body ? 40.8 : baseEm*.9;
    // Hanging punctuation occupies margin space; it never stretches the
    // preceding verse to the right edge of the column.
    const hw=Math.min(baseEm*.62,22);
    let start=0, end=all.length;
    while(start<end && all[start].hang===-1) start++;
    while(end>start && all[end-1].hang===1) end--;
    let left=from, right=to;
    for(let i=start-1;i>=0;i--){
      left-=.5;
      allocateSpanBoxes([all[i]],left-hw,left,cy,hh,pitch,false);
      left-=hw;
    }
    for(let i=end;i<all.length;i++){
      right+=.5;
      allocateSpanBoxes([all[i]],right,right+hw,cy,hh,pitch,false);
      right+=hw;
    }
    const inline = (start===0 && end===all.length) ? all : all.slice(start,end);
    const total = inline.reduce((s,t)=>s+t.cat.weight,0);
    const span=to-from;
    if(body && !rubric && span>total*pitch) {
      const marks=inline.filter(t=>t.cat.visible && regularMarks.test(t.text));
      const count=marks.reduce((sum,t)=>sum+t.text.length,0);
      if(count){
        const extra=Math.min(.12,(span/pitch-total)/count);
        for(const m of marks) m.cat.weight+=extra*m.text.length;
      }
    }
    // On very wide running heads, separate the central folio from the
    // book/chapter label. A spaced title may have three aligned groups.
    if(col===2 && !title && inline.length>1 && span>total*pitch*1.35){
      const edge=n%2 ? 0 : inline.length-1;
      let groups;
      if(cy<175 && /^[0-9]+$/.test(inline[edge].text)){
        const cut=edge===0 ? 1 : edge;
        groups=[inline.slice(0,cut),inline.slice(cut)];
      }else if(cy>=175 && cy<400 && inline.length>=3){
        const half=Math.floor(inline.length/2);
        groups=[inline.slice(0,half),inline.slice(half,half+1),inline.slice(half+1)];
      }
      if(groups) {
        const widths=groups.map(g=>g.reduce((s,t)=>s+t.cat.weight,0)*pitch);
        if(widths.reduce((s,w)=>s+w,0)+(groups.length-1)*14<=span){
          const firstEnd=from+widths[0], last=groups.length-1, lastStart=to-widths[last];
          allocateSpanBoxes(groups[0],from,firstEnd,cy,hh,pitch,true);
          if(groups.length===3) {
            const mid=clamp((from+to)*.5-widths[1]*.5,firstEnd+6,lastStart-6-widths[1]);
            allocateSpanBoxes(groups[1],mid,mid+widths[1],cy,hh,pitch,true);
          }
          allocateSpanBoxes(groups[last],lastStart,to,cy,hh,pitch,true);
          return;
        }
      }
    }
    allocateSpanBoxes(inline,from,to,cy,hh,pitch,true);
  }

  // A hanging quote may be further from the text than the following
  // parenthesis or full stop. Preserve its physical position, but present
  // body text to search and selection in the source unit's own code-point
  // order. Never infer an owner from a nearby mark or number.
  function readingOrder(tokens) {
    const last=new Map(), unordered=new Set();
    for(const {word:w} of tokens) {
      if (w?.role!=='body' || !Number.isInteger(w.start) || w.unit==null) continue;
      if (last.get(w.unit)>w.start) unordered.add(w.unit);
      last.set(w.unit,w.start);
    }
    if (!unordered.size) return tokens;
    const arranged=tokens.slice();
    for(const unit of unordered) {
      const positions=[];
      for(let i=0;i<tokens.length;i++){
        const w=tokens[i].word;
        if (w?.role==='body' && w.unit===unit && Number.isInteger(w.start)) positions.push(i);
      }
      const section=positions.map(i=>tokens[i]).sort((a,b)=>a.word.start-b.word.start);
      positions.forEach((at,j)=>arranged[at]=section[j]);
    }
    return arranged;
  }

  function decode(page,readRuns) {
    if (!page || page.v!==VERSION || !Number.isInteger(page.n) || page.n<0 ||
        !Array.isArray(page.lines) || !Array.isArray(page.chapters) ||
        ![page.baseEm,page.gutter,page.lineStep].every(Number.isFinite) ||
        typeof readRuns!=='function') throw Error('无效版次或印刷数据');
    const {n,lines,chapters,gutter}=page;
    // Emit in reading order, retaining only ephemeral references to
    // corresponding printed rows for highlighting and synthetic excerpts.
    const rows=[],rowFor=[],words=[],boxes=[],printed=[],chapterWords=[];
    const caps=dropCaps(page);
    const order=lines.map((line,i)=>{
      const column=line.col===2 ? (line.cy<400 ? -1 : 2) : line.col;
      return {column,cy:line.cy,i};
    }).sort((a,b)=>a.column-b.column || a.cy-b.cy || a.i-b.i);
    function emit(tokens,row,lineNo){
      const rendered=[];
      for(const tok of tokens) {
        const w=tok.word;
        if (!w) continue;
        if (!w.box) throw Error('未完成印字 '+n);
        w.lineNo=lineNo;
        if (row) {
          row.members.push(words.length);
          if (w.role==='body') row.anchors.push(words.length);
        }
        rowFor.push(row);
        words.push(w);
        boxes.push(w.box);
        rendered.push(w);
      }
      return rendered;
    }
    for(const {i} of order) {
      const l=lines[i];
      for(let c=0;c<chapters.length;c++) {
        const ch=chapters[c];
        if (ch.line!==i) continue;
        const {left,right,top,bottom}=caps[c];
        const seq=compose(readRuns(ch,page),ch.col,true);
        allocateSpanBoxes(seq,left,right,(top+bottom)*.5,(bottom-top)*.5,
          (right-left)/seq.length,true);
        chapterWords[c]=emit(seq,null,i);
      }
      const seq=compose(readRuns(l,page),l.col,false);
      fillLine(page,l,seq);
      const row=asBody(l) ? {
        column:l.col,row:l.row,key:l.col+':'+l.row,anchors:[],members:[],
        first:words.length,left:l.left,right:l.right,centerY:l.centerY,
      } : null;
      const arranged=readingOrder(seq);
      const tree=emit(arranged,row,i);
      const rendered=arranged===seq ? tree : seq.filter(t=>t.word).map(t=>t.word);
      if (row) {row.last=words.length-1; rows.push(row);}
      printed[i]={col:l.col,row:l.row,left:l.left,right:l.right,centerY:l.centerY,
        style:l.style,from:l.from,to:l.to,cy:l.cy,hh:l.hh,words:rendered};
    }
    const p=[n,PAGE_WIDTH,PAGE_HEIGHT,boxes];
    p.print={words,rows:{rows,rowFor,gutter},lines:printed,chapters:chapterWords};
    p.tags=words;
    return p;
  }

  return Object.freeze({VERSION,PRINT_WIDTH,PRINT_VIEW,BODY_EM,PAGE_WIDTH,PAGE_HEIGHT,decode});
});

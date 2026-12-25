/* Reader rules and isolated intent state. No DOM, globals, or storage access. */
(function (root) {
  'use strict';
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function environment({v25, coarse, ua, host}) {
    // Android browser compositors can drop large transformed paper tiles even
    // with a fine primary pointer. This hint never grants a host capability.
    return {
      flatTouch: v25 && (coarse || /Android/i.test(ua)),
      desktop: /Windows|Macintosh|CrOS|Linux (x86_64|i[36]86)/i.test(ua),
      native: host === true
    };
  }

  function showCase({w, h}, {flatTouch, desktop}, multiple = false) {
    return multiple || (w >= 600 && (!flatTouch || (desktop && w >= 720) || (w >= 960 && w > h)));
  }

  // The physical binding has one width, even at the first and last notch.
  function boardLayout(bounds, cut) {
    const left = bounds.leftExtent + 7 + (cut - bounds.leftExtent - bounds.rightExtent) / 2;
    return {left, width:960 + cut + 14, top:-6, bottom:714};
  }

  function boardPose(board, {w, h}, x, y, scale) {
    if (!board) return null;
    const ox = x - board.left * scale, oy = y + board.top * scale;
    return {...board, ox, oy, scale, whole:ox >= -1 && ox + board.width * scale <= w + 1 &&
      oy >= -1 && y + board.bottom * scale <= h + 1};
  }

  function visibleFrame({w,h}, rect, viewport) {
    const left = viewport ? clamp(viewport.offsetLeft - rect.left, 0, w) : 0;
    const top = viewport ? clamp(viewport.offsetTop - rect.top, 0, h) : 0;
    const right = viewport ? clamp(viewport.offsetLeft + viewport.width - rect.left, left, w) : w;
    const bottom = viewport ? clamp(viewport.offsetTop + viewport.height - rect.top, top, h) : h;
    return right > left && bottom > top ? {left, top, right, bottom, w:right-left, h:bottom-top} : null;
  }

  function fit({w,h}, envelope) {
    const narrow = w < 560;
    return Math.min((w - (narrow ? 30 : 120)) / (envelope.right - envelope.left),
                    (h - (narrow ? 38 : 120)) / envelope.bottom);
  }

  function initialPosition({saved, first, last, delivered, spread:explicit, page}) {
    let spread = Number.isFinite(saved?.spread) ? clamp(saved.spread & ~1, first, last) : first;
    // Progressive loading may have clamped the spread. Keep its saved camera.
    if (Number.isInteger(delivered)) spread = delivered;
    let readingSide = saved?.page === spread ? 0 : 1;
    if (Number.isInteger(explicit)) {
      spread = clamp(explicit & ~1, first, last);
      saved = null;
      readingSide = 1;
    }
    if (Number.isInteger(page)) readingSide = page & 1;
    return {saved, spread, readingSide};
  }

  function bookmark({spread, readingSide, last, pose, location, bookName, precise, edition}) {
    return {spread, page:Math.min(spread + readingSide, last), zoom:pose.zoom,
      centerX:pose.cx, centerY:pose.cy, focus:pose.focus, bookName, ref:location.ref,
      explicitRef:!!precise && precise.page === location.page, edition};
  }

  // The caller owns the clock, paper and interaction state. One job may be
  // waiting for a timer, idle slot or pack. A late pack never rearms an old job.
  function warmQueue({later, clear, idle, drop, now}) {
    let active = null, failures = 0;
    function stop() {
      const old = active;
      active = null;
      if (old?.timer != null) clear(old.timer);
      if (old?.slot != null) {
        try { drop(old.slot); } catch { failures++; }
      }
    }
    function start({work, live, busy, preload}) {
      stop();
      const job = active = {};
      function failed() {
        if (active === job) { failures++; stop(); }
      }
      function arm() {
        if (active !== job) return;
        job.timer = null;
        try {
          if (!live()) return stop();
          job.slot = idle(slice, preload ? 48 : undefined);
        } catch { failed(); }
      }
      function slice(deadline) {
        if (active !== job) return;
        job.slot = null;
        try {
          if (!live()) return stop();
          if (busy()) { job.timer = later(arm, preload ? 240 : 600); return; }
          const end = now() + 5;
          job.steps ??= work();
          while ((deadline.didTimeout || deadline.timeRemaining() > 1) && now() < end) {
            const step = job.steps.next();
            if (step.done) return stop();
            if (step.value) { step.value.then(arm, failed); return; }
          }
          arm();
        } catch { failed(); }
      }
      job.timer = later(arm, preload ? 290 : 700);
    }
    return {start, stop, failures:()=>failures};
  }

  // Own the pair and the delayed single-click action together. Neither
  // scheduler cancellation nor DOM visibility alone proves a callback is live.
  function shelfTaps({later, clear, hide}) {
    let previous = null, timer = null;
    function reset() {
      previous = null;
      if (timer !== null) clear(timer);
      timer = null;
    }
    function tap({x, y, t, pointerType, scale, spread, defer}) {
      const last = previous, pt = pointerType || 'mouse';
      reset();
      if (last && last.pt === pt && last.spread === spread && last.scale === scale &&
          t > last.t && t - last.t <= 335 &&
          Math.hypot(x - last.x, y - last.y) <= (pt === 'mouse' ? 12 : 30)) return 'show';
      const current = previous = {x, y, t, pt, scale, spread};
      if (!defer) return 'pass';
      timer = later(() => {
        if (previous !== current) return;
        reset();
        hide(spread);
      }, 340);
      return 'defer';
    }
    return {reset, tap};
  }

  // Compare the live request, not just its destination. A user can leave
  // and return to A before the first response for A has finished.
  function handoff() {
    let active = null;
    function cancel() {
      const pending = active !== null;
      active = null;
      return pending;
    }
    function begin() {
      const request = active = {};
      return () => active === request && cancel();
    }
    return {begin, cancel};
  }

  function edgeLine(words,end){
    const edge=words.reduce((a,b)=>(end?b.y+b.h>a.y+a.h:b.y<a.y)?b:a);
    const mid=edge.y+edge.h/2,tolerance=Math.max(4,edge.h*.55);
    let top=edge.y,bottom=edge.y+edge.h;
    for(const word of words){
      if(Math.abs(word.y+word.h/2-mid)>tolerance)continue;
      top=Math.min(top,word.y);bottom=Math.max(bottom,word.y+word.h);
    }
    return {at:end?bottom:top,half:(bottom-top)/2};
  }

  // A line owns its print column. Never let a hanging mark cross the
  // page midpoint and become a neighbour's first/last word. Full-width
  // headings and running heads (column 2) are not reading stops.
  function printedColumns(commands,side,profile){
    if(!commands?.length||!profile)return [];
    const width=profile.PRINT_WIDTH*Math.min(480/profile.PAGE_WIDTH,704/profile.PAGE_HEIGHT);
    const groups=[0,1].map(()=>({inkLeft:Infinity,inkRight:-Infinity,top:Infinity,bottom:-Infinity,
      start:Infinity,end:-Infinity,words:[]}));
    const header=[],offset=side*480;
    function include(a,c){
      a.inkLeft=Math.min(a.inkLeft,c.x+offset);
      a.inkRight=Math.max(a.inkRight,c.x+c.w+offset);
    }
    for(const c of commands){
      if(!c.physicalInk||c.hideHatch||![c.x,c.y,c.w,c.h].every(Number.isFinite))continue;
      if(c.role==='other'&&c.y>=0&&c.y<90&&c.h>=5&&c.h<=18&&/[\d\u3400-\u9fff]/u.test(c.text))header.push(c);
      const a=groups[c.printColumn];
      if(!a)continue;
      if(c.inkExtras)for(const extra of c.inkExtras){
        if(!extra.hideHatch&&groups[extra.printColumn])include(groups[extra.printColumn],extra);
      }
      if(!['body','verse','heading','chapter'].includes(c.role)){
        if(Number.isInteger(c.inkOwner))include(a,c);
        continue;
      }
      include(a,c);
      a.top=Math.min(a.top,c.y);a.bottom=Math.max(a.bottom,c.y+c.h);
      if(c.role==='body')a.words.push(c);
      // Headings and small psalm superscriptions have their own measure.
      // Reserve room for the dropped chapter number but keep this edition's
      // regular text measure even on a short last line or an indented poem.
      if(c.role!=='heading'&&!c.superscription){
        a.start=Math.min(a.start,c.x+offset);a.end=Math.max(a.end,c.x+c.w+offset);
      }
    }
    const pageTop=Math.min(...groups.map(a=>a.top));
    const headerTop=Math.min(...header.filter(c=>c.y+c.h<pageTop+1).map(c=>c.y));
    const columns=[];
    groups.forEach(({words,start,end,...a},col)=>{
      if(!words.length)return;
      const first=edgeLine(words,false),last=edgeLine(words,true);
      const entryTop=Number.isFinite(headerTop)?headerTop:Math.max(0,a.top-first.half*3);
      const middle=Number.isFinite(start)?(start+end)/2:(a.inkLeft+a.inkRight)/2;
      const left=middle-width/2;
      columns.push({...a,id:side*2+col,side,left,right:left+width,first,last,headerTop,entryTop});
    });
    return columns;
  }

  // Only the viewport and the edition set the scale. Optical overhang may
  // translate the camera inside its margins; it never changes the scale.
  function columnFrame(lane,v,wide,profile,minScale,maxScale){
    const rule=wide?profile.PRINT_VIEW.wide:profile.PRINT_VIEW.narrow;
    const scale=clamp(v.w*rule.share/(lane.right-lane.left),minScale,maxScale);
    const x=columnX(lane,v,rule.center,scale);
    return {scale,x};
  }
  function columnX(lane,v,center,scale){
    const nominal=v.left+v.w*center-(lane.left+lane.right)*scale/2;
    const space=v.w-(lane.inkRight-lane.inkLeft)*scale;
    if(space<0)return v.left+6-lane.left*scale;
    const pad=Math.min(6,space/2);
    return clamp(nominal,v.left+pad-lane.inkLeft*scale,v.left+v.w-pad-lane.inkRight*scale);
  }


  const api = Object.freeze({printedColumns, columnFrame, columnX, shelfTaps, handoff, environment, showCase, boardLayout, boardPose, visibleFrame, fit, warmQueue,
    initialPosition, bookmark});
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.V25ReaderCore = api;
})(globalThis);

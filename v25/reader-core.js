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

  const api = Object.freeze({shelfTaps, handoff, environment, showCase, boardLayout, boardPose, visibleFrame, fit, warmQueue,
    initialPosition, bookmark});
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.V25ReaderCore = api;
})(globalThis);

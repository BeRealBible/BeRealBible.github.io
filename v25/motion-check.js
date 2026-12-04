/* Opt-in, in-memory diagnostics. No network calls, persistence, device
   identification, scripture/DOM text inspection or reading-history access. */
(()=>{
  'use strict';
  if(new URLSearchParams(location.search).get('motioncheck')!=='1')return;
  const doc=document,win=window,root=doc.documentElement,now=()=>performance.now();
  const stats={load:null,opening:null,jump:null};
  let stage,rootWatch,stageWatch,active,raf=0,watchdog=0,timeout=0,stopped=false,ready=false,reason='';
  let panel,report,copy,note;
  const ms=n=>Math.round(n)+'ms';
  function row(result){
    if(!result)return '待测';
    if(typeof result==='string')return result;
    const {duration,first,gaps,state}=result;
    const sorted=gaps.slice().sort((a,b)=>a-b),n=sorted.length;
    return state+' · '+ms(duration)+'；首回调 '+(first===null?'无':ms(first))+'；'+
      (n?'P95 '+ms(sorted[Math.ceil(.95*n)-1])+'、最长 '+ms(sorted[n-1])+'、≥50ms '+sorted.filter(v=>v>=50).length+'/'+n+' 段':'回调间隔样本不足');
  }
  function text(){
    return ['纸质圣经 · 本机动效自检','打开网址至书页就绪：'+(stats.load===null?'未测到':typeof stats.load==='number'?ms(stats.load):stats.load),
      '开书：'+row(stats.opening),'跨章/卷：'+row(stats.jump),
      reason||'可用目录跨章或跨卷一次；空闲时不采帧。','指标是浏览器主线程回调间隔，不是 GPU 帧率。'].join('\n');
  }
  function show(){
    if(!doc.body)return;
    if(!panel){
      panel=doc.createElement('details');panel.id='v25-motion-check';
      panel.style.cssText='position:fixed;left:max(8px,env(safe-area-inset-left));top:max(8px,env(safe-area-inset-top));z-index:11000;max-width:min(86vw,30em);padding:5px 9px;border:1px solid #978875;border-radius:6px;background:#fffdf4;color:#40352b;font:13px/1.5 system-ui,sans-serif;text-align:left';
      const heading=doc.createElement('summary');heading.textContent='本机自检';heading.style.cursor='pointer';panel.append(heading);
      report=doc.createElement('pre');report.style.cssText='white-space:pre-wrap;font:inherit;margin:6px 0';panel.append(report);
      note=doc.createElement('small');note.textContent='仅在本页计算，不会上传。';panel.append(note,doc.createElement('br'));
      copy=doc.createElement('button');copy.type='button';copy.textContent='复制结果';
      copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(text());note.textContent='已复制；没有自动发送。';}
        catch{note.textContent='不能自动复制，请自行选中上面的结果。';}});panel.append(copy);
      const close=doc.createElement('button');close.type='button';close.textContent='关闭自检';
      close.addEventListener('click',()=>{stop('已关闭');panel.remove();});panel.append(close);doc.body.append(panel);
    }
    report.textContent=text();
  }
  function haltCapture(label){
    if(!active)return;
    if(raf)win.cancelAnimationFrame(raf);raf=0;win.clearTimeout(watchdog);
    const a=active;active=null;
    stats[a.kind]={duration:now()-a.start,first:a.first,gaps:a.gaps,state:label};
  }
  function stop(message){
    if(stopped)return;stopped=true;reason=message;haltCapture('未完成');
    win.clearTimeout(timeout);win.clearTimeout(watchdog);
    rootWatch?.disconnect();stageWatch?.disconnect();
    doc.removeEventListener('DOMContentLoaded',mount);doc.removeEventListener('visibilitychange',background);
    win.removeEventListener('pagehide',background);
    if(ready)show();
  }
  function background(e){if(e.type==='pagehide'||doc.hidden)stop('页面退到后台，已停止测量。');}
  function start(kind){
    if(stopped||active||stats[kind])return;
    const a=active={kind,start:now(),first:null,last:null,gaps:[]};
    const sample=()=>{if(active!==a||stopped)return;const t=now();
      if(a.last===null)a.first=t-a.start;else if(a.gaps.length<2400)a.gaps.push(t-a.last);
      a.last=t;raf=win.requestAnimationFrame(sample);};
    raf=win.requestAnimationFrame(sample);watchdog=win.setTimeout(()=>stop('本段超过15秒，已停止测量。'),15000);
  }
  const hasEdge=()=>Array.from(stage.children).some(el=>el.classList.contains('v25-jump-edge')||el.classList.contains('v25-packet-view'));
  function inspect(records=[]){
    if(stopped)return;
    const open=stage.hasAttribute('data-v25-opening');
    if(open&&!stats.opening)start('opening');
    else if(!open&&active?.kind==='opening')haltCapture('已结束');
    const layout=root.dataset.ruleLayout;
    if(!ready&&(layout==='ready'||layout==='unavailable')){
      ready=true;stats.load=layout==='unavailable'?'加载未成功':msAtReady();
      if(layout==='unavailable'){stop('未就绪，已停止测量。');return;}
      if(!open&&!stats.opening)stats.opening='未检测到动效（可能为直接显示）';
    }
    if(ready&&!open&&!stats.jump){
      const changed=records.some(r=>r.attributeName==='data-jump-state');
      const state=stage.dataset.jumpState;
      if((state==='running'||state==='switching'||active?.kind==='jump')&&active?.kind!=='opening'){
        if(!active)start('jump');
        if(state==='cancelled'||(state==='committed'&&!hasEdge())){
          haltCapture(state==='cancelled'?'已取消':'已结束');stop('本次测量已完成。');return;
        }
      }else if(changed&&state==='committed'){
        stats.jump='直接切换，未检测到跨页动效';stop('本次测量已完成。');return;
      }
    }
    if(ready&&!active)show();
  }
  let sawBoot=false;
  function msAtReady(){return sawBoot?Math.round(now()):'自检晚于书页就绪，未测量';}
  function mount(){
    if(stopped||stage)return;stage=doc.getElementById('stage');if(!stage)return;
    sawBoot=!['ready','unavailable'].includes(root.dataset.ruleLayout);
    rootWatch=new win.MutationObserver(inspect);rootWatch.observe(root,{attributes:true,attributeFilter:['data-rule-layout']});
    stageWatch=new win.MutationObserver(inspect);stageWatch.observe(stage,{attributes:true,attributeFilter:['data-v25-opening','data-jump-state'],childList:true});
    timeout=win.setTimeout(()=>stop('自检窗口已结束。'),90000);inspect();
  }
  if(doc.hidden)return;
  doc.addEventListener('visibilitychange',background);win.addEventListener('pagehide',background);
  if(doc.getElementById('stage'))mount();else doc.addEventListener('DOMContentLoaded',mount,{once:true});
})();

/* Web paper only. Let CSS fall back locally; never enumerate, probe or fetch fonts. */
(function(win){
  'use strict';
  const key='paper:v25:print-font:1';
  const faces={
    song:{name:'原版宋体',family:''},
    sans:{name:'系统黑体',family:'"PingFang SC","Microsoft YaHei","Noto Sans CJK SC","Noto Sans SC",sans-serif'},
    kai:{name:'楷体优先',family:'KaiTi,STKaiti,"Kaiti SC","Kaiti TC","DFKai-SB"'}
  };
  let current='song',restored=false;
  function restore(){
    if(restored)return;
    restored=true;
    let value;
    try{value=win.localStorage.getItem(key);}catch{return;}
    if(Object.hasOwn(faces,value))current=value;
  }
  function panel(host,refresh){
    restore();
    const group=host.querySelector('.rd-print-options'),status=host.querySelector('#rd-print-status');
    const sample=host.querySelector('.rd-print-example'),hint=host.querySelector('#rd-hint');
    // The shared sheet closes its details on each open. No app font files or
    // license notices are shipped here; keep just the inert disclosure node.
    const notices=host.querySelector('details');
    if(notices){notices.hidden=true;notices.replaceChildren();}
    hint.textContent='只换纸页正文汉字，保留原书分页和断行。系统字体因设备而异，缺少楷体时沿用宋体。';
    const buttons=Object.entries(faces).map(([id,face])=>{
      const button=host.ownerDocument.createElement('button');
      button.type='button';button.dataset.printFont=id;button.textContent=face.name;
      button.onclick=()=>{
        const changed=current!==id;
        current=id;
        try{win.localStorage.setItem(key,id);status.textContent='';}
        catch{status.textContent='未能记住字体，本次阅读仍可使用。';}
        if(changed)win.dispatchEvent(new Event('v25-print-change'));
        refresh();
      };
      group.append(button);return button;
    });
    return flow=>{
      host.hidden=flow;
      if(flow)return;
      for(const btn of buttons)btn.setAttribute('aria-pressed',String(btn.dataset.printFont===current));
      const family=faces[current].family;
      sample.style.fontFamily=(family?family+',':'')+'"SimSun","Songti SC","Noto Serif CJK SC","PaperSerif","PaperRares",serif';
    };
  }
  win.V25PrintFonts={panel,restore,get current(){return current;},get family(){return faces[current].family;},
    get label(){return faces[current].name;}};
})(window);

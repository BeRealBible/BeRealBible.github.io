/* A single live reader and up to four resting spreads on one PC table.
   Coordinates are measured from the rigid cover, not the moving paper spine. */
(() => {
  'use strict';
  const places=['中间','上方','左边','右边','下方'];
  const axes=[[0,0],[0,-1],[-1,0],[1,0],[0,1]];
  const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
  const label=row=>(row.bookName||row.bookCode||'圣经')+' '+(row.ref||'卷首');
  const el=(tag,cls,parent,text)=>{
    const n=document.createElement(tag);n.className=cls;if(text)n.textContent=text;
    if(tag==='button')n.type='button';parent.append(n);return n;
  };
  const paths={
    more:'M5 12h.01M12 12h.01M19 12h.01',
    swap:'M3 7h17l-4-4M21 17H4l4 4',
    copy:'M4 4h10a2 2 0 0 1 2 2v3M4 4v14a2 2 0 0 0 2 2h9M4 4h3v16M12 14h10m-5-5v10',
    float:'M13 5H4v15h15v-9M11 13 21 3m-7 0h7v7',
    close:'M6 6l12 12M6 18 18 6',
    others:'M5 8H3v13h13v-2M8 3h13v13H8zM12 7l5 5m0-5-5 5',
    back:'M9 5 3 11l6 6M3 11h12a6 6 0 0 1 6 6v2',
    desk:'M9 2h6v5H9zM9 17h6v5H9zM1 9.5h6v5H1zM9 9.5h6v5H9zM17 9.5h6v5h-6z',
    book:'M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14',
    center:'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M9 9h6v6H9z',
    up:'M12 20V4m-7 7 7-7 7 7',left:'M20 12H4m7-7-7 7 7 7',
    right:'M4 12h16m-7-7 7 7-7 7',down:'M12 4v16m-7-7 7 7 7-7'
  };
  function button(parent,cls,icon,text){
    const b=el('button',cls,parent,text),ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    path.setAttribute('d',paths[icon]);svg.append(path);b.prepend(svg);
    return b;
  }
  window.V25PcDesk=({stage,surface,history,storage,initial,liveId,camera,activate,overview,fit,
    paint,float,feedback,delivery,canSwitch,interrupt,first,last})=>{
    const scope=window.V25Account?.usingProfile&&window.V25Account.notesScope;
    const key='paper-bible-pc-desk-v1'+(scope?':'+scope:'');
    const slots=Array(5).fill(null),frames=[],rows=history.list();
    let active=0,sequence=0,owner=null,autoTimer;
    const valid=r=>r&&Number.isInteger(r.page)&&r.page>=first&&r.page<=last;
    const find=id=>rows.find(r=>r.id===id&&valid(r));
    let saved;
    try{saved=JSON.parse(storage?.getItem(key));}catch{}
    const current=find(liveId||history.attach(initial)?.id)||{...initial,id:null};
    // Persist only history IDs. Never import another profile's coordinates.
    const restored=!!current.id&&Array.isArray(saved?.ids)&&saved.ids.length===5&&saved.ids.includes(current.id)&&!!find(saved.ids[0]);
    if(restored){
      saved.ids.forEach((id,i)=>{if(id&&saved.ids.indexOf(id)===i)slots[i]=find(id)||null;});
      active=slots.indexOf(current);
    }else{
      slots[0]=current;
      for(const row of rows)if(row!==current&&valid(row)&&slots.includes(null))slots[slots.indexOf(null)]=row;
    }
    const multiple=()=>slots.slice(1).some(Boolean);
    const ids=()=>slots.map(row=>row?.id||null);
    const offset=(i,j,width)=>[(axes[i][0]-axes[j][0])*(width+58),(axes[i][1]-axes[j][1])*778];
    function bounds(c){
      let left=0,right=0,top=0,bottom=0;
      slots.forEach((row,i)=>{
        if(!row)return;
        const [dx,dy]=offset(i,active,c.width);
        left=Math.min(left,dx);right=Math.max(right,dx);top=Math.min(top,dy);bottom=Math.max(bottom,dy);
      });
      right+=c.width;bottom+=720;
      const scale=Math.max(.02,Math.min(c.fit,(c.w-44)/(right-left),(c.h-78)/(bottom-top)));
      return {left,right,top,bottom,scale,x:(c.w-(right+left)*scale)/2,y:(c.h-40-(bottom+top)*scale)/2};
    }
    function rect(i,c){
      const [dx,dy]=offset(i,active,c.width);
      const x=c.x+dx*c.scale,y=c.y+dy*c.scale,w=c.width*c.scale,h=720*c.scale;
      const area=Math.max(0,Math.min(c.w,x+w)-Math.max(0,x))*Math.max(0,Math.min(c.h,y+h)-Math.max(0,y));
      return {x,y,w,h,area};
    }
    function constrain(c){
      const b=bounds(c),s=c.scale;
      // Allow centring every occupied seat, even at whole-desk zoom.
      const padX=Math.min(c.w/2,c.width*s/2+18),padY=Math.min(c.h/2,360*s+18);
      const x=clamp(c.x,padX-b.right*s,c.w-padX-b.left*s);
      const y=clamp(c.y,padY-b.bottom*s,c.h-padY-b.top*s);
      // Empty corners of the cross must not let the user lose the entire desk.
      let nearest=null;
      slots.forEach((row,i)=>{
        if(!row)return;
        const r=rect(i,{...c,x,y}),mx=Math.min(80,r.w/2),my=Math.min(70,r.h/2);
        const dx=clamp(r.x,mx-r.w,c.w-mx)-r.x,dy=clamp(r.y,my-r.h,c.h-my)-r.y;
        const distance=Math.hypot(dx,dy);
        if(!nearest||distance<nearest.distance)nearest={x:x+dx,y:y+dy,distance};
      });
      return nearest;
    }
    function remember(){
      history.retain(ids().filter(Boolean));
      if(!slots[0]?.id)return;
      try{storage?.setItem(key,JSON.stringify({ids:ids()}));}catch{}
    }
    const menu=el('div','pd-menu',stage.parentElement);
    menu.hidden=true;menu.setAttribute('role','group');menu.setAttribute('aria-label','书桌操作');
    const closeMenu=()=>{
      if(owner!=null)frames[owner].button.setAttribute('aria-expanded','false');
      owner=null;menu.hidden=true;
    };
    function drop(f){
      f.ink=null;f.pending=null;f.dispose?.();f.dispose=null;f.skin.replaceChildren();f.skin.hidden=true;
    }
    function createFrame(i){
      const node=el('div','pd-seat',surface);node.dataset.pdSlot=String(i);
      const skin=el('div','pd-skin',node);skin.hidden=true;
      const more=button(node,'pd-more','more');
      more.setAttribute('aria-expanded','false');more.setAttribute('aria-haspopup','true');
      more.onclick=()=>owner===i?closeMenu():showMenu(i);
      return {node,button:more,skin};
    }
    function load(row){
      const spread=row.page&~1;
      return delivery&&!delivery.ready(delivery.pagesFor(spread))?delivery.ensure(delivery.pagesFor(spread)):null;
    }
    function rest(f,row,i){
      const ink=row.id+':'+row.page+':'+row.bookCode;
      if(f.ink===ink)return;
      drop(f);f.skin.hidden=false;f.ink=ink;
      const draw=()=>{
        if(f.ink!==ink||f.pending!==draw||active===i)return;
        f.pending=null;
        f.skin.textContent='';
        f.dispose=paint(f.skin,row,i);
      };
      f.pending=draw;
      const pending=load(row);
      if(!pending){draw();return;}
      const status=el('span','pd-loading',f.skin,'正在载入 '+label(row));
      pending.then(draw,()=>{if(f.ink===ink)status.textContent='点击重试 · '+label(row);});
    }
    function layout(){
      const c=camera();
      slots.forEach((row,i)=>{
        const f=frames[i];
        if(!row){if(!f.node.hidden){f.node.hidden=true;drop(f);}return;}
        const r=rect(i,c);
        f.node.hidden=false;
        const show=r.x<c.w+32&&r.x+r.w>-32&&r.y<c.h+32&&r.y+r.h>-32;
        f.node.style.visibility=show?'visible':'hidden';
        f.node.style.transform='translate('+r.x+'px,'+r.y+'px)';
        f.node.style.width=r.w+'px';f.node.style.height=r.h+'px';
        f.node.toggleAttribute('data-active',i===active);
        if(i===active){if(f.ink)drop(f);}
        else if(show&&!stage.hasAttribute('data-v25-opening')){
          rest(f,row,i);
          f.skin.style.width=c.width+'px';f.skin.style.transform='scale('+c.scale+')';
        }
      });
    }
    function changed(){
      stage.dataset.deskCount=String(slots.filter(Boolean).length);
      stage.dataset.deskActive=String(active);
      slots.forEach((row,i)=>{
        if(!row)return;
        const f=frames[i],name=places[i]+' · '+label(row);
        f.node.dataset.historyId=row.id||'';f.node.dataset.page=String(row.page);
        f.button.title=name+' · 书桌操作';f.button.setAttribute('aria-label',name+' 的书桌操作');
      });
      remember();layout();
    }
    function cancel(){clearTimeout(autoTimer);sequence++;closeMenu();}
    function switchTo(i,{center=false,update,done}={}){
      const row=slots[i];if(!row)return;
      cancel();const token=sequence;
      function apply(){
        if(sequence!==token||slots[i]!==row)return;
        const c=camera(),origin=rect(i,c);
        interrupt();
        update?.();
        active=slots.indexOf(row);
        activate(row,origin,center);
        changed();done?.();
      }
      const pending=load(row);
      if(!pending)apply();
      else pending.then(apply,()=>{if(token===sequence)feedback('书页未能载入，请重试');});
    }
    function auto(){
      clearTimeout(autoTimer);
      if(!multiple())return;
      autoTimer=setTimeout(()=>{
        if(!canSwitch()||owner!=null)return;
        const c=camera();let best=active,area=rect(active,c).area;
        slots.forEach((row,i)=>{
          if(!row)return;
          const a=rect(i,c).area;
          if(a>area+1){best=i;area=a;}
        });
        if(best!==active)switchTo(best);
      },85);
    }
    function remove(i){
      if(!multiple()){feedback('书桌上至少保留一本圣经');return;}
      const next=i===0?slots.findIndex((r,j)=>r&&j>0):0;
      const update=()=>{
        if(i===0)slots[0]=slots[next];
        slots[i===0?next:i]=null;drop(frames[i===0?next:i]);
      };
      const before=camera(),all=before.scale<=bounds(before).scale+.0001;
      if(i===active||i===0&&active===next){
        switchTo(next,{center:!all,update,done:()=>{if(all)overview();else if(!multiple())fit();}});
      }else{
        const c=camera(),r=rect(active,c);
        update();changed();
        if(all)overview();else if(!multiple())fit();
        else if(!r.area)auto();
      }
    }
    function closeOthers(i){
      const keep=slots[i];
      if(!keep||!multiple())return;
      // Use the menu owner, not the currently focused book. Wait for its
      // pages before removing any seats, then persist just the final layout.
      switchTo(i,{update:()=>{slots.fill(null);slots[0]=keep;},done:fit});
    }
    function swap(i,j){
      if(!slots[i]||!slots[j]||i===j)return;
      cancel();interrupt();
      const c=camera(),live=slots[active],r=rect(active,c);
      [slots[i],slots[j]]=[slots[j],slots[i]];
      const next=slots.indexOf(live);
      if(next!==active){
        const target=rect(next,c);active=next;
        activate(live,target,false);
        if(!target.area&&r.area)overview();
      }
      changed();
    }
    function addCopy(i){
      const row=slots[i],empty=slots.indexOf(null);
      if(empty<0){float(row);return;}
      const create=()=>{
        if(!row.id){
          const primary=history.duplicate(row);
          if(!primary)return;
          slots[i]=primary;remember();
        }
        const copy=history.duplicate(row);
        if(!copy)return;
        slots[empty]=copy;changed();
        switchTo(empty,{done:overview});
      };
      if(i===active)create();else switchTo(i,{done:create});
    }
    function navigate(row){
      if(!valid(row))return;
      const i=slots.findIndex(r=>r?.id===row.id),target=i>=0?i:slots.indexOf(null);
      if(target<0){float(row);return;}
      if(i<0){slots[target]=row;changed();}
      switchTo(target,{center:true});
    }
    function showMenu(i,exchange=false){
      closeMenu();owner=i;const row=slots[i],anchor=frames[i].button;
      if(!row)return;
      clearTimeout(autoTimer);
      anchor.setAttribute('aria-expanded','true');
      menu.replaceChildren();menu.hidden=false;
      el('strong','pd-title',menu,exchange?'交换位置':places[i]+' · '+label(row));
      const item=(icon,name,fn)=>{
        const b=button(menu,'pd-action',icon,name);
        b.dataset.action=icon;
        b.onclick=()=>{closeMenu();fn();};return b;
      };
      if(exchange){
        const directions=['center','up','left','right','down'];
        slots.forEach((other,j)=>{if(other&&i!==j)item(directions[j],places[j]+' · '+label(other),()=>swap(i,j));});
        item('back','返回',()=>showMenu(i));
      }else{
        if(multiple())item('swap','交换位置',()=>showMenu(i,true));
        if(slots.includes(null))item('copy','另开一本',()=>addCopy(i));
        else item('float','在浮窗打开',()=>addCopy(i));
        if(multiple()){
          item('close','关闭此书',()=>remove(i));
          item('others','关闭其他',()=>closeOthers(i));
        }
      }
      const a=anchor.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight;
      menu.style.left=clamp(a.left+a.width/2-w/2,6,innerWidth-w-6)+'px';
      menu.style.top=clamp(a.bottom+h+10<innerHeight?a.bottom+5:a.top-h-5,6,innerHeight-h-6)+'px';
      menu.querySelector('button')?.focus({preventScroll:true});
    }
    for(let i=0;i<5;i++)frames.push(createFrame(i));
    document.addEventListener('pointerdown',e=>{
      if(!menu.contains(e.target)&&!e.target.closest('.pd-more'))closeMenu();
    },true);
    window.V25OverlayBack.register(menu,{layer:80,active:()=>!menu.hidden,dismiss:closeMenu});
    const zoomPanel=document.getElementById('pcz-panel');
    if(zoomPanel){
      const actions=el('div','pd-actions',zoomPanel);
      for(const [icon,name,fn] of [['desk','全书桌',overview],['book','当前书',fit],['copy','另开一本',()=>addCopy(active)]]){
        const btn=button(actions,'',icon,name);
        btn.onclick=()=>{document.querySelector('.pcz-button').click();fn();};
      }
    }
    // The history shelf may delete or restore a trail independently of
    // closing a seat. Do not silently fill a deliberately vacated seat.
    new MutationObserver(()=>{
      const list=history.list();
      for(let i=0;i<slots.length;i++){
        const row=slots[i];if(!row?.id)continue;
        const latest=list.find(e=>e.id===row.id);
        if(!latest){
          if(multiple())remove(i);
          else{row.id=null;changed();}
        }else if(i!==active&&valid(latest)&&(row.page!==latest.page||row.ref!==latest.ref)){
          slots[i]=latest;changed();
        }
      }
    }).observe(document.getElementById('rh-recent'),{childList:true});
    return {start:changed,layout,auto,navigate,cancel,closeMenu,multiple,bounds,constrain,restored,
      initial:()=>slots[active],
      update(row){
        if(!row)return;
        // An explicit history choice in the flowing view can select an
        // existing paper seat. Do not clone its identity into a second seat.
        if(row.id&&document.documentElement.dataset.readingMode==='flow'){
          const seat=slots.findIndex(s=>s?.id===row.id);
          if(seat>=0)active=seat;
        }
        slots[active]=row;changed();
      },
      hit(target){
        const node=target.closest?.('.pd-skin');
        if(!node)return false;
        const i=Number(node.parentElement.dataset.pdSlot);
        if(slots[i]&&i!==active)switchTo(i);
        return true;
      }
    };
  };
})();

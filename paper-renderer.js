(function(root){
  'use strict';
  const P=root.PaperPhysics,W=1080,H=990,LEFT=60,TOP=240;
  const originWeight=progress=>{const t=Math.max(0,Math.min(1,(Number(progress)||0)/.52));return 1-t*t*(3-2*t);};
  function projectBoundPoint(point){
    const perspective=1800,ratio=perspective/(perspective-point.z);
    return {x:480+(point.x-480)*ratio,y:352+(point.y-352)*ratio,z:point.z};
  }
  function originProfile(surface,cols,rows){
    const K=root.PaperBookKinematics;if(!surface||!K)return null;
    const side=surface.side==='left'?'left':'right',direction=side==='left'?-1:1;
    const material=surface.material||{},state=surface.state||{},depth=K.frame(material,0).leftDepth;
    const cutDepth=side==='left'&&material.totalSheets?Math.max(0,depth-material.totalDepth/material.totalSheets):depth;
    const vertices=[];
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const row=j/rows*704,u=i/cols,inset=K.edgeInset(side,cutDepth,row,material,state);
      const s=Math.min(u*480,480-inset),flatX=480+direction*s;
      const point=K.pagePoint(side,depth,s/480,row,material,surface.close||0,state),projected=projectBoundPoint(point);
      vertices.push({s,cut:s<u*480-1e-8,dx:projected.x-flatX,
        dy:projected.y-row+point.z*P.SLOPE,dz:point.z});
    }
    return {vertices,cols,rows,direction};
  }
  function applyOriginSurface(shape,options,direction,profile){
    if(!options.originSurface)return shape;
    const origin=profile||originProfile(options.originSurface,shape.cols,shape.rows);if(!origin)return shape;
    const a=shape.vertices,weight=originWeight(options.progress),stride=shape.cols+1;
    for(let i=0;i<origin.vertices.length;i++){
      const at=i*8,entry=origin.vertices[i];
      // Only the unprinted outer margin is cut away. Body glyph UVs and all
      // ordinary (non-index) curls are unchanged.
      if(entry.cut){const point=P.point({...options,direction},entry.s,a[at+4]*704);a[at]=point.x;a[at+1]=point.y;a[at+2]=point.z;}
      a[at]+=entry.dx*weight;a[at+1]+=entry.dy*weight;a[at+2]+=entry.dz*weight;
    }
    // Recompute normals from the deformed ruled surface for both WebGL and
    // Canvas shading. Direction keeps the front side consistent on the left.
    let maxZ=0;
    for(let j=0;j<=shape.rows;j++)for(let i=0;i<=shape.cols;i++){
      const k=(j*stride+i)*8,l=(j*stride+Math.max(0,i-1))*8,r=(j*stride+Math.min(shape.cols,i+1))*8;
      const t=(Math.max(0,j-1)*stride+i)*8,b=(Math.min(shape.rows,j+1)*stride+i)*8;
      const ux=a[r]-a[l],uy=a[r+1]-a[l+1],uz=a[r+2]-a[l+2];
      const vx=a[b]-a[t],vy=a[b+1]-a[t+1],vz=a[b+2]-a[t+2];
      const nx=(uy*vz-uz*vy)*direction,ny=(uz*vx-ux*vz)*direction,nz=(ux*vy-uy*vx)*direction;
      const len=Math.hypot(nx,ny,nz)||1;a[k+5]=nx/len;a[k+6]=ny/len;a[k+7]=nz/len;maxZ=Math.max(maxZ,a[k+2]);
    }
    shape.maxZ=maxZ;return shape;
  }
  const VS=`attribute vec3 a_position;attribute vec2 a_uv;attribute vec3 a_normal;
    uniform float u_layer;varying vec2 v_uv;varying vec3 v_normal;
    void main(){vec3 p=a_position;p.z+=u_layer; p.y+=u_layer*.22;
      gl_Position=vec4((p.x+60.0)/1080.0*2.0-1.0,1.0-(p.y-p.z*.24+240.0)/990.0*2.0,-p.z/900.0,1.0);
      v_uv=a_uv;v_normal=a_normal;}`;
  const FS=`precision mediump float;varying vec2 v_uv;varying vec3 v_normal;
    uniform sampler2D u_front;uniform sampler2D u_back;uniform float u_direction;uniform float u_packet;
    void main(){bool front=gl_FrontFacing;float x=u_direction>0.0?v_uv.x:1.0-v_uv.x;
      vec4 paper=front?texture2D(u_front,vec2(x,v_uv.y)):texture2D(u_back,vec2(1.0-x,v_uv.y));
      vec3 n=normalize(v_normal)*(front?1.0:-1.0);float light=max(dot(n,normalize(vec3(-.3,-.32,1.0))),0.0);
      float bend=pow(1.0-abs(n.z),2.0);float shade=.83+.17*light-.045*bend;
      if(u_packet>0.5)paper=vec4(.92,.88,.78,1.0);
      if(min(v_uv.x,1.0-v_uv.x)<.0015||min(v_uv.y,1.0-v_uv.y)<.0012)paper.rgb=mix(paper.rgb,vec3(.97,.94,.86),.65);
      gl_FragColor=vec4(paper.rgb*shade,paper.a);}`;
  function shader(gl,type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
  class Renderer{
    constructor(host,painter){
      this.host=host;this.painter=painter;this.cache=new Map();this.cols=40;this.rows=16;
      this.shadow=document.createElement('canvas');this.shadow.className='paper-curl-shadow';
      this.canvas=document.createElement('canvas');this.canvas.className='paper-curl-canvas';
      for(const c of [this.shadow,this.canvas]){c.setAttribute('aria-hidden','true');host.appendChild(c);}
      this.shadow.width=W;this.shadow.height=H;this.shadowContext=this.shadow.getContext('2d');
      this.pixelRatio=Math.min(root.devicePixelRatio||1,1.75);
      this.canvas.width=Math.round(W*this.pixelRatio);this.canvas.height=Math.round(H*this.pixelRatio);
      let gl;
      try{gl=new URLSearchParams(location.search).get('paperRenderer')==='canvas'?null:this.canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:false,preserveDrawingBuffer:true});if(gl)this.initGL(gl);}catch(e){console.warn('纸页 GPU 不可用，使用曲面 Canvas 回退。',e.message);gl=null;}
      if(!gl){this.canvas.remove();this.canvas=document.createElement('canvas');this.canvas.className='paper-curl-canvas';this.canvas.width=W;this.canvas.height=H;this.canvas.setAttribute('aria-hidden','true');host.appendChild(this.canvas);this.fallback=this.canvas.getContext('2d');this.cols=20;this.rows=8;}
      this.gl=gl;host.dataset.renderer=gl?'webgl-curved-sheet':'canvas-curved-sheet';
      this.triangles=P.indices(this.cols,this.rows);
      if(gl){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,this.indexBuffer);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,this.triangles,gl.STATIC_DRAW);}
      this.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();if(this.onContextLoss)this.onContextLoss();});
      this.hide();
      // A newly opened book may load another local font subset. Never keep
      // fallback-font page textures after that subset becomes available.
      const refreshFonts=()=>{
        this.cache.clear();
        if(this.canvas.hidden||!this.pageIndices)return;
        const shape=this.lastOptions;
        this.prepare(...this.pageIndices,this.direction,this.count);
        if(shape)this.draw(shape);
      };
      document.fonts?.ready.then(refreshFonts);
      document.fonts?.addEventListener?.('loadingdone',refreshFonts);
      root.addEventListener?.('v25-theme-change',refreshFonts);
      root.addEventListener?.('v25-print-change',refreshFonts);
    }
    initGL(gl){
      const program=gl.createProgram();gl.attachShader(program,shader(gl,gl.VERTEX_SHADER,VS));gl.attachShader(program,shader(gl,gl.FRAGMENT_SHADER,FS));gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
      this.program=program;gl.useProgram(program);this.buffer=gl.createBuffer();this.indexBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
      [['a_position',3,0],['a_uv',2,12],['a_normal',3,20]].forEach(([name,size,offset])=>{const a=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,size,gl.FLOAT,false,32,offset);});
      this.uniforms={};['u_front','u_back','u_direction','u_layer','u_packet'].forEach(n=>this.uniforms[n]=gl.getUniformLocation(program,n));
      this.textures=[gl.createTexture(),gl.createTexture()];
      gl.uniform1i(this.uniforms.u_front,0);gl.uniform1i(this.uniforms.u_back,1);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.clearColor(0,0,0,0);
    }
    page(index){
      if(this.cache.has(index))return this.cache.get(index);
      const c=document.createElement('canvas'),ratio=2;c.width=480*ratio;c.height=704*ratio;
      this.painter(c,index,ratio);this.cache.set(index,c);
      if(this.cache.size>6)this.cache.delete(this.cache.keys().next().value);
      return c;
    }
    prepare(front,back,direction,count=1){
      this.originSurface=null;this.originProfile=null;
      this.pageIndices=[front,back];this.direction=direction;this.count=count;this.images=[this.page(front),this.page(back)];
      const gl=this.gl;
      if(gl){gl.useProgram(this.program);this.images.forEach((image,i)=>{
        gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,this.textures[i]);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      });gl.frontFace(direction>0?gl.CW:gl.CCW);gl.uniform1f(this.uniforms.u_direction,direction);}
      this.canvas.hidden=false;this.shadow.hidden=false;
    }
    draw(options){
      this.lastOptions={...options};
      const shape=P.mesh({...options,direction:this.direction},this.cols,this.rows);this.lastShape=shape;
      if(options.originSurface){
        if(this.originSurface!==options.originSurface){this.originSurface=options.originSurface;this.originProfile=originProfile(options.originSurface,this.cols,this.rows);}
        applyOriginSurface(shape,options,this.direction,this.originProfile);
      }
      this.drawShadow(shape,options.progress);
      if(this.gl){
        const gl=this.gl;gl.viewport(0,0,this.canvas.width,this.canvas.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.bufferData(gl.ARRAY_BUFFER,shape.vertices,gl.DYNAMIC_DRAW);
        gl.uniform1f(this.uniforms.u_packet,1);
        const layers=Math.min(4,this.count-1);
        for(let i=layers;i>=1;i--){gl.uniform1f(this.uniforms.u_layer,-i*1.7);gl.drawElements(gl.TRIANGLES,this.triangles.length,gl.UNSIGNED_SHORT,0);}
        gl.uniform1f(this.uniforms.u_packet,0);gl.uniform1f(this.uniforms.u_layer,0);gl.drawElements(gl.TRIANGLES,this.triangles.length,gl.UNSIGNED_SHORT,0);
      }else this.drawFallback(shape);
      this.host.dataset.curlProgress=options.progress.toFixed(4);this.host.dataset.curlHeight=shape.maxZ.toFixed(2);
    }
    drawShadow(shape,p){
      const ctx=this.shadowContext,a=shape.vertices,c=shape.cols,r=shape.rows;
      ctx.clearRect(0,0,W,H);if(p<=0||p>=1)return;
      const outline=[];
      for(let i=0;i<=c;i++)outline.push(i);
      for(let j=1;j<=r;j++)outline.push(j*(c+1)+c);
      for(let i=c-1;i>=0;i--)outline.push(r*(c+1)+i);
      for(let j=r-1;j>0;j--)outline.push(j*(c+1));
      ctx.save();ctx.translate(LEFT,TOP);ctx.beginPath();
      outline.forEach((i,n)=>{const k=i*8,px=a[k]+a[k+2]*.17,py=a[k+1]+a[k+2]*.09;n?ctx.lineTo(px,py):ctx.moveTo(px,py);});ctx.closePath();
      const alpha=.1+Math.sin(Math.PI*p)*.12;ctx.fillStyle=`rgba(43,34,19,${alpha})`;
      ctx.shadowColor=`rgba(39,29,15,${alpha+.05})`;ctx.shadowBlur=8+Math.min(26,shape.maxZ*.1);ctx.shadowOffsetY=5;ctx.fill();ctx.restore();
    }
    drawFallback(shape){
      const ctx=this.fallback,a=shape.vertices,idx=this.triangles;ctx.clearRect(0,0,W,H);
      const tris=[];
      for(let k=0;k<idx.length;k+=3){const ids=[idx[k],idx[k+1],idx[k+2]];tris.push({ids,z:ids.reduce((s,i)=>s+a[i*8+2],0)/3});}
      tris.sort((a,b)=>a.z-b.z);
      for(const {ids} of tris){
        const pts=ids.map(i=>{const k=i*8;return {x:a[k]+LEFT,y:a[k+1]-a[k+2]*P.SLOPE+TOP,u:a[k+3],v:a[k+4],n:a[k+7]};});
        const front=pts.reduce((s,p)=>s+p.n,0)>=0,image=this.images[front?0:1];
        const from=pts.map(p=>({x:((this.direction>0)===front?p.u:1-p.u)*image.width,y:p.v*image.height}));
        this.triangle(ctx,image,from,pts);
      }
    }
    triangle(ctx,image,s,d){
      const [p,q,r]=s,[a,b,c]=d,det=p.x*(q.y-r.y)+q.x*(r.y-p.y)+r.x*(p.y-q.y);if(Math.abs(det)<.001)return;
      const coeff=(v1,v2,v3)=>[(v1*(q.y-r.y)+v2*(r.y-p.y)+v3*(p.y-q.y))/det,(v1*(r.x-q.x)+v2*(p.x-r.x)+v3*(q.x-p.x))/det,(v1*(q.x*r.y-r.x*q.y)+v2*(r.x*p.y-p.x*r.y)+v3*(p.x*q.y-q.x*p.y))/det];
      const xx=coeff(a.x,b.x,c.x),yy=coeff(a.y,b.y,c.y);
      const cx=(a.x+b.x+c.x)/3,cy=(a.y+b.y+c.y)/3;
      const expand=p=>{const d=Math.hypot(p.x-cx,p.y-cy)||1;return {x:p.x+(p.x-cx)/d*.28,y:p.y+(p.y-cy)/d*.28};};
      const [aa,bb,cc]=[a,b,c].map(expand);
      ctx.save();ctx.beginPath();ctx.moveTo(aa.x,aa.y);ctx.lineTo(bb.x,bb.y);ctx.lineTo(cc.x,cc.y);ctx.closePath();ctx.clip();ctx.transform(xx[0],yy[0],xx[1],yy[1],xx[2],yy[2]);ctx.drawImage(image,0,0);
      ctx.fillStyle=`rgba(41,34,22,${.035+.12*(1-Math.abs((a.n+b.n+c.n)/3))})`;ctx.fillRect(0,0,image.width,image.height);ctx.restore();
    }
    hide(){this.canvas.hidden=true;this.shadow.hidden=true;delete this.host.dataset.curlProgress;delete this.host.dataset.curlHeight;}
  }
  // The flat reader may be zoomed until a page is several phone screens wide.
  // Rendering its turning ink in a separate transparent GPU surface can expose
  // newly swapped DOM ink before the mobile compositor presents the texture.
  // Use the same SVG surface for the opaque sheet, its shadow and real glyphs.
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),round=x=>Math.round(x*1000)/1000;
  function knots(length,count,contact){
    const a=Array.from({length:count+1},(_,i)=>length*i/count);
    if(contact>1e-6&&contact<length-1e-6)a[clamp(Math.round(contact*count/length),1,count-1)]=contact;
    return a;
  }
  // Keep the grabbed material point exactly on the pointer. A stiff bound
  // leaf can peel briefly at the corner, but then its rows turn together.
  // Releasing the lag smoothly avoids a twisted, accordion-like silhouette.
  const smoothstep=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
  const retainedCols=8,stripWidth=480/retainedCols;
  function surface(options,cols=6,rows=4){
    const dir=options.direction<0?-1:1,p=clamp(options.progress,0,1);
    const radius=clamp(options.radius??392,12,480),gy=clamp(options.grabY??600,0,704);
    const top=options.corner?options.corner==='top':gy<352,vertical=p===0||p===1?0:clamp(options.vertical||0,-210,210);
    // The older roll used one profile across the entire height of the sheet.
    // No corner lag or vertical twist: corresponding points stay 704px apart.
    if(options.smooth){cols=options.retained?retainedCols:14;rows=1;}
    const us=knots(480,cols,radius),vs=options.smooth?[0,704]:knots(704,rows,gy),triangles=[],points=[];
    const profile=options.smooth?us.map(u=>P.point({direction:dir,radius,grabY:0,progress:p,vertical:0},u,0)):null;
    for(const v of vs){
      if(profile){
        for(const [i,q] of profile.entries())points.push({u:us[i],v,x:q.x,y:v+q.y-P.SLOPE*q.z,z:q.z});
        continue;
      }
      const from=(top?1:-1)*(v-gy)/704;
      const delay=.23*Math.max(0,from)*(1-smoothstep((p-.12)/.48));
      const progress=from>0?Math.max(0,(p-delay)/(1-delay)):p+.20*(-from)*p*(1-p);
      const follow=p>0?Math.min(1,progress/p):0;
      const row={direction:dir,radius,grabY:v,progress,vertical:vertical*follow*Math.max(0,1-Math.abs(from)*1.55)};
      for(const u of us){
        const q=P.point(row,u,v);points.push({u,v,x:q.x,y:q.y-P.SLOPE*q.z,z:q.z});
      }
    }
    function face(a,b,c,tile){
      const ax=b.u-a.u,ay=b.v-a.v,bx=c.u-a.u,by=c.v-a.v,det=ax*by-ay*bx;
      const project=k=>{const q=b[k]-a[k],r=c[k]-a[k],u=(by*q-ay*r)/det,v=(ax*r-bx*q)/det;return [u,v,a[k]-a.u*u-a.v*v];};
      const [xx,xy,x]=project('x'),[yx,yy,y]=project('y'),area=xx*yy-yx*xy;
      return {a,b,c,tile,m:[xx,yx,xy,yy,x,y],front:dir*area>=0,winding:area>=0,z:(a.z+b.z+c.z)/3,shade:.15*(1-Math.min(1,Math.abs(area)))};
    }
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const a=j*(cols+1)+i,b=a+1,c=a+cols+1,d=c+1,t=j*cols+i;
      triangles.push(face(points[a],points[b],points[c],t),face(points[b],points[d],points[c],t));
    }
    return {triangles,points,us,vs,cols,rows,dir};
  }
  // At every projected vertex ordinate, find the furthest paper ink on the
  // source side. Between consecutive ordinates triangle edges are straight:
  // interpolating the maximum of their endpoints conservatively covers them
  // all, including a curled-over returning face. Never unmask next-page ink
  // just because the moving corner on another row has cleared it.
  function maskFor(s){
    const ys=[...new Set([0,704,...s.points.map(q=>clamp(q.y,0,704))])].sort((a,b)=>a-b),edges=[];
    for(const {a,b,c} of s.triangles)edges.push([a,b],[b,c],[c,a]);
    const boundary=ys.map(y=>{
      let u=0;
      for(const [a,b] of edges){
        if(y<Math.min(a.y,b.y)-1e-8||y>Math.max(a.y,b.y)+1e-8)continue;
        if(Math.abs(a.y-b.y)<1e-8)u=Math.max(u,(a.x-480)*s.dir,(b.x-480)*s.dir);
        else u=Math.max(u,(a.x+(b.x-a.x)*(y-a.y)/(b.y-a.y)-480)*s.dir);
      }
      u=clamp(u,0,480);return {x:s.dir>0?u:480-u,y};
    });
    const outer=s.dir>0?480:0;
    const css='polygon('+[...boundary,{x:outer,y:704},{x:outer,y:0}].map(q=>round(q.x)+'px '+round(q.y)+'px').join(',')+')';
    return {boundary,css};
  }
  // Keep private gradient IDs, and split only the known generated SVG ink by
  // its authored page coordinates. Unrecognised or long runs are never culled
  // horizontally. The real SVG clip, not an estimated text width, cuts edges.
  function splitInk(markup){
    const glyphs=[];
    const stock=markup.replace(/<text\b[^>]*>[\s\S]*?<\/text>/g,el=>{
      const tag=el.slice(0,el.indexOf('>')+1),num=k=>{const m=tag.match(new RegExp(' '+k+'="([^"]+)"'));return m?Number(m[1]):NaN;};
      const x=num('x'),y=num('y'),size=num('font-size'),single=el.slice(tag.length,-7).replace(/&[^;]+;/g,'?');
      // Exact physical words are matrix-transformed: their raw font size and
      // baseline are not book-space coordinates. Clone only intersecting words
      // when falling back to a fully vector curl without WebGL/Canvas ink.
      const physical=tag.match(/ data-clip="(-?\d+) (-?\d+) (-?\d+) (-?\d+)"/);
      if(physical){const [l,r,t,b]=physical.slice(1).map(Number);glyphs.push({el,l,r,t,b});return '';}
      const finite=Number.isFinite(x+y+size)&&size>0,small=finite&&[...single].length===1;
      glyphs.push({el,l:small?x-3*size:-Infinity,r:small?x+3*size:Infinity,t:finite?y-3*size:-Infinity,b:finite?y+3*size:Infinity});return '';
    });
    return {stock,glyphs};
  }
  // The stationary page is still rendered as text in its original SVG. During
  // a gesture, cache each face just once at display density and map its ink
  // across the moving mesh in one draw, rather than repainting thousands of
  // CJK glyphs through 48 SVG clips on every pointer update.
  function movingInk(host,painter,croppedInk,markFace){
    if(typeof painter!=='function')return null;
    const doc=host.ownerDocument,cache=new Map(),out=doc.createElement('canvas');
    // Bound CPU-side face storage; WebGL also needs a copy of active faces.
    // A low-memory phone must not pay the high-end budget for thick page ink.
    const memory=Number(root.navigator?.deviceMemory)||8;
    const texturePixels=memory<=2?4000000:memory<=4?7200000:11200000;
    const style='position:absolute;z-index:8;pointer-events:none;display:block;';
    out.setAttribute('aria-hidden','true');out.className='paper-turn-ink';
    let canvas=out,gl,ctx,resource,images,tiles,view,ratio,cachePixels=0,gpuLimit=4096;
    try{
      gl=canvas.getContext('webgl',{alpha:true,antialias:true,depth:false,stencil:false,premultipliedAlpha:true,preserveDrawingBuffer:true,failIfMajorPerformanceCaveat:true});
      if(gl){
        const pg=gl.createProgram(),vs='attribute vec2 a_xy; attribute vec2 a_uv; attribute vec2 a_tone; uniform vec4 u_view; varying vec2 uv; varying vec2 tone; void main(){vec2 p=(a_xy-u_view.xy)/u_view.zw; gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0.,1.);uv=a_uv;tone=a_tone;}';
        const fs='#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nvarying vec2 uv; varying vec2 tone; uniform sampler2D page0; uniform sampler2D page1; void main(){vec3 ink=tone.x<.5?texture2D(page0,uv).rgb:texture2D(page1,uv).rgb;gl_FragColor=vec4(mix(ink,vec3(.22,.15,.06),tone.y),1.);}';
        gl.attachShader(pg,shader(gl,gl.VERTEX_SHADER,vs));gl.attachShader(pg,shader(gl,gl.FRAGMENT_SHADER,fs));gl.linkProgram(pg);
        if(!gl.getProgramParameter(pg,gl.LINK_STATUS))throw Error('page mesh shader unavailable');
        gl.useProgram(pg);const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
        ['a_xy','a_uv','a_tone'].forEach((name,i)=>{const loc=gl.getAttribLocation(pg,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,24,i*8);});
        const textures=[0,1].map(i=>{const tex=gl.createTexture();gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,tex);
          for(const [param,val] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,param,val);
          gl.uniform1i(gl.getUniformLocation(pg,'page'+i),i);return tex;});
        resource={view:gl.getUniformLocation(pg,'u_view'),buffer,textures};
        gpuLimit=Number(gl.getParameter(gl.MAX_TEXTURE_SIZE))||4096;gl.clearColor(0,0,0,0);
      }
    }catch{gl=null;}
    function fallback(){
      gl=null;if(canvas===out&&resource){canvas=doc.createElement('canvas');canvas.className=out.className;canvas.setAttribute('aria-hidden','true');out.remove();}
      ctx=canvas.getContext('2d',{alpha:true});if(!ctx&&canvas===out){canvas=doc.createElement('canvas');canvas.className=out.className;canvas.setAttribute('aria-hidden','true');ctx=canvas.getContext('2d');}
    }
    if(!gl)fallback();
    if(!gl&&!ctx)return null;
    const invalidate=()=>{cache.clear();cachePixels=0;};doc.fonts?.addEventListener?.('loadingdone',invalidate);
    root.addEventListener?.('v25-theme-change',invalidate);
    root.addEventListener?.('v25-print-change',invalidate);
    function texture(index,r,tile){
      const key=[index,r,tile.x,tile.y,tile.w,tile.h].join(':');if(cache.has(key)){const c=cache.get(key);cache.delete(key);cache.set(key,c);return c;}
      const w=Math.round(tile.w*r),h=Math.round(tile.h*r);
      // Budget *pixels*, not just page count. This leaves room for exactly
      // two close-up faces, but up to four cheaper faces can still be reused.
      while(cache.size&&(cache.size>=4||cachePixels+w*h>texturePixels)){
        const k=cache.keys().next().value,c=cache.get(k);cache.delete(k);
        cachePixels-=c.width*c.height;c.width=c.height=0;
      }
      const c=doc.createElement('canvas');c.width=w;c.height=h;
      painter(c,index,r,croppedInk?tile:undefined);cache.set(key,c);cachePixels+=w*h;
      return c;
    }
    function prepare(front,back,light=false,direction=1){
      const r=host.getBoundingClientRect(),scale=r.width/960||1,vp=doc.documentElement,vv=root.visualViewport;
      const dpr=(root.devicePixelRatio||1)*(vv?.scale||1),left=vv?.offsetLeft||0,top=vv?.offsetTop||0;
      const x0=clamp(Math.floor((left-r.left)/scale)-8,-8,958),x1=clamp(Math.ceil((left+(vv?.width||vp.clientWidth)-r.left)/scale)+8,x0+2,968);
      const y0=clamp(Math.floor((top-r.top)/scale)-8,-220,922),y1=clamp(Math.ceil((top+(vv?.height||vp.clientHeight)-r.top)/scale)+8,y0+2,924);
      view={x:x0,y:y0,w:x1-x0,h:y1-y0};
      ratio=Math.max(.25,Math.min(scale*dpr,gpuLimit/Math.max(view.w,view.h),Math.sqrt((light?3000000:3500000)/(view.w*view.h))));
      // A smooth leaf is inextensible. An ink point u from the spine never
      // projects more than u horizontally. Its row can move by at most
      // 480*SLOPE vertically (no twist in this profile). Thus inner radii
      // and rows outside these bands cannot enter this view at ANY phase.
      // Round out, not in, and mirror the band for the actual reverse print.
      const crop=light&&croppedInk,grid=16,down=x=>grid*Math.floor(x/grid),up=x=>grid*Math.ceil(x/grid);
      const inner=crop?clamp(down(Math.max(x0-480,480-x1)-2),0,480-grid):0;
      const excursion=Math.ceil(480*P.SLOPE)+2;
      const ty=crop?clamp(down(y0-excursion),0,704-grid):0,by=crop?clamp(up(y1+excursion),ty+grid,704):704;
      tiles=[false,true].map(back=>({x:(direction<0)!==back?0:inner,y:ty,w:480-inner,h:by-ty}));
      const {w:tw,h:th}=tiles[0],allow=Math.min(Math.sqrt(texturePixels/(2*tw*th)),gpuLimit/Math.max(tw,th));
      const tr=Math.max(.25,Math.min(Math.max(.75,Math.ceil(ratio*4)/4),Math.floor(allow*4)/4));
      images=[front,back].map((n,i)=>{
        const tile=tiles[i],paper=texture(n,tr,tile),marks=markFace?.(n);
        if(!marks)return paper;
        // Don't write into the shared LRU, including on WebGL loss.
        const face=doc.createElement('canvas');face.width=paper.width;face.height=paper.height;
        face.getContext('2d').drawImage(paper,0,0);
        marks.compose(face,tr,tile);return face;
      });
      if(gl?.isContextLost())fallback();
      // On context loss recover immediately to a separate 2D canvas (a canvas
      // with an allocated WebGL context cannot acquire another context type).
      if(gl)for(let i=0;i<2;i++){
        gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,resource.textures[i]);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,images[i]);
      }
      const w=Math.round(view.w*ratio),h=Math.round(view.h*ratio);
      if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h;
      canvas.style.cssText=style+'left:'+x0+'px;top:'+y0+'px;width:'+view.w+'px;height:'+view.h+'px;';
      host.appendChild(canvas);host.dataset.turnInk=gl?'webgl':'canvas';
    }
    function draw(s,order,arc){
      if(gl?.isContextLost()){fallback();return false;}
      if(gl){
        const arr=new Float32Array(order.length*18);let n=0;
        for(const i of order){const t=s.triangles[i],side=t.front?0:1,mirror=(s.dir<0)!==(side===1);
          const tile=tiles[side];
          for(const q of [t.a,t.b,t.c]){arr[n++]=q.x;arr[n++]=q.y;arr[n++]=((mirror?480-q.u:q.u)-tile.x)/tile.w;arr[n++]=(q.v-tile.y)/tile.h;arr[n++]=side;arr[n++]=arc*t.shade;}}
        gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT);gl.uniform4f(resource.view,view.x,view.y,view.w,view.h);
        gl.bufferData(gl.ARRAY_BUFFER,arr,gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,order.length*3);
      }else{
        ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);
        const rx=canvas.width/view.w,ry=canvas.height/view.h;
        for(const i of order){
          const t=s.triangles[i],{a,b,c}=t,l=Math.min(a.u,b.u,c.u),h=Math.min(a.v,b.v,c.v),w=Math.max(a.u,b.u,c.u)-l,k=Math.max(a.v,b.v,c.v)-h;
          if(Math.max(a.x,b.x,c.x)<view.x||Math.min(a.x,b.x,c.x)>view.x+view.w||Math.max(a.y,b.y,c.y)<view.y||Math.min(a.y,b.y,c.y)>view.y+view.h)continue;
          const side=t.front?0:1,mirror=(s.dir<0)!==(side===1),im=images[side],[xx,yx,xy,yy,dx,dy]=t.m;
          ctx.save();ctx.setTransform(rx*xx,ry*yx,rx*xy,ry*yy,(dx-view.x)*rx,(dy-view.y)*ry);
          ctx.beginPath();ctx.moveTo(a.u,a.v);ctx.lineTo(b.u,b.v);ctx.lineTo(c.u,c.v);ctx.closePath();ctx.clip();
          if(mirror){ctx.translate(480,0);ctx.scale(-1,1);}
          const u=mirror?480-l-w:l,tile=tiles[side],x0=Math.max(u,tile.x),y0=Math.max(h,tile.y),
            cw=Math.min(u+w,tile.x+tile.w)-x0,ch=Math.min(h+k,tile.y+tile.h)-y0;
          if(cw>0&&ch>0)ctx.drawImage(im,(x0-tile.x)*im.width/tile.w,(y0-tile.y)*im.height/tile.h,cw*im.width/tile.w,ch*im.height/tile.h,x0,y0,cw,ch);
          if(t.shade*arc>.002){ctx.fillStyle='rgba(56,38,15,'+(t.shade*arc)+')';ctx.fillRect(u,h,w,k);}
          ctx.restore();
        }
      }
      return true;
    }
    function hide(){canvas.remove();images=null;delete host.dataset.turnInk;}
    return {prepare,draw,hide};
  }
  // This ruled curl has no vertical twist: both triangles in a band have the
  // SAME affine map. On touch, retain its printed front/back as small raster
  // layers and move the layers. Do not clear, texture, clip or repaint a
  // multi-megapixel screen surface on every finger/animation frame.
  // Selection-only faces never participate in page metrics or retained ink.
  // Their first use must not evict the reverse turn under a reader's finger.
  Renderer.printChanged=event=>!event?.fontfaces?.length||event.fontfaces.some(
    face=>!/^PaperActive(?:Print|Serif)$/.test(face.family.replace(/["']/g,'')));
  function bandInk(host,painter,markFace){
    const doc=host.ownerDocument,cache=new Map(),mem=Number(root.navigator?.deviceMemory)||4;
    const budget=mem<=2?3400000:mem<=4?5200000:7200000;let cached=0;
    const invalidate=()=>{cache.clear();cached=0;};
    doc.fonts?.addEventListener?.('loadingdone',e=>{if(Renderer.printChanged(e))invalidate();});
    root.addEventListener?.('v25-theme-change',invalidate);
    root.addEventListener?.('v25-print-change',invalidate);
    let layer,faces,view,slots,noteFaces,markBands,overlays;
    function viewport(){
      const box=host.getBoundingClientRect(),scale=box.width/960||1,vv=root.visualViewport,vp=doc.documentElement;
      const x=((vv?.offsetLeft||0)-box.left)/scale,y=((vv?.offsetTop||0)-box.top)/scale;
      const width=(vv?.width||vp.clientWidth)/scale,height=(vv?.height||vp.clientHeight)/scale;
      const inner=clamp(Math.floor((Math.max(x-480,480-x-width)-10)/16)*16,0,464);
      const top=clamp(Math.floor((y-480*P.SLOPE-12)/16)*16,0,688);
      const bottom=clamp(Math.ceil((y+height+480*P.SLOPE+12)/16)*16,top+16,704);
      const limit=Math.sqrt(budget/(2*(480-inner)*(bottom-top)));
      const r=Math.max(.5,Math.floor(4*Math.min(scale*(root.devicePixelRatio||1)*(vv?.scale||1),limit,6))/4);
      return {inner,top,bottom,r};
    }
    function prepare(front,back,light,direction,box){
      view=box;
      layer=doc.createElement('div');layer.className='paper-turn-ink';layer.setAttribute('aria-hidden','true');
      layer.style.cssText='position:absolute;left:0;top:0;width:960px;height:704px;z-index:8;pointer-events:none;';
      host.appendChild(layer);host.dataset.turnInk='retained-bands';faces=[front,back];slots=null;
      const ink=root.V25ReaderNoteInk;
      noteFaces=ink?.turnFace?faces.map(page=>ink.turnFace(host,page)):null;
      if(!noteFaces?.some(Boolean))noteFaces=null;
      markBands=markFace&&faces.map(n=>markFace(n,true)?.bands(layer));
    }
    // Only the two strips adjoining the finger can differ from an idle
    // 60-unit grid. Keep the exact contact knot, not a quantised grip.
    // Copy the corresponding pixels instead of laying out the ink again.
    function copyGrid(c,index,x,w,flip,box){
      const {inner,r}=box;
      const left=flip?0:inner,right=flip?480-inner:480;
      const pieces=[];
      for(let p=Math.floor(x/stripWidth)*stripWidth;p<x+w-1e-6;p+=stripWidth){
        const lo=Math.max(left,p),hi=Math.min(right,p+stripWidth);
        // Missing backs also enter the LRU on the fixed grid. Turning back
        // grabs the other edge, almost never at the exact same subpixel.
        const src=band(index,flip?480-hi:lo,flip?480-lo:hi,flip,box,true);
        // A contact within half a pixel of the edge still owns one pixel.
        pieces.push([src,Math.max(1-src.width,Math.round((lo-x)*r))]);
      }
      if(!pieces.length)return false;
      const ctx=c.getContext('2d');
      for(const [src,dx] of pieces)ctx.drawImage(src,dx,0);
      return true;
    }
    function band(index,u0,u1,flip,box,grid=false){
      const {top:y,bottom,r}=box,x=flip?480-u1:u0,w=u1-u0,h=bottom-y;
      const key=[index,x,y,w,h,r].join(':'),old=cache.get(key);
      if(old){cache.delete(key);cache.set(key,old);return old;}
      const c=doc.createElement('canvas');c.width=Math.max(1,Math.round(w*r));c.height=Math.max(1,Math.round(h*r));
      const n=c.width*c.height;
      c.style.cssText='position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform;pointer-events:none;width:'+w+'px;height:'+h+'px;';
      // Contact-specific cuts live only in slots. Caching them could evict
      // a fixed strip still needed for the other face of this very frame.
      const cut=(u0!==box.inner&&u0%stripWidth!==0)||u1%stripWidth!==0;
      if(!grid&&cut&&copyGrid(c,index,x,w,flip,box))return c;
      while(cache.size&&(cached+n>budget||cache.size>=64)){
        const [k,v]=cache.entries().next().value;cache.delete(k);cached-=v.width*v.height;
      }
      painter(c,index,r,{x,y,w,h});
      cache.set(key,c);cached+=n;return c;
    }
    // Detached nodes only. Never call prepare() or alter a live curl here.
    // When both directions are reachable, reserve the two starting faces
    // first. Spare pixels go to the backs, from spine to rim in reveal order.
    function* warm(turns,bothEdges){
      const box=viewport(),{inner,top,bottom,r}=box;
      const strips=[];
      for(let end=480;end>inner;end-=stripWidth)strips.push([Math.max(inner,end-stripWidth),end]);
      const front=turns.map(t=>[t.front,t.dir<0]),back=turns.map(t=>[t.back,t.dir>0]);
      // A single visible outer edge still gets its entire leaf first.
      const groups=bothEdges?[front,back]:turns.map((_,i)=>[front[i],back[i]]);
      let room=budget;
      for(const group of groups){
        for(const [a,b] of group===back?strips.slice().reverse():strips){
          const pixels=Math.round((b-a)*r)*Math.round((bottom-top)*r)*group.length;
          if(pixels>room)return;
          room-=pixels;
          for(const [face,flip] of group){band(face,a,b,flip,box,true);yield;}
        }
      }
    }
    // Only a mounted strip gets a note sibling. Never write private marks
    // into an LRU canvas, a prewarmed face or a contact-specific grid copy.
    function mountBand(parent,side,u0,u1,flip){
      const node=band(faces[side],u0,u1,flip,view);
      node.style.visibility='hidden';parent.appendChild(node);
      const x=flip?480-u1:u0,h=view.bottom-view.top;
      const note=noteFaces?.[side]?.(x,view.top,u1-u0,h);
      const marks=markBands?.[side]?.(x,view.top,u1-u0,h);
      if(note||marks){
        const siblings=[note,marks].filter(Boolean);
        for(const el of siblings){
          el.style.cssText+=';'+node.style.cssText;
          parent.appendChild(el);
        }
        (overlays??=new Map()).set(node,siblings);
      }
      return node;
    }
    function draw(s){
      const {inner,top}=view;
      if(!slots){
        const frag=doc.createDocumentFragment();
        slots=s.us.slice(1).map((u1,k)=>{
          const u0=Math.max(s.us[k],inner);if(u1<=u0)return null;
          const pair=faces.map((_,side)=>{
            // A tight cache may hold the two fronts rather than four faces.
            // Don't evict either one just to mount an invisible back at p=0.
            if(side&&4*(480-inner)*(view.bottom-top)*view.r**2>budget)return null;
            return mountBand(frag,side,u0,u1,(s.dir<0)!==(side===1));});
          return {u0,u1,pair,side:-1,z:-1};
        });layer.appendChild(frag);
      }
      const bands=slots.map((v,k)=>k).filter(k=>slots[k]).sort((a,b)=>s.triangles[2*a].z-s.triangles[2*b].z);
      bands.forEach((k,z)=>{
        const t=s.triangles[2*k],a=slots[k],side=t.front?0:1,flip=(s.dir<0)!==(side===1);
        const node=a.pair[side]??=mountBand(layer,side,a.u0,a.u1,flip),ink=overlays?.get(node);
        if(side!==a.side){
          if(a.side>=0){
            const old=a.pair[a.side],previous=overlays?.get(old);
            old.style.visibility='hidden';if(previous)for(const el of previous)el.style.visibility='hidden';
          }
          node.style.visibility='visible';if(ink)for(const el of ink)el.style.visibility='visible';
          a.side=side;a.z=-1;
        }
        if(z!==a.z){node.style.zIndex=z;if(ink)for(const el of ink)el.style.zIndex=z;a.z=z;}
        const [xx,yx,xy,yy,dx,dy]=t.m,u=flip?a.u1:a.u0,f=flip?-1:1;
        const transform='matrix('+[f*xx,f*yx,xy,yy,xx*u+xy*top+dx,yx*u+yy*top+dy].join(',')+')';
        node.style.transform=transform;if(ink)for(const el of ink)el.style.transform=transform;
      });return true;
    }
    function hide(){layer?.remove();layer?.replaceChildren();layer=slots=noteFaces=markBands=overlays=null;delete host.dataset.turnInk;}
    return {prepare,draw,hide,warm,viewport};
  }
  let vectorSerial=0;
  Renderer.vector=function(host,renderPage,painter,croppedInk=false,retainedTouch=false,markFace=null){
    const doc=host.ownerDocument,ns='http://www.w3.org/2000/svg';
    const make=(type,attrs={})=>{const n=doc.createElementNS(ns,type);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
    const retained=retainedTouch&&croppedInk&&typeof painter==='function';
    const motion=retained?bandInk(host,painter,markFace):movingInk(host,painter,croppedInk,markFace);
    let layer,defs,shadow,stock,group,nodes,faces,dir,prefix,lastOrder='',gridKey='',tiles,patches,pages,accelerated;
    function hide(){motion?.hide();layer?.remove();layer=patches=defs=group=stock=shadow=faces=tiles=nodes=null;lastOrder=gridKey='';delete host.dataset.curlProgress;delete host.dataset.curlHeight;delete host.dataset.curlCorner;}
    function prepare(front,back,direction,light=false){
      // Read the camera before mounting either the SVG or the strip layer.
      // A newly inserted leaf would otherwise force layout during pointermove.
      const box=motion?.viewport?.();
      hide();dir=direction;prefix='turn-leaf-'+(++vectorSerial)+'-';
      layer=make('svg',{class:'paper-vector-turn',viewBox:'0 0 960 704','aria-hidden':'true'});defs=make('defs');layer.appendChild(defs);
      pages=[front,back];faces=null;
      shadow=make('path',{fill:'#4d3c2b'});stock=make('path',{fill:'#f8f3e4','fill-rule':'nonzero'});group=make('g');
      layer.append(shadow,stock,group);host.appendChild(layer);nodes=[];host.dataset.renderer='svg-curved-sheet';
      accelerated=!!motion;
      if(accelerated)try{motion.prepare(front,back,light,direction,box);}catch{motion.hide();accelerated=false;}
      if(!accelerated)prepareVectors();
    }
    function prepareVectors(){
      faces=pages.map((page,i)=>{
        const src=renderPage(page).replace(/^<svg\b[^>]*>|<\/svg>$/g,'').replaceAll('paper-'+page+'"',prefix+'paint-'+i+'"').replaceAll('#paper-'+page+')','#'+prefix+'paint-'+i+')');
        const {stock,glyphs}=splitInk(src),paper=make('g',{id:prefix+'paper'+i}),print=make('g');print.innerHTML=stock;
        const marks=markFace?.(page),top=make('g',{id:prefix+'marks'+i});
        if(marks){print.append(marks.base);top.append(marks.top);}
        defs.appendChild(top);
        paper.append(make('rect',{width:480,height:704,fill:'#fffdf1'}),print);defs.appendChild(paper);return glyphs;
      });
    }
    function build(s){
      const key=s.us.join()+'/'+s.vs.join();if(key===gridKey)return;
      gridKey=key;lastOrder='';patches?.remove();group.replaceChildren();nodes=[];
      patches=make('g');defs.appendChild(patches);tiles=[];
      for(let j=0;j<s.rows;j++)for(let i=0;i<s.cols;i++){
        const t=j*s.cols+i,[u,v]=[s.us[i],s.vs[j]],u1=s.us[i+1],v1=s.vs[j+1];
        tiles[t]=faces.map((glyphs,side)=>{
          const id=prefix+'ink'+side+'-'+t,flip=(dir<0)!==(side===1),left=flip?480-u1:u,right=flip?480-u:u1;
          const tile=make('g',{id}),ink=make('g');ink.innerHTML=glyphs.filter(g=>g.r>=left&&g.l<=right&&g.b>=v&&g.t<=v1).map(g=>g.el).join('');
          tile.append(make('use',{href:'#'+prefix+'paper'+side}),ink,make('use',{href:'#'+prefix+'marks'+side}));if(flip)tile.setAttribute('transform','translate(480 0) scale(-1 1)');
          patches.appendChild(tile);return '#'+id;
        });
      }
      for(const [i,t] of s.triangles.entries()){
        const cid=prefix+'clip'+i,clip=make('clipPath',{id:cid,clipPathUnits:'userSpaceOnUse'});
        clip.appendChild(make('path',{d:'M'+[t.a,t.b,t.c].map(q=>q.u+' '+q.v).join('L')+'Z'}));patches.appendChild(clip);
        const g=make('g'),cut=make('g',{'clip-path':'url(#'+cid+')'}),ink=make('use'),shade=make('rect',{width:480,height:704,fill:'#38260f'});
        cut.append(ink,shade);g.appendChild(cut);group.appendChild(g);nodes.push({g,ink,shade,last:null});
      }
    }
    function draw(options){
      const s=surface({...options,retained,direction:dir}),p=options.progress;
      const xy=q=>round(q.x)+' '+round(q.y);
      // All projected triangles have the same fill winding in the safety
      // stock. Folded-back overlaps add coverage rather than cutting holes.
      const d=s.triangles.map(t=>'M'+xy(t.a)+'L'+xy(t.winding?t.b:t.c)+'L'+xy(t.winding?t.c:t.b)+'Z').join('');
      stock.setAttribute('d',d);shadow.setAttribute('d',d);const arc=Math.sin(Math.PI*p);
      shadow.setAttribute('opacity',String(.14*arc));shadow.setAttribute('transform','translate('+dir*arc*11+' '+arc*5+')');
      const order=s.triangles.map((_,i)=>i).sort((a,b)=>s.triangles[a].z-s.triangles[b].z);
      if(accelerated){
        // Retained bands are first painted at their known contact geometry.
        // If a memory-constrained WebView cannot allocate that canvas, don't
        // leave a half-started turn: use the existing opaque vector fallback.
        let ok=false;try{ok=motion.draw(s,order,arc);}catch{}
        if(!ok){motion.hide();accelerated=false;prepareVectors();}
      }
      if(!accelerated){
      build(s);if(order.join()!==lastOrder){for(const i of order)group.appendChild(nodes[i].g);lastOrder=order.join();}
      s.triangles.forEach((t,i)=>{const n=nodes[i];n.g.setAttribute('transform','matrix('+t.m.join(' ')+')');
        if(n.last!==t.front){n.ink.setAttribute('href',tiles[t.tile][t.front?0:1]);n.last=t.front;}
        n.shade.setAttribute('opacity',String(t.shade*arc));
      });}
      host.dataset.curlProgress=p.toFixed(4);host.dataset.curlHeight=Math.max(...s.points.map(q=>q.z)).toFixed(2);
      host.dataset.curlCorner=options.smooth?'none':options.corner||((options.grabY??600)<352?'top':'bottom');return maskFor(s).css;
    }
    return {prepare,draw,hide,warm:retained?motion.warm:null};
  };
  Renderer.vectorSurface=surface;Renderer.vectorMask=maskFor;
  Renderer.projectBoundPoint=projectBoundPoint;
  Renderer.originWeight=originWeight;
  Renderer.originProfile=originProfile;
  Renderer.applyOriginSurface=applyOriginSurface;
  root.PaperSheetRenderer=Renderer;
})(window);

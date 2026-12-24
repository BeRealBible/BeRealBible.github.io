'use strict';
// Freeze the shipping stock and themed bitmap outputs, independent of the
// CSS, app host and renderer. Run next to test-v25-motion-atlas.cjs.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createHash}=require('node:crypto'),assert=require('node:assert/strict');
const code=fs.readFileSync(path.join(__dirname,'v25/motion-ink.js'),'utf8');
const corpus=JSON.parse(code.match(/const info=(\{.*?\}),bm=/)[1]);
const glyphs=[...[...corpus.body].map(text=>({text,weight:400})),...[...corpus.head].map(text=>({text,weight:600}))];
assert.equal(glyphs.length,4455);
const words=glyphs.map((z,index)=>{
  const size=[4.4,7.7,12.5][index%3];
  return {...z,index,box:[index%72*13+.25,Math.floor(index/72)*13+.5,size,size-.25]};
});
const model={words,pre:new Map(),post:new Map()};
const themes=[undefined,{id:'white',paper:[255,255,255],ink:[41,37,38]},
  {id:'dim',paper:[34,34,36],ink:[235,230,223]},{id:'black',paper:[0,0,0],ink:[227,225,222]}];
function fingerprint(api,theme){
  const digest=createHash('sha256');
  const c={canvas:{width:936,height:806},
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    putImageData:img=>digest.update(img.data)};
  for(const side of [0,1]){
    const args=[c,model,side,1,-.125,.125,null];
    if(theme)args.push(theme); // The web renderer only supplies seven arguments.
    assert.equal(api.paint(...args),true);
  }
  assert.equal(api.missing,0);
  return digest.digest('hex');
}
async function run(fast){
  let calls=0;
  class Bytes extends Uint8Array {}
  // Exercise both feature branches, even on Node without native fromBase64.
  Bytes.fromBase64=fast?value=>{calls++;return new Bytes(Buffer.from(value,'base64'));}:undefined;
  const win={matchMedia:()=>({matches:false})};
  vm.runInNewContext(code,{window:win,Blob,Response,DecompressionStream,Uint8Array:Bytes,atob});
  const atlas=win.V25MotionAtlas;
  for(let i=0;i<500&&!atlas.ready;i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.ok(atlas.ready);
  const hashes=themes.map(theme=>fingerprint(atlas,theme));
  assert.equal(fingerprint(atlas),hashes[0],'switching back must restore stock paper');
  console.log(JSON.stringify({fast,calls,hashes}));
  assert.equal(hashes[0],expected[0],'default stock has changed');
  assert.deepEqual(hashes,expected,'explicit themes must match the shipping app');
  assert.equal(calls,Number(fast));
}
// Captured before convergence: stock (web c8ede01 and Android a7b5259),
// then the explicit white, dim and black palettes of Android a7b5259.
const expected=[
  '2ffa67c5978093462851f8363868c6831b624b4963ea15f4a3a7dba32906bf32',
  '281e43da8334953728cc85d9810a6dc321c050d2148bdab30fefda1415b5464f',
  '88a308eddd380eac977dc630dbe38a5ac84da5a33aa8d2de7d56fe9c4d3b8479',
  '4705171eafd4306599cd524178dc4377220fa5495432ffb1e1c7172cd7ac6f43'
];
(async()=>{await run(false);await run(true);})().catch(e=>{console.error(e);process.exitCode=1;});

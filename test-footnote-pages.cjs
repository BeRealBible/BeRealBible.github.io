'use strict';
// Test the print data and the same lazy decoder used by the reader.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
const context={atob,BIBLE_SOURCE:require('./data/bible-source'),V25LineLayout:require('./v25/line-layout'),V25Scripture:require('./v25/scripture')};
context.window=context;
for(const file of ['v25-original-data.js','v25/line-store.js'])vm.runInNewContext(read(file),context);
const meta=context.V25OriginalData;
for(const [k,file] of Object.entries(meta.packs))meta.installPack(k,JSON.parse(read('paper-pages/'+file)));
module.exports=meta;

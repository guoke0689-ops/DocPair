#!/usr/bin/env node
'use strict';
// Local model assisted positioning only. This command has no live mode.
const delta=require('../src/delta');
const {read}=require('./delta');
const help='docpair-local MODEL_DIR before.md after.md current.md [en-zh|zh-en]';
async function run(args) {
  if(args.length===1 && args[0]==='--help') return {usage:help};
  const [dir,old,newer,target,pair='en-zh']=args;
  if(![4,5].includes(args.length)||!['en-zh','zh-en'].includes(pair)) throw Error(help);
  const documents=[old,newer,target].map(read);
  const [sourceLang,targetLang]=pair.split('-');
  const encoder=await require('../src/local-model').load(dir);
  const review=await delta.planLocal(...documents,{sourceLang,targetLang},encoder);
  return {mode:'local-position',requests:0,alignmentVersion:6,...review};
}
if(require.main===module) run(process.argv.slice(2))
  .then(x=>console.log(JSON.stringify(x,null,2)))
  .catch(()=>{console.error('Check the pinned local model, language pair and Markdown files. Usage: '+help);process.exitCode=2;});
module.exports={run};

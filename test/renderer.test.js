import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createWorkspace,loadWorkspace,saveWorkspace,getSettings,setSettings} from '../packages/workspace/index.js';
test('desktop renderer reads workspace, persists new flow, preferences and external additions',async()=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'nxflow-render-'));process.env.NXFLOW_CONFIG_DIR=path.join(base,'config');const dir=path.join(base,'work');createWorkspace(dir,'Team');
 const dom=new JSDOM('<!doctype html><html><body><div id="app"></div><input id="import" type="file"></body></html>',{url:'http://localhost:4317/'});
 const {window}=dom;const original={};for(const k of ['window','document','NodeFilter','matchMedia','setInterval'])original[k]=globalThis[k];
 let poll;globalThis.window=window;globalThis.document=window.document;globalThis.NodeFilter=window.NodeFilter;globalThis.matchMedia=()=>({matches:false});globalThis.setInterval=fn=>{poll=fn;return 0;};
 window.nxflow={settings:async()=>getSettings(),updateSettings:async patch=>setSettings(patch),readWorkspace:async()=>loadWorkspace(dir),saveWorkspace:async(revision,model)=>saveWorkspace(dir,revision,model)};
 const wait=()=>new Promise(r=>setTimeout(r,30));
 try{
  await import('../public/app.js');await wait();
  const click=action=>window.document.querySelector('[data-action="'+action+'"]').click();
  assert.match(window.document.body.textContent,/Team/);
  window.document.querySelector('[data-action="page"][data-id="flows"]').click();click('new-flow');await wait();
  assert.equal(loadWorkspace(dir).model.flows.length,1);
  window.document.querySelector('[data-action="add-node"][data-id="evaluate"]').click();await wait();
  click('view-list');await wait();
  const evalRow=window.document.querySelector('.block-row.active');assert.ok(evalRow.textContent.includes('Evaluate'));
  const name=window.document.querySelector('[data-field="node.name"]');name.value='Agent transform';name.dispatchEvent(new window.Event('change',{bubbles:true}));await wait();
  assert.equal(loadWorkspace(dir).model.flows[0].nodes[1].name,'Agent transform');
  click('view-diagram');assert.match(window.document.querySelector('.node.active').textContent,/Agent transform/);
  click('undo');await wait();assert.equal(loadWorkspace(dir).model.flows[0].nodes[1].name,'evaluate1');
  click('redo');await wait();assert.equal(loadWorkspace(dir).model.flows[0].nodes[1].name,'Agent transform');
  click('view-list');
  const text=window.document.querySelector('[data-field="blockSearch"]');text.value='Agent transform';text.dispatchEvent(new window.Event('input',{bubbles:true}));assert.equal(window.document.querySelectorAll('.block-row').length,1);
  click('settings');const lang=window.document.querySelector('[data-field="settings.language"]');lang.value='en';lang.dispatchEvent(new window.Event('change',{bubbles:true}));await wait();
  assert.match(window.document.body.textContent,/Global settings/);assert.equal(getSettings().language,'en');
  const theme=window.document.querySelector('[data-field="settings.theme"]');theme.value='light';theme.dispatchEvent(new window.Event('change',{bubbles:true}));await wait();
  assert.equal(window.document.documentElement.dataset.theme,'light');
  click('back-workspace');
  const snap=loadWorkspace(dir);snap.model.collections.push({id:'external',name:'Agent added',variables:[],items:[]});saveWorkspace(dir,snap.revision,snap.model);await poll();await wait();
  assert.match(window.document.body.textContent,/Agent added/);
 }finally{for(const [k,v] of Object.entries(original)){if(v===undefined)delete globalThis[k];else globalThis[k]=v;}dom.window.close();fs.rmSync(base,{recursive:true,force:true});}
});

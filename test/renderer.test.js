import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createSecretVault} from '../apps/desktop/secrets.js';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createWorkspace,loadWorkspace,saveWorkspace,getSettings,setSettings} from '../packages/workspace/index.js';
test('desktop renderer reads workspace, persists new flow, preferences and external additions',async()=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'nxflow-render-'));process.env.NXFLOW_CONFIG_DIR=path.join(base,'config');const dir=path.join(base,'work');const initial=createWorkspace(dir,'Team');initial.model.environments=[{id:'qa',name:'QA',variables:[{key:'token',secret:true,value:'',enabled:true}]}];saveWorkspace(dir,initial.revision,initial.model);
 const vault=createSecretVault({available:async()=>true,encrypt:async text=>Buffer.from(text).map(v=>v^123),decrypt:async data=>data.map(v=>v^123).toString()});
 const dom=new JSDOM('<!doctype html><html><body><div id="app"></div><input id="import" type="file"></body></html>',{url:'http://localhost:4317/'});
 const {window}=dom;const original={};for(const k of ['window','document','NodeFilter','matchMedia','setInterval'])original[k]=globalThis[k];
 let poll;globalThis.window=window;globalThis.document=window.document;globalThis.NodeFilter=window.NodeFilter;globalThis.matchMedia=()=>({matches:false});globalThis.setInterval=fn=>{poll=fn;return 0;};
 window.nxflow={settings:async()=>getSettings(),updateSettings:async patch=>setSettings(patch),readWorkspace:async()=>vault.hydrate(loadWorkspace(dir)),saveWorkspace:async(revision,model)=>vault.save(dir,revision,model)};
 const wait=()=>new Promise(r=>setTimeout(r,30));
 try{
  await import('../public/app.js');await wait();
  const click=action=>window.document.querySelector('[data-action="'+action+'"]').click();
  assert.match(window.document.body.textContent,/Team/);
  window.document.querySelector('[data-action="page"][data-id="environments"]').click();
  const secret=window.document.querySelector('input[type="password"]');
  secret.value='saved-on-input';secret.dispatchEvent(new window.Event('input',{bubbles:true}));await wait();
  assert.equal(loadWorkspace(dir).model.environments[0].variables[0].value,'');
  assert.equal((await vault.hydrate(loadWorkspace(dir))).model.environments[0].variables[0].value,'saved-on-input');
  click('workspace-home');await wait();click('reload-workspace');await wait();click('back-workspace');
  window.document.querySelector('[data-action="page"][data-id="environments"]').click();
  assert.equal(window.document.querySelector('input[type="password"]').value,'saved-on-input');
  window.document.querySelector('[data-action="page"][data-id="flows"]').click();click('new-flow');await wait();
  assert.equal(loadWorkspace(dir).model.flows.length,1);
  window.document.querySelector('[data-action="add-node"][data-id="evaluate"]').click();await wait();
  click('view-list');await wait();
  const evalRow=window.document.querySelector('.block-row.active');assert.ok(evalRow.textContent.includes('Evaluate'));
  const name=window.document.querySelector('[data-field="node.name"]');name.value='Agent transform';name.dispatchEvent(new window.Event('change',{bubbles:true}));await wait();
  assert.equal(loadWorkspace(dir).model.flows[0].nodes[1].name,'Agent transform');
  click('view-diagram');assert.match(window.document.querySelector('.node.active').textContent,/Agent transform/);
  // Drag node and assert connector changes before pointerup.
  const moving=window.document.querySelector('.node.active'),edge=()=>window.document.querySelector('[data-edge-layer] path').getAttribute('d'),before=edge();
  moving.dispatchEvent(new window.MouseEvent('pointerdown',{bubbles:true,clientX:100,clientY:100}));
  moving.dispatchEvent(new window.MouseEvent('pointermove',{bubbles:true,clientX:180,clientY:160}));
  assert.notEqual(edge(),before);
  moving.dispatchEvent(new window.MouseEvent('pointerup',{bubbles:true}));await wait();
  click('undo');await wait(); // undo move, then existing test undoes rename

  click('undo');await wait();assert.equal(loadWorkspace(dir).model.flows[0].nodes[1].name,'evaluate1');
  click('redo');await wait();assert.equal(loadWorkspace(dir).model.flows[0].nodes[1].name,'Agent transform');
  click('view-list');
  click('add-binding');await wait();
  const alias=window.document.querySelector('[data-field="binding.name.0"]');alias.value='payload';alias.dispatchEvent(new window.Event('change',{bubbles:true}));await wait();
  const source=window.document.querySelector('[data-field="binding.source.0"]');source.value='{{input}}';source.dispatchEvent(new window.Event('change',{bubbles:true}));await wait();
  assert.deepEqual(loadWorkspace(dir).model.flows[0].nodes[1].properties.inputs,[{name:'payload',expression:'{{input}}'}]);
  click('view-diagram');
  const outPort=window.document.querySelector('[data-port="input"][data-direction="outputs"]');
  const inPort=window.document.querySelector('[data-port="input:+"][data-direction="inputs"]');
  outPort.dispatchEvent(new window.MouseEvent('pointerdown',{bubbles:true,clientX:100,clientY:100}));
  inPort.dispatchEvent(new window.MouseEvent('pointerup',{bubbles:true,clientX:200,clientY:200}));await wait();
  const wired=loadWorkspace(dir).model.flows[0];assert.ok(wired.edges.some(e=>e.kind==='data'&&e.toPort==='input:value1'));
  assert.ok(window.document.querySelector('[data-edge-layer] path[stroke-dasharray]'));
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

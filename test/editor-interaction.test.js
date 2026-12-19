import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {newFlow} from '../public/flow-model.js';
test('canvas menu, free placement, wire deletion/undo, request picker and variable fallback',async()=>{
 const dom=new JSDOM('<!doctype html><html><body><div id="app"></div><input id="import" type="file"></body></html>',{url:'http://localhost:4317/'});
 const {window}=dom,original={};for(const k of ['window','document','NodeFilter','matchMedia','localStorage'])original[k]=globalThis[k];
 globalThis.window=window;globalThis.document=window.document;globalThis.NodeFilter=window.NodeFilter;globalThis.matchMedia=()=>({matches:false});Object.defineProperty(globalThis,'localStorage',{value:window.localStorage,configurable:true,writable:true});
 const f=newFlow('Test'),model={collections:[{id:'c1',name:'Service',variables:[],items:[{id:'r1',name:'Lookup',method:'GET',url:'{{baseUrl}}/lookup',auth:{type:'none'},headers:[],params:[],bodyType:'none',body:''}]}],environments:[{id:'qa',name:'QA',variables:[{key:'baseUrl',value:'https://example.test'}]}],globals:[],activeEnv:'qa',flows:[f]};
 window.localStorage.setItem('nxflow.v1',JSON.stringify(model));
 const q=(s)=>window.document.querySelector(s),click=(s)=>{const el=q(s);assert.ok(el,s);el.click();},state=()=>JSON.parse(window.localStorage.getItem('nxflow.v1')).flows[0];
 try{
  await import('../public/app.js');click('[data-action="page"][data-id="flows"]');
  q('.canvas').dispatchEvent(new window.MouseEvent('contextmenu',{bubbles:true,clientX:400,clientY:250,button:2}));
  assert.ok(q('.canvas-menu'));
  const search=q('[data-field="canvasSearch"]');search.value='request';search.dispatchEvent(new window.Event('input',{bubbles:true}));
  click('[data-action="canvas-add-node"][data-id="request"]');
  let request=state().nodes.find(n=>n.type==='request');assert.ok(request);assert.deepEqual(state().layout[request.id],{x:400,y:250});assert.equal(state().edges.length,1);
  click('[data-action="pick-request"]');click('[data-action="choose-request"][data-id="r1"]');
  assert.equal(state().nodes.find(n=>n.id===request.id).properties.requestId,'r1');
  assert.ok(q('.request-inspector'));assert.match(q('.variable-origin').textContent,/Environment/);assert.equal(q('details.advanced').open,false);
  assert.equal(q('[data-port="headers"][data-direction="outputs"]'),null);
  click('[data-action="toggle-request-ports"]');assert.ok(q('[data-port="headers"][data-direction="outputs"]'));
  click('[data-action="toggle-request-ports"]');assert.equal(q('[data-port="headers"][data-direction="outputs"]'),null);
  click('[data-action="edit-flow-request"]');assert.ok(q('[data-action="return-flow"]'));click('[data-action="return-flow"]');assert.ok(q('.request-inspector'));
  // connect Start data to the variable, then remove the wire by context menu;
  // this removes the automatically created Select and restores the environment fallback.
  const from=q('[data-port="input"][data-direction="outputs"]'),to=q('[data-port="var:baseUrl"][data-direction="inputs"]');
  from.click();to.click();
  let wire=state().edges.find(e=>e.kind==='data');assert.ok(wire);assert.equal(state().nodes.find(n=>n.id===request.id).properties.sources.baseUrl.type,'select');
  q('[data-wire="'+wire.id+'"]').dispatchEvent(new window.MouseEvent('contextmenu',{bubbles:true,clientX:350,clientY:180,button:2}));
  click('[data-action="remove-edge"][data-id="'+wire.id+'"]');assert.equal(state().edges.length,1);assert.equal(state().nodes.find(n=>n.id===request.id).properties.sources.baseUrl,undefined);assert.match(q('.variable-origin').textContent,/Environment/);
  click('[data-action="undo"]');assert.ok(state().edges.some(e=>e.id===wire.id));
  q('[data-wire="'+wire.id+'"]').dispatchEvent(new window.MouseEvent('click',{bubbles:true,clientX:350,clientY:180}));
  window.document.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Delete',bubbles:true}));assert.ok(!state().edges.some(e=>e.id===wire.id));
  // Ordinary pointer click opens the add menu; dragging to pan does not.
  let canvas=q('.canvas');canvas.dispatchEvent(new window.MouseEvent('pointerdown',{bubbles:true,clientX:550,clientY:320}));canvas.dispatchEvent(new window.MouseEvent('pointerup',{bubbles:true,clientX:550,clientY:320}));assert.ok(q('.canvas-menu'));
  click('[data-action="close-canvas-menu"]');canvas=q('.canvas');canvas.dispatchEvent(new window.MouseEvent('pointerdown',{bubbles:true,clientX:550,clientY:320}));canvas.dispatchEvent(new window.MouseEvent('pointermove',{bubbles:true,clientX:500,clientY:290}));canvas.dispatchEvent(new window.MouseEvent('pointerup',{bubbles:true,clientX:500,clientY:290}));assert.equal(q('.canvas-menu'),null);
 }finally{for(const [k,v] of Object.entries(original)){if(v===undefined)delete globalThis[k];else Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});}dom.window.close();}
});

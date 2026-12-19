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
  // Dragging an output onto a blank area opens context-filtered insertion,
  // with one undo restoring both node and cable.
  let output=q('[data-port="body"][data-direction="outputs"]'),blank=q('.canvas');
  output.dispatchEvent(new window.MouseEvent('pointerdown',{bubbles:true,clientX:300,clientY:210}));
  blank.dispatchEvent(new window.MouseEvent('pointermove',{bubbles:true,clientX:600,clientY:330}));
  blank.dispatchEvent(new window.MouseEvent('pointerup',{bubbles:true,clientX:600,clientY:330}));
  assert.match(q('.canvas-menu').textContent,/Conectar a un nuevo bloque/);
  assert.equal(q('[data-action="canvas-add-node"][data-id="string"]'),null);
  click('[data-action="canvas-add-node"][data-id="evaluate"]');
  const evaluate=state().nodes.find(n=>n.type==='evaluate');
  assert.equal(evaluate.properties.inputs[0].name,'value1');
  assert.ok(state().edges.some(e=>e.from===request.id&&e.to===evaluate.id&&e.toPort==='input:value1'));
  click('[data-action="undo"]');assert.ok(!state().nodes.some(n=>n.id===evaluate.id));
  // Ordinary pointer click opens the add menu; dragging to pan does not.
  let canvas=q('.canvas');canvas.dispatchEvent(new window.MouseEvent('pointerdown',{bubbles:true,clientX:550,clientY:320}));canvas.dispatchEvent(new window.MouseEvent('pointerup',{bubbles:true,clientX:550,clientY:320}));assert.ok(q('.canvas-menu'));
  click('[data-action="close-canvas-menu"]');canvas=q('.canvas');canvas.dispatchEvent(new window.MouseEvent('pointerdown',{bubbles:true,clientX:550,clientY:320}));canvas.dispatchEvent(new window.MouseEvent('pointermove',{bubbles:true,clientX:500,clientY:290}));canvas.dispatchEvent(new window.MouseEvent('pointerup',{bubbles:true,clientX:500,clientY:290}));assert.equal(q('.canvas-menu'),null);
  // The Start result contains typed inputs. Create an extraction from the exact port
  // and confirm the data path is saved with the new connection.
  click('[data-action="toggle-results"]');
  const input=q('[data-field="flowInput"]');if(input){input.value='{"journeys":[{"segment.id":"ABC"}]}';input.dispatchEvent(new window.Event('change',{bubbles:true}));}
  click('[data-action="run-flow"]');
  for(let i=0;i<30&&q('[data-action="cancel"]');i++)await new Promise(r=>setTimeout(r,20));
  const start=state().nodes.find(n=>n.type==='start');
  click('[data-action="inspect-output"][data-id="'+start.id+'"]');
  const path=q('[data-field="outputPath"]');assert.ok(path);assert.ok([...path.options].some(o=>o.value==='/journeys/0/segment.id'));
  path.value='/journeys/0/segment.id';
  click('[data-action="extract-output"]');
  const extraction=state().nodes.find(n=>n.type==='select');assert.equal(extraction.properties.source.path,'/journeys/0/segment.id');assert.ok(state().edges.some(e=>e.from===start.id&&e.port==='input'&&e.to===extraction.id));
 }finally{for(const [k,v] of Object.entries(original)){if(v===undefined)delete globalThis[k];else Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});}dom.window.close();}
});

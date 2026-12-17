import test from 'node:test';
import assert from 'node:assert/strict';
import {exportWorkspace,exportEnvironment} from '../public/exports.js';
import {importPostman,runFlow} from '../public/core.js';
import {newFlow,addBlock,connect,validateFlow,updateBlock,edgeGeometry,upstreamNodes} from '../public/flow-model.js';
import {evaluateScript} from '../src/evaluate.js';
test('exports preserve secret flag and opted-in live value without mutating workspace',()=>{
 const env={id:'qa',name:'QA',variables:[{key:'baseUrl',value:'https://example.com',enabled:true},{key:'apiKey',value:'fictitious-secret',secret:true,enabled:false}]};
 const model={collections:[],environments:[env],flows:[],globals:[],activeEnv:'qa'};
 assert.equal(exportWorkspace(model).workspace.environments[0].variables[1].value,'');
 assert.equal(exportWorkspace(model,{includeSecrets:true}).workspace.environments[0].variables[1].value,'fictitious-secret');
 const safe=exportEnvironment(env),full=exportEnvironment(env,{includeSecrets:true});
 assert.equal(safe.values[1].value,'');assert.equal(full.values[1].value,'fictitious-secret');assert.equal(full.values[1].type,'secret');
 const imported=importPostman(full).value.variables[1];assert.equal(imported.secret,true);assert.equal(imported.enabled,false);assert.equal(imported.value,'fictitious-secret');
 assert.equal(model.environments[0].variables[1].value,'fictitious-secret');
});
test('Evaluate inputs resolve typed references and literals, support direct aliases and inputs object',async()=>{
 const f=newFlow('Bindings');const req=addBlock(f,'request','availability',f.start);req.properties.requestId='r';
 const ev=addBlock(f,'evaluate','transform',req.id);
 updateBlock(f,ev.id,'inputs',[{name:'body',expression:'{{blocks.'+req.id+'.body}}'},{name:'status',expression:'{{blocks.'+req.id+'.status}}'},{name:'count',expression:'2'},{name:'enabled',expression:'true'},{name:'origin',expression:'{{input.origin}}'}]);
 ev.properties.mode='javascript';ev.properties.script='return {status,segments: body.segments.map(x=>x.id),count: inputs.count,enabled,origin};';
 const out=addBlock(f,'output','result',ev.id);out.properties.expression='"{{blocks.'+ev.id+'}}"';
 const config={collections:[{items:[{id:'r',method:'GET',url:'https://example.com'}]}],input:{origin:'BOG'},execute:async()=>({status:200,body:{segments:[{id:'A'},{id:'B'}]}}),evaluateScript};
 assert.deepEqual((await runFlow(f,config)).at(-1).result,{status:200,segments:['A','B'],count:2,enabled:true,origin:'BOG'});
 ev.properties.mode='json';ev.properties.expression='{"status":"{{inputs.status}}","body":"{{inputs.body}}"}';
 assert.deepEqual((await runFlow(f,config)).at(-1).result,{status:200,body:{segments:[{id:'A'},{id:'B'}]}});
 assert.throws(()=>updateBlock(f,ev.id,'inputs',[{name:'return',expression:'1'}]),/alias/);
 assert.throws(()=>updateBlock(f,ev.id,'inputs',[{name:'x',expression:'1'},{name:'x',expression:'2'}]),/alias/);
 ev.properties.inputs=[{name:'missing',expression:'{{flow.absent}}'}];await assert.rejects(runFlow(f,config),/Variable no definida/);
});
test('edges geometry follows source and destination, upstream sources exclude disconnected blocks',()=>{
 const f=newFlow('Geometry');const r=addBlock(f,'request','Request',f.start),ev=addBlock(f,'evaluate','Evaluate',r.id),unlinked=addBlock(f,'output','Unlinked');
 const edge=f.edges.find(e=>e.from===r.id);const before=edgeGeometry(f,edge);
 f.layout[r.id]={x:600,y:400};const moved=edgeGeometry(f,edge);assert.notEqual(moved.path,before.path);assert.match(moved.path,/^M 836 465/);
 f.layout[ev.id]={x:800,y:500};assert.match(edgeGeometry(f,edge).path,/800 565$/);
 assert.deepEqual(upstreamNodes(f,ev.id).map(x=>x.id),[f.start,r.id]);assert.ok(!upstreamNodes(f,ev.id).some(x=>x.id===unlinked.id));
});

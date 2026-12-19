import test from 'node:test';
import assert from 'node:assert/strict';
import {newFlow,addBlock,connectPorts,validateFlow} from '../public/flow-model.js';
import {runFlow} from '../public/core.js';
import {exportFlowPackage,importFlowPackage} from '../public/flow-package.js';
import {emptyModel} from '../packages/workspace/index.js';
const saved={id:'req',name:'Lookup',method:'GET',url:'https://example.test/{{id}}',headers:[],params:[],auth:{type:'none'},bodyType:'none',body:''};
const collections=[{id:'c',name:'API',variables:[],items:[saved]}];
const requestFor=id=>id===saved.id?saved:undefined;
const end=f=>f.nodes.find(n=>n.type==='done');
const wire=(f,a,port,b,toPort,kind='data',path)=>connectPorts(f,{from:a.id,port,to:b.id,toPort,kind,path},requestFor);
function fixture(){
 const f=newFlow('Data driven'),s=f.nodes[0],r=addBlock(f,'request','Lookup');
 s.properties.parameters={id:'A'};
 r.properties.requestId=saved.id;r.properties.trigger='data';
 wire(f,s,'input:id',r,'var:id');wire(f,r,'done',end(f),'start','execution');
 return {f,s,r};
}
test('data-ready Request waits for active upstream data and round-trips with dependencies',async()=>{
 const {f,r}=fixture(),model={...emptyModel(),collections,flows:[f]};
 assert.equal(validateFlow(f,requestFor,requestFor).valid,true);
 const imported=importFlowPackage(emptyModel(),exportFlowPackage(model,f.id)).model;
 const calls=[],details=[];
 const events=await runFlow(imported.flows[0],{collections:imported.collections,input:{id:'B'},execute:async req=>{calls.push(req.url);return {status:200,body:{'segment.id':['abc']}};},onStep:(n,state,result,iteration,meta)=>{if(n.id===r.id&&state==='done')details.push(meta);}});
 assert.deepEqual(calls,['https://example.test/B']);
 assert.deepEqual(details[0].inputs,{'var:id':'B'});
 assert.deepEqual(details[0].outputs.body,{'segment.id':['abc']});
 assert.deepEqual(details[0].signals,['done','success']);
 assert.equal(events.at(-1).type,'done');
});
test('explicit Send takes precedence; isolated and signal-only requests never send just because data exists',async()=>{
 const {f,s,r}=fixture();let calls=0;const execute=async()=>{calls++;return {status:200,body:{}};};
 r.properties.trigger='signal';await runFlow(f,{collections,execute});assert.equal(calls,0);
 r.properties.trigger='data';f.edges=f.edges.filter(e=>e.to!==r.id);await runFlow(f,{collections,execute});assert.equal(calls,0);
 wire(f,s,'input:id',r,'var:id');const branch=addBlock(f,'condition','False');
 branch.properties.expression='false';wire(f,s,'start',branch,'start','execution');wire(f,branch,'true',r,'send','execution');
 await runFlow(f,{collections,execute});assert.equal(calls,0);
 branch.properties.expression='true';await runFlow(f,{collections,execute});assert.equal(calls,1);
});
test('Select can extract JSON Pointer fields with dots, slashes and arrays, and preview redacts marked secrets',async()=>{
 const {f,r}=fixture(),sel=addBlock(f,'select','Extract'),out=addBlock(f,'display','Display');
 wire(f,r,'body',sel,'value','data','/nested.key/a~1b/0');wire(f,sel,'result',out,'value');wire(f,out,'done',end(f),'start','execution');
 const meta=[];
 const events=await runFlow(f,{collections,globals:[{key:'token',secret:true,value:'private-token'}],execute:async()=>({status:200,body:{'nested.key':{'a/b':['private-token']}}}),onStep:(n,state,result,i,details)=>{if(state==='done')meta.push(details);}});
 assert.equal(events.find(ev=>ev.id===sel.id).result,'[REDACTED]');
 assert.equal(meta.find(m=>m.outputs.body).outputs.body['nested.key']['a/b'][0],'[REDACTED]');
 assert.throws(()=>wire(f,r,'body',sel,'value','data','/__proto__'),/Invalid data path/);
});

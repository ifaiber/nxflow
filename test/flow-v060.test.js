import test from 'node:test';
import assert from 'node:assert/strict';
import {newFlow,addBlock,connectPorts,validateFlow,blockPorts,updateBlock} from '../public/flow-model.js';
import {runFlow} from '../public/core.js';
import {createFlowSnapshot} from '../public/flow-versions.js';
import {exportFlowPackage,importFlowPackage} from '../public/flow-package.js';
import {emptyModel} from '../packages/workspace/index.js';
const end=f=>f.nodes.find(n=>n.type==='done');
const exec=(f,a,b,port='done')=>connectPorts(f,{from:a.id,port,to:b.id});
const data=(f,a,port,b,toPort)=>connectPorts(f,{from:a.id,port,to:b.id,toPort,kind:'data'});
const binding=(name,expression='null')=>({name,expression});
test('variable name and stable ID stay synchronized after set, increment, append and delete',async()=>{
 const f=newFlow('aliases'),v=addBlock(f,'createVariable','Create',f.start);v.properties.key='amount';v.properties.source={type:'number',value:1};
 const inc=addBlock(f,'variables','Increment',v.id);inc.properties.operation='increment';inc.properties.expression='{"amount":2}';
 const read=addBlock(f,'evaluate','Read',inc.id);read.properties.inputs=[{name:'x',source:{type:'getVariable',key:v.id}}];read.properties.expression='{"byId":"{{inputs.x}}","byName":"{{flow.amount}}"}';
 assert.deepEqual((await runFlow(f,{})).at(-1).result,{byId:3,byName:3});
 const del=addBlock(f,'variables','Delete',inc.id);del.properties.operation='delete';del.properties.expression='["amount"]';
 f.edges=f.edges.filter(e=>e.from!==inc.id&&e.from!==del.id);exec(f,inc,del);exec(f,del,read);
 await assert.rejects(runFlow(f,{}),/Missing data dependencies|Missing getVariable/);
});
test('multi-case condition executes first matching branch only and supports default',async()=>{
 const f=newFlow('Switch'),s=addBlock(f,'switch','Route',f.start),a=addBlock(f,'output','A'),b=addBlock(f,'output','B'),d=addBlock(f,'output','Default');
 f.nodes[0].properties.parameters={status:200};s.properties.cases=[{id:'first',label:'First',expression:'{"left":"{{input.status}}","op":"eq","right":200}'},{id:'second',label:'Second',expression:'true'}];
 for(const [n,value] of [[a,'A'],[b,'B'],[d,'Default']]){n.properties.expression=JSON.stringify(value);exec(f,n,end(f));}
 exec(f,s,a,'case:first');exec(f,s,b,'case:second');exec(f,s,d,'default');
 assert.equal((await runFlow(f,{})).at(-1).result,'A');
 assert.equal((await runFlow(f,{input:{status:400}})).at(-1).result,'B');
 s.properties.cases[1].expression='false';assert.equal((await runFlow(f,{input:{status:400}})).at(-1).result,'Default');
 assert(blockPorts(s).outputs.some(p=>p.id==='case:first'));
 updateBlock(f,s.id,'cases',s.properties.cases.slice(0,1));assert(!f.edges.some(e=>e.port==='case:second'));
});
test('Join waits for both data producers and preserves structured results',async()=>{
 const f=newFlow('Join'),a=addBlock(f,'output','A'),b=addBlock(f,'output','B'),j=addBlock(f,'join','Join');
 f.edges=[];a.properties.expression='1';b.properties.expression='{"ok":true}';j.properties.inputs=[binding('a'),binding('b')];
 exec(f,f.nodes[0],a,'start');exec(f,f.nodes[0],b,'start');exec(f,a,j);exec(f,b,j);data(f,a,'result',j,'input:a');data(f,b,'result',j,'input:b');exec(f,j,end(f));
 const events=await runFlow(f,{});assert.equal(events.filter(e=>e.id===j.id).length,1);assert.deepEqual(events.at(-1).result,{a:1,b:{ok:true}});
});
test('typed subflow contract, parent configuration, named outputs and pinned snapshot survive portable export',async()=>{
 const child=newFlow('Child'),out=addBlock(child,'output','Result',child.start);
 child.nodes[0].properties.parameterTypes={amount:{type:'number',required:true}};
 child.configurations=[{key:'currency',value:'USD'}];out.properties.outputName='details';out.properties.expression='{"amount":"{{input.amount}}","currency":"{{configuration.currency}}"}';
 const snap=createFlowSnapshot(child,'v1');out.properties.expression='{"changed":true}';
 const parent=newFlow('Parent'),call=addBlock(parent,'flow','Call',parent.start);
 call.properties.flowId=child.id;call.properties.snapshotId=snap.id;call.properties.inputs=[binding('amount','42')];call.properties.configurations=[binding('currency','"COP"')];call.properties.outputNames=['details'];
 data(parent,call,'output:details',end(parent),'result');
 const m={...emptyModel(),flows:[parent,child]};
 assert.deepEqual((await runFlow(parent,{flows:m.flows})).at(-1).result,{amount:42,currency:'COP'});
 const pkg=exportFlowPackage(m,parent.id);assert.equal(pkg.workspace.flows.find(f=>f.id===child.id).snapshots.length,1);
 const imported=importFlowPackage(emptyModel(),pkg).model;assert.deepEqual((await runFlow(imported.flows.find(f=>f.id===parent.id),{flows:imported.flows})).at(-1).result,{amount:42,currency:'COP'});
 call.properties.inputs=[binding('amount','"wrong"')];await assert.rejects(runFlow(parent,{flows:m.flows}),/Invalid input type/);
 call.properties.inputs=[];await assert.rejects(runFlow(parent,{flows:m.flows}),/Missing required subflow input/);
 call.properties.snapshotId='missing';await assert.rejects(runFlow(parent,{flows:m.flows}),/Unknown snapshot/);
});
test('malformed snapshots and duplicate variable identities fail validation',()=>{
 const f=newFlow('Invalid');f.snapshots=[{id:'fake',name:'bad',graph:{}}];assert.equal(validateFlow(f).valid,false);
 delete f.snapshots;const a=addBlock(f,'createVariable','A',f.start),b=addBlock(f,'createVariable','B',a.id);assert.equal(a.properties.key,b.properties.key);assert.match(validateFlow(f).errors.join(' '),/duplicate variable/);
});
test('While ends on predicate, Break and Continue affect only current loop, runaway is bounded',async()=>{
 const f=newFlow('While'),v=addBlock(f,'createVariable','Counter',f.start);v.properties.key='count';v.properties.source={type:'number',value:0};
 const loop=addBlock(f,'while','Loop',v.id);loop.properties.expression='{"left":"{{flow.count}}","op":"lt","right":3}';loop.properties.maxItems=5;
 const inc=addBlock(f,'variables','Increment');inc.properties.operation='increment';inc.properties.expression='{"count":1}';exec(f,loop,inc,'each');exec(f,loop,end(f));data(f,loop,'results',end(f),'result');
 assert.equal((await runFlow(f,{})).at(-1).result.length,3);
 loop.properties.expression='true';await assert.rejects(runFlow(f,{}),/While iteration limit/);
 const br=addBlock(f,'break','Break');exec(f,inc,br);assert.deepEqual((await runFlow(f,{})).at(-1).result,[]);
 br.type='continue';await assert.rejects(runFlow(f,{}),/While iteration limit/);
 loop.properties.expression='{"left":"{{flow.count}}","op":"lt","right":3}';assert.deepEqual((await runFlow(f,{})).at(-1).result,[]);
});
test('explicit error branch can recover without activating successful path; cancellation propagates',async()=>{
 const f=newFlow('Errors'),a=addBlock(f,'assert','Check',f.start),recover=addBlock(f,'output','Recover');a.properties.expression='false';
 const done=end(f);recover.properties.expression='"unused"';exec(f,a,recover,'error');data(f,a,'errorDetails',recover,'value');exec(f,recover,done);
 // Done remains on the successful path, but only receives a signal from recovery.
 const seen=[];const events=await runFlow(f,{onStep:(n,state)=>seen.push([n.name,state])});assert.match(events.at(-1).result.error,/Assertion failed/);assert(seen.some(([name,state])=>name==='Check'&&state==='error'));
 const controller=new AbortController();controller.abort();await assert.rejects(runFlow(f,{signal:controller.signal}),/cancelada/);
});

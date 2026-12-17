import test from 'node:test';
import assert from 'node:assert/strict';
import {newFlow,addBlock,connect,connectPorts} from '../public/flow-model.js';
import {resolve,prepare,contextFor,importPostman,runFlow,evaluateCondition} from '../public/core.js';
test('resolve preserves types and respects scopes',()=>{
 const ctx=contextFor({globals:[{key:'x',value:'global'}],collection:{variables:[{key:'x',value:'collection'}]},environment:{variables:[{key:'x',value:'env'}]},input:{amount:123,items:[1,2]}});
 assert.deepEqual(resolve({a:'{{input.amount}}',b:'{{input.items}}',x:'{{x}}',s:'value {{global.x}}'},ctx),{a:123,b:[1,2],x:'env',s:'value global'});
 assert.throws(()=>resolve('{{unknown}}',ctx),/Variable no definida/);
 assert.throws(()=>resolve('{{input.constructor}}',ctx),/Variable no definida/);
});
test('prepare body, query, bearer and basic authentication',()=>{
 const p=prepare({url:'{{baseUrl}}/a',method:'POST',bodyType:'json',body:'{"amount":"{{input.amount}}"}',params:[{key:'q',value:'a b'}],headers:[],auth:{type:'bearer',token:'{{token}}'}},{baseUrl:'https://example.com',input:{amount:42},token:'abc'});
 assert.equal(p.url,'https://example.com/a?q=a+b');assert.deepEqual(JSON.parse(p.body),{amount:42});assert.ok(p.headers.some(h=>h[1]==='Bearer abc'));
 assert.equal(prepare({url:'https://example.com',method:'GET',auth:{type:'basic',username:'a',password:'b'}},{}).headers[0][1],'Basic YTpi');
 assert.throws(()=>prepare({url:'file:///etc/passwd'},{}),/HTTP/);
});
test('import nested Postman collection with inherited auth and warnings',()=>{
 const x=importPostman({info:{name:'Travel'},auth:{type:'bearer',bearer:[{key:'token',value:'{{token}}'}]},item:[{name:'folder',item:[{name:'search',event:[{}],request:{method:'POST',url:{raw:'https://example.com?q=1',query:[{key:'q',value:'1'}]},body:{mode:'raw',raw:'{}',options:{raw:{language:'json'}}}}}]}]});
 const r=x.value.items[0].items[0];assert.equal(r.auth.token,'{{token}}');assert.equal(r.url,'https://example.com');assert.equal(r.params[0].value,'1');assert.equal(r.bodyType,'json');assert.equal(x.warnings.length,1);
});
test('environment import preserves disabled and secret flags',()=>{
 const e=importPostman({name:'QA',values:[{key:'key',value:'x',type:'secret',enabled:false}]});
 assert.equal(e.kind,'environment');assert.equal(e.value.variables[0].secret,true);assert.equal(e.value.variables[0].enabled,false);
});
test('flow executes collection request, condition and typed output',async()=>{
 const flow=newFlow('HTTP');const r=addBlock(flow,'request','auth',flow.start);r.properties.requestId='req';
 const c=addBlock(flow,'condition','check',r.id);c.properties.expression='{"left":"{{blocks.auth.status}}","op":"eq","right":200}';
 const o=addBlock(flow,'output','out'),bad=addBlock(flow,'output','bad');o.properties.expression='"{{blocks.auth.body.token}}"';bad.properties.expression='false';
 const done=flow.nodes.find(n=>n.type==='done');connect(flow,c.id,'true',o.id);connect(flow,c.id,'false',bad.id);connect(flow,o.id,'done',done.id);connect(flow,bad.id,'done',done.id);
 const result=await runFlow(flow,{collections:[{variables:[],items:[{id:'req',method:'GET',url:'https://example.com'}]}],execute:async()=>({status:200,body:{token:'abc'}})});
 assert.equal(result.at(-1).result,'abc');assert.equal(result.length,5);assert.equal(evaluateCondition({op:'eq',left:1,right:'1'}),false);
});
test('cycles fail instead of running indefinitely',async()=>{
 const f=newFlow('Cycle'),a=addBlock(f,'output','a',f.start),b=addBlock(f,'output','b',a.id);
 assert.throws(()=>connectPorts(f,{from:b.id,port:'done',to:a.id}),/Ciclo/);
 f.edges.push({id:'cycle',kind:'execution',from:b.id,port:'done',to:a.id,toPort:'start'});
 await assert.rejects(runFlow(f,{collections:[],execute:async()=>{}}),/Ciclo/);
});

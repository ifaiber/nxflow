import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {newFlow,addBlock,connect,connectPorts,disconnect,updateBlock,blockPorts,validateFlow,requestVariables} from '../public/flow-model.js';
import {runFlow} from '../public/core.js';
import {sendRequest} from '../src/server.js';
import {evaluateScript} from '../src/evaluate.js';
import {createWorkspace,saveWorkspace,loadWorkspace} from '../packages/workspace/index.js';

const end=f=>f.nodes.find(n=>n.type==='done');
const data=(f,a,port,b,toPort,extra={})=>connectPorts(f,{kind:'data',from:a.id,port,to:b.id,toPort,...extra});
const control=(f,a,port,b)=>connectPorts(f,{from:a.id,port,to:b.id});
const start=f=>f.nodes.find(n=>n.type==='start');
const add=(f,type,name,properties={})=>{const n=addBlock(f,type,name);Object.assign(n.properties,properties);return n;};

test('real HTTP: request body and status cables -> Evaluate aliases -> bearer and JSON body variables',async t=>{
 const seen=[];const server=http.createServer(async(q,r)=>{let body='';for await(const x of q)body+=x;seen.push({url:q.url,auth:q.headers.authorization,body});r.setHeader('Content-Type','application/json');r.end(JSON.stringify(q.url==='/auth'?{token:'test-token',pax:2}:{ok:q.headers.authorization==='Bearer test-token',body:JSON.parse(body)}));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const base='http://127.0.0.1:'+server.address().port;
 const collections=[{items:[{id:'auth',url:base+'/auth',method:'GET'},{id:'reserve',url:'{{baseUrl}}/reserve',method:'POST',bodyType:'json',body:'{"pax":"{{pax}}","origin":"{{origin}}"}',auth:{type:'bearer',token:'{{token}}'},headers:[{key:'X-Trace',value:'{{trace}}'},{key:'Disabled',value:'{{ignored}}',enabled:false}]}]}];
 const f=newFlow('Wired');start(f).properties.parameters={origin:'BOG',trace:'default'};
 const auth=addBlock(f,'request','Authenticate',f.start);auth.properties.requestId='auth';
 const ev=addBlock(f,'evaluate','Extract',auth.id);ev.properties.mode='javascript';ev.properties.script='return {token: body.token,pax: body.pax};';ev.properties.inputs=[{name:'body',expression:'null'}];
 const reserve=addBlock(f,'request','Reserve',ev.id);reserve.properties.requestId='reserve';
 data(f,auth,'body',ev,'input:body');data(f,ev,'result',reserve,'var:token',{path:'token'});data(f,ev,'result',reserve,'var:pax',{path:'pax'});data(f,start(f),'input:origin',reserve,'var:origin');data(f,start(f),'input:trace',reserve,'var:trace');data(f,reserve,'body',end(f),'result');
 assert.deepEqual(requestVariables(collections[0].items[1]),['baseUrl','origin','pax','token','trace']);
 assert.equal(blockPorts(reserve,collections[0].items[1]).inputs.find(p=>p.id==='var:token').kind,'data');
 const result=await runFlow(f,{collections,environment:{variables:[{key:'baseUrl',value:base},{key:'token',value:'wrong'}]},input:{origin:'MDE'},execute:sendRequest,evaluateScript});
 assert.deepEqual(result.at(-1).result,{ok:true,body:{pax:2,origin:'MDE'}});assert.equal(seen.length,2);
 assert.equal(seen[1].auth,'Bearer test-token');
});
test('scheduler waits for data after control, fanout executes once, inactive branches do not fire',async()=>{
 const f=newFlow('Wait'),s=start(f),d=end(f);connect(f,s.id,'start','');
 const ev=add(f,'evaluate','consumer',{mode:'javascript',inputs:[{name:'x',expression:'null'}],script:'return x*2;'}),producer=add(f,'output','producer',{expression:'21'}),branch=add(f,'condition','choice',{expression:'true'}),bad=add(f,'output','bad',{expression:'"{{missing}}"'});control(f,s,'start',ev);control(f,s,'start',branch);control(f,branch,'true',producer);control(f,branch,'false',bad);control(f,producer,'done',ev);control(f,ev,'done',d);data(f,producer,'result',ev,'input:x');
 const states=[];const result=await runFlow(f,{evaluateScript,onStep:(n,state)=>states.push([n.name,state])});
 assert.equal(result.at(-1).result,42);assert.equal(result.filter(x=>x.id===ev.id).length,1);assert.ok(states.some(([n,state])=>n==='bad'&&state==='skipped'));
 branch.properties.expression='false';bad.properties.expression='0';await assert.rejects(runFlow(f,{evaluateScript}),/Missing data dependencies/);
});
test('HTTP success/fail routing and explicit Done, cancellation is never routed as failure',async()=>{
 const f=newFlow('Route'),s=start(f),d=end(f),r=addBlock(f,'request','r',s.id);r.properties.requestId='r';connect(f,r.id,'done','');
 const ok=add(f,'output','ok',{expression:'"success"'}),bad=add(f,'output','bad',{expression:'"failure"'});control(f,r,'success',ok);control(f,r,'fail',bad);control(f,ok,'done',d);control(f,bad,'done',d);
 const config={collections:[{items:[{id:'r',url:'https://example.com',method:'GET'}]}]};
 assert.equal((await runFlow(f,{...config,execute:async()=>({status:201})})).at(-1).result,'success');
 assert.equal((await runFlow(f,{...config,execute:async()=>({status:400})})).at(-1).result,'failure');
 assert.equal((await runFlow(f,{...config,execute:async()=>{throw Error('network');}})).at(-1).result,'failure');
 const controller=new AbortController();await assert.rejects(runFlow(f,{...config,signal:controller.signal,execute:async()=>{controller.abort();throw Error('abort');}}),/abort|cancelada/);
});
test('loop item/index and results cables isolate each iteration, zero items returns empty array',async()=>{
 const f=newFlow('Loop'),s=start(f),d=end(f),loop=addBlock(f,'foreach','loop',s.id);s.properties.parameters={items:[10,20]};data(f,s,'input:items',loop,'list');
 const ev=addBlock(f,'evaluate','each',loop.id);ev.properties.mode='javascript';ev.properties.script='return {value,index};';ev.properties.inputs=[{name:'value',expression:'null'},{name:'index',expression:'null'}];data(f,loop,'item',ev,'input:value');data(f,loop,'index',ev,'input:index');data(f,loop,'results',d,'result');
 assert.deepEqual((await runFlow(f,{evaluateScript})).at(-1).result,[{value:10,index:0},{value:20,index:1}]);
 assert.deepEqual((await runFlow(f,{input:{items:[]},evaluateScript})).at(-1).result,[]);
 const edge=data(f,loop,'item',d,'result');assert.match(validateFlow(f).errors.join(' '),/only available inside/);disconnect(f,edge.id);
});
test('port kind/type checks, alias rename, removal, and data fanout',()=>{
 const f=newFlow('Port validate'),s=start(f),d=end(f),r=addBlock(f,'request','r',s.id),ev=addBlock(f,'evaluate','e',r.id),loop=add(f,'foreach','loop');
 ev.properties.inputs=[{name:'value',expression:'null'}];
 assert.throws(()=>data(f,r,'status',loop,'list'),/Incompatible ports/);
 assert.throws(()=>connectPorts(f,{kind:'data',from:r.id,port:'done',to:ev.id,toPort:'input:value'}),/Incompatible ports/);
 const edge=data(f,r,'body',ev,'input:value');data(f,r,'body',d,'result');
 updateBlock(f,ev.id,'inputs',[{name:'renamed',expression:'null'}]);assert.equal(f.edges.find(e=>e.id===edge.id).toPort,'input:renamed');
 updateBlock(f,ev.id,'inputs',[]);assert.ok(!f.edges.some(e=>e.id===edge.id));
});
test('CLI discovers ports, creates and deletes data connection, executes same graph',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nxflow-cli-ports-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const ws=createWorkspace(dir,'Test',{activate:false}),f=newFlow('CLI'),s=start(f),d=end(f);s.properties.parameters={amount:7};const ev=addBlock(f,'evaluate','eval',s.id);ev.properties.inputs=[{name:'x',expression:'null'}];ev.properties.mode='javascript';ev.properties.script='return x+1;';ws.model.flows=[f];saveWorkspace(dir,ws.revision,ws.model);
 const cli=(...args)=>JSON.parse(execFileSync(process.execPath,['apps/cli/index.js',...args,'--workspace',dir],{encoding:'utf8'}));
 assert.ok(cli('flow','block','ports','CLI','start').outputs.some(p=>p.id==='input:amount'));
 const edge=cli('flow','block','connect','CLI','start','--port','input:amount','--to','eval','--to-port','input:x','--kind','data');assert.equal(edge.kind,'data');
 assert.equal(cli('flow','run','CLI').at(-1).result,8);assert.ok(cli('flow','connection','list','CLI').some(e=>e.id===edge.id));
 cli('flow','connection','delete','CLI',edge.id);assert.ok(!loadWorkspace(dir).model.flows[0].edges.some(e=>e.id===edge.id));
});
test('loop waits for external data from a different active execution branch',async()=>{
 const f=newFlow('Loop dependency'),s=start(f),d=end(f),loop=addBlock(f,'foreach','loop',s.id);loop.properties.items='[1,2]';
 const producer=add(f,'output','producer',{expression:'10'}),ev=addBlock(f,'evaluate','eval',loop.id);
 ev.properties.mode='javascript';ev.properties.inputs=[{name:'x',expression:'null'},{name:'base',expression:'null'}];ev.properties.script='return x+base;';
 control(f,s,'start',producer);data(f,producer,'result',ev,'input:base');data(f,loop,'item',ev,'input:x');data(f,loop,'results',d,'result');
 assert.deepEqual((await runFlow(f,{evaluateScript})).at(-1).result,[11,12]);
});
test('Get Variable, error route and missing selected paths',async()=>{
 const f=newFlow('Error'),s=start(f),d=end(f),set=addBlock(f,'variables','set',s.id);set.properties.expression='{"x":3}';const get=addBlock(f,'getVariable','get',set.id);get.properties.key='x';const ev=addBlock(f,'evaluate','eval',get.id);ev.properties.mode='javascript';ev.properties.inputs=[{name:'x',expression:'null'}];ev.properties.script='throw Error("bad "+x)';
 connect(f,ev.id,'done','');control(f,ev,'error',d);data(f,get,'value',ev,'input:x');
 assert.match((await runFlow(f,{evaluateScript})).at(-1).result.error,/bad 3/);
 data(f,get,'value',ev,'input:x',{path:'missing'});await assert.rejects(runFlow(f,{evaluateScript}),/Missing value on connection/);
});

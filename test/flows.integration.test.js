import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {runFlow} from '../public/core.js';
import {sendRequest} from '../src/server.js';
import {evaluateScript} from '../src/evaluate.js';
import {normalizeFlow,validateFlow,connect,addBlock,newFlow,listRows,updateBlock} from '../public/flow-model.js';
import {createWorkspace,saveWorkspace,loadWorkspace} from '../packages/workspace/index.js';
const exec=promisify(execFile);
function flowFixture(){
 const nodes=[
 ['s','start',{},'start'],['auth','request',{requestId:'auth'},'auth'],
 ['extract','evaluate',{mode:'javascript',script:'return { token: blocks.auth.body.accessToken };'},'extract'],
 ['save','variables',{expression:'{"token":"{{blocks.extract.token}}","sum":0,"parts":[]}'},'save'],
 ['avail','request',{requestId:'avail',overrides:{body:'{"origin":"{{input.origin}}","pax":"{{input.pax}}"}',auth:{type:'bearer',token:'{{flow.token}}'}}},'avail'],
 ['check','condition',{expression:'{"left":"{{blocks.avail.status}}","op":"eq","right":200}'},'check'],
 ['loop','foreach',{items:'"{{blocks.avail.body.segments}}"',maxItems:30},'loop'],
 ['segment','request',{requestId:'segment',overrides:{url:'{{env.baseUrl}}/segments/{{iteration.item}}',auth:{type:'bearer',token:'{{flow.token}}'}}},'segment'],
 ['append','variables',{operation:'append',expression:'{"parts":"{{blocks.segment.body}}"}'},'append'],
 ['count','variables',{operation:'increment',expression:'{"sum":"{{blocks.segment.body.price}}"}'},'count'],
 ['result','merge',{expression:'{"segments":"{{flow.parts}}","total":"{{flow.sum}}"}'},'result'],
 ['out','output',{expression:'"{{blocks.result}}"'},'out'],
 ['error','output',{expression:'{"error":"{{blocks.avail.status}}"}'},'error'],['end','done',{},'done']
 ].map(([id,type,properties,name])=>({id,type,properties,name}));
 const edges=[['s','done','auth'],['auth','done','extract'],['extract','done','save'],['save','done','avail'],['avail','done','check'],['check','true','loop'],['check','false','error'],['loop','each','segment'],['loop','done','result'],['segment','done','append'],['append','done','count'],['result','done','out'],['out','done','end'],['error','done','end']].map(([from,port,to],i)=>({id:'edge'+i,kind:'execution',from,port:from==='s'?'start':port==='next'?'done':port==='body'?'each':port,to,toPort:['auth','avail','segment'].includes(to)?'send':'start'}));
 return {id:'booking',name:'Booking',start:'s',schemaVersion:3,nodes,edges,layout:{}};
}
async function fixture(t,{status=200,segments=['A','B']}={}){
 const requests=[];
 const server=http.createServer(async(req,res)=>{
  let data='';for await(const c of req)data+=c;let body;try{body=JSON.parse(data);}catch{}
  requests.push({url:req.url,auth:req.headers.authorization,body});
  let out,code=200;
  if(req.url==='/auth')out={accessToken:'test-token'};
  else if(req.headers.authorization!=='Bearer test-token'){code=401;out={error:'auth'};}
  else if(req.url==='/availability'){code=status;out={segments};}
  else if(req.url.startsWith('/segments/'))out={segment:req.url.split('/').at(-1),price:req.url.endsWith('A')?100:250};
  else{code=404;out={error:'unknown'};}
  res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(out));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const environment={id:'qa',name:'QA',variables:[{key:'baseUrl',value:'http://127.0.0.1:'+server.address().port}]};
 const collections=[{id:'api',name:'API',variables:[],items:[{id:'auth',name:'Auth',method:'POST',url:'{{baseUrl}}/auth',bodyType:'none'},{id:'avail',name:'Availability',method:'POST',url:'{{baseUrl}}/availability',bodyType:'json'},{id:'segment',name:'Segment',method:'GET',url:'{{baseUrl}}/segments'}]}];
 return {collections,environment,requests};
}
const input={origin:'BOG',pax:2};
test('real HTTP flow: authentication -> JS -> variable -> request override -> condition -> foreach -> aggregation',async t=>{
 const f=await fixture(t);const result=await runFlow(flowFixture(),{...f,input,execute:sendRequest,evaluateScript});
 assert.deepEqual(result.at(-1).result,{segments:[{segment:'A',price:100},{segment:'B',price:250}],total:350});
 assert.deepEqual(f.requests.map(r=>r.url),['/auth','/availability','/segments/A','/segments/B']);assert.deepEqual(f.requests[1].body,input);assert.equal(f.requests[3].auth,'Bearer test-token');assert.equal(result.filter(x=>x.id==='segment').length,2);
});
test('false condition avoids all loop requests on 400, 401 and 500',async t=>{
 for(const status of [400,401,500]){const f=await fixture(t,{status});const result=await runFlow(flowFixture(),{...f,input,execute:sendRequest,evaluateScript});assert.deepEqual(result.at(-1).result,{error:status});assert.equal(f.requests.length,2);}
});
test('empty list produces no requests or stale output',async t=>{
 const f=await fixture(t,{segments:[]});const result=await runFlow(flowFixture(),{...f,input,execute:sendRequest,evaluateScript});assert.deepEqual(result.at(-1).result,{segments:[],total:0});assert.equal(f.requests.length,2);
});
test('script errors and runaway execution stop flow; host APIs unavailable',async()=>{
 assert.deepEqual(await evaluateScript('return [typeof process,typeof require,typeof fetch,typeof window];',{}),['undefined','undefined','undefined','undefined']);
 await assert.rejects(evaluateScript('while(true){}',{}),/interrupt/i);
 await assert.rejects(evaluateScript('throw new Error("intentional")',{}),/intentional/);
});
test('cancellation and HTTP timeout',async t=>{
 const server=http.createServer((q,r)=>setTimeout(()=>r.end('late'),250));await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const url='http://127.0.0.1:'+server.address().port;
 await assert.rejects(sendRequest({method:'GET',url,timeout:20}),/timeout|abort/i);
 const controller=new AbortController();controller.abort();await assert.rejects(runFlow(flowFixture(),{collections:[{items:['auth','avail','segment'].map(id=>({id}))}],execute:sendRequest,evaluateScript,signal:controller.signal}),/cancelada/);
});
test('variables delete, missing variables, limit and nested foreach',async()=>{
 const f=newFlow('nested');const add=(type,name,props)=>{const n=addBlock(f,type,name);Object.assign(n.properties,props);return n;};
 const init=add('variables','init',{expression:'{"obsolete":true,"count":0}'}),del=add('variables','delete',{operation:'delete',expression:'["obsolete"]'}),outer=add('foreach','outer',{items:'[1,2]'}),inner=add('foreach','inner',{items:'[3,4]'}),inc=add('variables','inc',{operation:'increment',expression:'{"count":1}'}),out=add('output','out',{expression:'"{{flow.count}}"'});
 connect(f,f.start,'start',init.id);connect(f,init.id,'done',del.id);connect(f,del.id,'done',outer.id);connect(f,outer.id,'each',inner.id);connect(f,inner.id,'each',inc.id);connect(f,outer.id,'done',out.id);connect(f,out.id,'done',f.nodes.find(n=>n.type==='done').id);
 const result=await runFlow(f,{execute:sendRequest});assert.equal(result.at(-1).result,4);
 outer.properties.maxItems=1;await assert.rejects(runFlow(f,{execute:sendRequest}),/item limit/);outer.properties.maxItems=1000;
 out.properties.expression='"{{flow.obsolete}}"';await assert.rejects(runFlow(f,{execute:sendRequest}),/Variable no definida/);
});
test('schema v3, ID-based reference, branch list and CLI shares same saved flow',async t=>{
 const f=await fixture(t),dir=fs.mkdtempSync(path.join(os.tmpdir(),'nxflow-v3-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const ws=createWorkspace(dir,'Integration',{activate:false});ws.model.collections=f.collections;ws.model.environments=[f.environment];ws.model.activeEnv='qa';ws.model.flows=[flowFixture()];saveWorkspace(dir,ws.revision,ws.model);
 const cli=async(...args)=>JSON.parse((await exec(process.execPath,['apps/cli/index.js',...args,'--workspace',dir])).stdout);
 assert.equal((await cli('flow','block','list','Booking')).length,14);
 await cli('flow','block','update','Booking','segment','--property','timeout','--value','5000');
 assert.equal(loadWorkspace(dir).model.flows[0].nodes.find(n=>n.id==='segment').properties.timeout,5000);
 const inputFile=path.join(dir,'input.json');fs.writeFileSync(inputFile,JSON.stringify(input));const output=await cli('flow','run','Booking','--input',inputFile);assert.equal(output.at(-1).result.total,350);
 assert.throws(()=>normalizeFlow({schemaVersion:2,nodes:[]}),/schema v3/);
 assert.ok(listRows(flowFixture()).some(r=>r.branch==='False'));assert.ok(listRows(flowFixture()).some(r=>r.branch==='Body'));assert.equal(validateFlow(flowFixture()).valid,true);
});

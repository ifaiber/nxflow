import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createServer} from '../src/server.js';
const listen=async(server)=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));return 'http://127.0.0.1:'+server.address().port;};
test('local runner sends real request, reports status, body and rejects external origins',async t=>{
 const remote=http.createServer(async(req,res)=>{let body='';for await(const c of req)body+=c;res.writeHead(201,{'Content-Type':'application/json'});res.end(JSON.stringify({method:req.method,body,auth:req.headers.authorization}));});
 const runner=createServer();const base=await listen(runner),target=await listen(remote);t.after(()=>{remote.close();runner.close();});
 assert.equal((await fetch(base)).status,200);
 const payload={url:target,method:'POST',headers:[['Authorization','Bearer example']],body:'sample'};
 const opts={method:'POST',headers:{'Content-Type':'application/json','X-NXFlow':'local'},body:JSON.stringify(payload)};
 const result=await (await fetch(base+'/api/request',opts)).json();
 assert.equal(result.status,201);assert.deepEqual(result.body,{method:'POST',body:'sample',auth:'Bearer example'});
 assert.equal((await fetch(base+'/api/request',{...opts,headers:{...opts.headers,Origin:'https://evil.example'}})).status,403);
 assert.equal((await fetch(base+'/api/request',{...opts,headers:{'Content-Type':'application/json'}})).status,403);
});

test('desktop server serves every transitive JS module and blocks execution endpoints',async t=>{
 const runner=createServer({allowRequests:false}),base=await listen(runner);t.after(()=>runner.close());
 const pending=['/app.js'],seen=new Set();
 while(pending.length){const url=pending.pop();if(seen.has(url))continue;seen.add(url);const res=await fetch(base+url);assert.equal(res.status,200,url);assert.match(res.headers.get('content-type'),/javascript/);const js=await res.text();for(const m of js.matchAll(/(?:from\s*|import\s*\()(['"])(\.\/[^'"]+\.js)\1/g))pending.push(new URL(m[2],base+url).pathname);}
 for(const name of ['data-sources','flow-package','flow-versions'])assert(seen.has('/'+name+'.js'),name);
 assert.equal((await fetch(base+'/api/request',{method:'POST'})).status,404);
});

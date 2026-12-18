#!/usr/bin/env node
import {createFlowSnapshot,restoreFlowSnapshot} from '../../public/flow-versions.js';
import {exportFlowPackage,importFlowPackage,encryptFlowPackage,decryptFlowPackage,flowDependencies} from '../../public/flow-package.js';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {getSettings,setSettings,createWorkspace,openWorkspace,loadWorkspace,saveWorkspace,closeWorkspace,scrub,withRuntimeSecrets} from '../../packages/workspace/index.js';
import {request,importPostman,findRequest,contextFor,prepare,runFlow} from '../../public/core.js';
import {registry,normalizeFlow,newFlow,addBlock,removeBlock,updateBlock,connect,connectPorts,disconnect,blockPorts,validateFlow as validateGraph} from '../../public/flow-model.js';
import {evaluateScript} from '../../src/evaluate.js';
import {sendRequest} from '../../src/server.js';
const args=process.argv.slice(2),flags={},pos=[];
for(let i=0;i<args.length;i++){const a=args[i];if(a.startsWith('--')){const k=a.slice(2);if(['json','dry-run','secret','help','full-collections','no-environments','no-scenarios','encrypted','history'].includes(k))flags[k]=true;else{if(!['workspace','file','input','env','scenario','type','name','property','value','port','to','after','kind','to-port','path','edge'].includes(k)||!args[i+1]||args[i+1].startsWith('--'))throw Error('Invalid option: '+a);flags[k]=args[++i];}}else pos.push(a);}
const [group,verb,...rest]=pos;
const usage=`NXFlow CLI v0.6.0
nxflow workspace create <directory> <name>
nxflow workspace open <directory> | list | current | close
nxflow config get | set <language|theme> <value>
nxflow collection list | create <name> | import <postman.json> | export <id>
nxflow request list | create <collection> --file <request.json>
nxflow request update <id> --file <request.json> | delete <id>
nxflow request run <id> [--env QA] [--dry-run]
nxflow env list | create <name> | import <postman.json> | use <id>
nxflow env set <id> <key> <value> [--secret]
nxflow flow list | create <name> | import <flow.json> | update <id> --file <flow.json>
nxflow flow validate <id> | run <id> [--env QA] [--scenario QA] [--input input.json] [--dry-run]
nxflow flow export <id> [--file package.nxflow] [--full-collections] [--encrypted]
nxflow flow import <package.nxflow> | import <flow.json>
Encrypted packages use NXFLOW_PACKAGE_PASSWORD; CLI secrets come from NXFLOW_SECRET_<KEY>.
nxflow flow block list <flow> | get <flow> <block>
nxflow flow block add <flow> --type <type> --name <name> [--after <block>]
nxflow flow block update <flow> <block> --property <key> --value <JSON>
nxflow flow block ports <flow> <block>
nxflow flow block connect <flow> <block> --port <port> --to <block> [--kind execution|data] [--to-port <port>] [--path <field.path>]
nxflow flow connection list <flow> | delete <flow> <edge-id>
nxflow flow snapshot list <flow> | create <flow> <name> | restore <flow> <snapshot-id>
All resource commands accept --workspace <directory>. Outputs are always JSON.`;
const read=p=>{if(!p)throw Error('JSON file required');return JSON.parse(fs.readFileSync(p,'utf8'));};
const required=(v,label)=>{if(!v)throw Error(label+' required');return v;};
function item(list,key,label){required(key,label);const matches=list.filter(x=>x.id===key||x.name===key);if(matches.length!==1)throw Error((matches.length?'Ambiguous ':'Unknown ')+label+': '+key);return matches[0];}
function allRequests(m){const rows=[];const walk=(items,c)=>items.forEach(x=>x.items?walk(x.items,c):rows.push({id:x.id,name:x.name,method:x.method,collection:c.name,request:x,owner:items,collectionObject:c}));m.collections.forEach(c=>walk(c.items,c));return rows;}
function validateFlow(flow,m){const valid=validateGraph(flow,id=>!!findRequest(m.collections,id),id=>findRequest(m.collections,id)?.request);if(!valid.valid)return valid;try{flowDependencies(m,flow.id);return valid;}catch(e){return {valid:false,errors:[e.message]};}}
async function main(){
 if(!group||flags.help||group==='help'){console.log(usage);return;}
 if(group==='workspace'){switch(verb){case 'create':{const r=createWorkspace(required(rest[0],'directory'),required(rest[1],'name'));return {path:r.path,name:r.name};}case 'open':{const r=openWorkspace(required(rest[0],'directory'));return {path:r.path,name:r.name};}case 'list':return getSettings().recentWorkspaces;case 'current':return {path:getSettings().activeWorkspace};case 'close':return closeWorkspace();default:throw Error('Unknown workspace command');}}
 if(group==='config'){if(verb==='get')return getSettings();if(verb==='set'){if(!['language','theme'].includes(rest[0]))throw Error('Unknown configuration key');return setSettings({[rest[0]]:required(rest[1],'value')});}throw Error('Unknown config command');}
 const dir=flags.workspace||getSettings().activeWorkspace;if(!dir)throw Error('Select a workspace first');
 const w=loadWorkspace(dir),m=w.model,save=result=>{saveWorkspace(w.path,w.revision,m);return result;};
 if(group==='collection'){switch(verb){case 'list':return m.collections.map(({id,name})=>({id,name}));case 'create':{const c={id:randomUUID(),name:required(rest[0],'name'),variables:[],items:[]};m.collections.push(c);return save(c);}case 'import':{const v=importPostman(read(rest[0]||flags.file));if(v.kind!=='collection')throw Error('Not a collection');m.collections.push(v.value);return save({id:v.value.id,name:v.value.name,warnings:v.warnings});}case 'export':return item(scrub(m).collections,rest[0],'collection');default:throw Error('Unknown collection command');}}
 if(group==='env'){switch(verb){case 'list':return m.environments.map(({id,name,variables})=>({id,name,variables:variables.map(v=>({key:v.key,secret:!!v.secret,enabled:v.enabled!==false})),active:m.activeEnv===id}));case 'create':{const e={id:randomUUID(),name:required(rest[0],'name'),variables:[]};m.environments.push(e);return save(e);}case 'import':{const v=importPostman(read(rest[0]||flags.file));if(v.kind==='globals'){m.globals.push(...v.value.variables);return save({globals:true});}if(v.kind!=='environment')throw Error('Not an environment');m.environments.push(v.value);return save({id:v.value.id,name:v.value.name});}case 'use':{m.activeEnv=item(m.environments,rest[0],'environment').id;return save({activeEnv:m.activeEnv});}case 'set':{const e=item(m.environments,rest[0],'environment'),key=required(rest[1],'key');if(flags.secret&&rest[2]!==undefined)throw Error('Do not supply secret values on command line; use NXFLOW_SECRET_<KEY> at runtime');if(!flags.secret&&rest[2]===undefined)throw Error('Value required');const v={key,value:flags.secret?'':rest[2],enabled:true,secret:!!flags.secret};const i=e.variables.findIndex(x=>x.key===key);if(i<0)e.variables.push(v);else e.variables[i]=v;return save({environment:e.id,key,secret:v.secret});}default:throw Error('Unknown environment command');}}
 if(group==='request'){const rows=allRequests(m);switch(verb){case 'list':return rows.map(({id,name,method,collection})=>({id,name,method,collection}));case 'create':{const c=item(m.collections,rest[0],'collection'),r={...request(),...read(flags.file),id:randomUUID()};c.items.push(r);return save({id:r.id,name:r.name});}case 'update':{const r=item(rows,rest[0],'request'),patch=read(flags.file);Object.assign(r.request,patch,{id:r.id});return save({id:r.id,name:r.request.name});}case 'delete':{const r=item(rows,rest[0],'request');if(m.flows.some(f=>[f.nodes,...(f.snapshots||[]).map(s=>s.graph.nodes)].some(nodes=>nodes.some(n=>n.properties?.requestId===r.id))))throw Error('Request is referenced by a flow');r.owner.splice(r.owner.indexOf(r.request),1);return save({deleted:r.id});}case 'run':{const safe=withRuntimeSecrets(m),r=item(allRequests(safe),rest[0],'request'),env=flags.env?item(safe.environments,flags.env,'environment'):safe.environments.find(x=>x.id===safe.activeEnv);const p=prepare(r.request,contextFor({globals:safe.globals,environment:env,collection:r.collectionObject}));if(flags['dry-run'])return {valid:true,requestId:r.id,method:p.method,environment:env?.name};return sendRequest(p);}default:throw Error('Unknown request command');}}
 if(group==='flow'&&verb==='snapshot'){const [action,flowKey,value]=rest,f=item(m.flows,flowKey,'flow');if(action==='list')return (f.snapshots||[]).map(({id,name,at})=>({id,name,at}));if(action==='create'){const snap=createFlowSnapshot(f,required(value,'snapshot name'));return save({id:snap.id,name:snap.name});}if(action==='restore'){restoreFlowSnapshot(f,value);const valid=validateFlow(f,m);if(!valid.valid)throw Error(valid.errors.join('; '));return save({id:f.id,restored:value});}throw Error('Unknown snapshot command');}
 if(group==='flow'&&verb==='connection'){const [action,flowKey,edgeId]=rest,f=item(m.flows,flowKey,'flow');if(action==='list')return f.edges;if(action==='delete'){disconnect(f,required(edgeId,'edge ID'));return save({deleted:edgeId});}throw Error('Unknown connection command');}
 if(group==='flow'&&verb==='block'){
  const [action,flowKey,nodeKey]=rest,f=item(m.flows,flowKey,'flow');
  if(action==='list')return f.nodes.map(n=>({id:n.id,name:n.name,type:n.type}));
  if(action==='add'){const after=flags.after?item(f.nodes,flags.after,'block').id:undefined;return save(addBlock(f,required(flags.type,'type'),flags.name,after));}
  const n=item(f.nodes,nodeKey,'block');
  if(action==='get')return n;
  if(action==='ports')return blockPorts(n,findRequest(m.collections,n.properties.requestId)?.request);
  if(action==='update'){const key=required(flags.property,'property');let value=required(flags.value,'value');const prop=registry[n.type].properties.find(p=>p.key===key);if(['object','array','number','bindings','source','sources'].includes(prop?.kind))value=JSON.parse(value);updateBlock(f,n.id,key,value);return save(n);}
  if(action==='connect'){const to=item(f.nodes,flags.to,'destination block'),edge=connectPorts(f,{from:n.id,port:required(flags.port,'output port'),to:to.id,toPort:flags['to-port'],kind:flags.kind||'execution',path:flags.path},id=>findRequest(m.collections,id)?.request);return save(edge);}
  if(action==='delete'){removeBlock(f,n.id);return save({deleted:n.id});}
  throw Error('Unknown block command');
 }
 if(group==='flow'){switch(verb){case 'list':return m.flows.map(({id,name})=>({id,name}));case 'create':{const f=newFlow(required(rest[0],'name'));m.flows.push(f);return save(f);}case 'import':{let raw=read(rest[0]||flags.file);if(raw.format==='nxflow-encrypted-package')raw=await decryptFlowPackage(raw,process.env.NXFLOW_PACKAGE_PASSWORD);if(raw.format==='nxflow-package'){const imported=importFlowPackage(m,raw);Object.assign(m,imported.model);return save({id:imported.rootFlowId,warning:'Secret values are not persisted by CLI; set runtime variables or import in desktop to store secrets.'});}raw.id=raw.id||randomUUID();const f=normalizeFlow(raw);m.flows.push(f);return save({id:f.id,name:f.name});}case 'update':{const f=item(m.flows,rest[0],'flow');const replacement=normalizeFlow({...read(flags.file),id:f.id});m.flows[m.flows.indexOf(f)]=replacement;return save({id:f.id,name:f.name});}case 'validate':case 'run':{const f=item(m.flows,rest[0],'flow'),valid=validateFlow(f,m);if(!valid.valid){process.exitCode=2;return valid;}if(verb==='validate'||flags['dry-run'])return valid;const safe=withRuntimeSecrets(m),env=flags.env?item(safe.environments,flags.env,'environment'):safe.environments.find(x=>x.id===safe.activeEnv);return runFlow(safe.flows.find(x=>x.id===f.id),{flows:safe.flows,scenarioId:flags.scenario,collections:safe.collections,globals:safe.globals,environment:env,input:flags.input?read(flags.input):{},execute:sendRequest,evaluateScript});}case 'export':{const f=item(m.flows,rest[0],'flow'),model=flags.encrypted?withRuntimeSecrets(m):m;let out=exportFlowPackage(model,f.id,{completeCollections:!!flags['full-collections'],environments:!flags['no-environments'],scenarios:!flags['no-scenarios'],history:!!flags.history,includeSecrets:!!flags.encrypted});if(flags.encrypted)out=await encryptFlowPackage(out,process.env.NXFLOW_PACKAGE_PASSWORD);if(flags.file){fs.writeFileSync(flags.file,JSON.stringify(out,null,2)+'\n',{flag:'wx',mode:0o600});return {file:flags.file,rootFlowId:f.id};}return out;}default:throw Error('Unknown flow command');}}
 throw Error('Unknown command: '+group);
}
try{const result=await main();if(result!==undefined)console.log(JSON.stringify(result,null,2));}catch(e){console.error(JSON.stringify({error:e.message}));process.exitCode=1;}


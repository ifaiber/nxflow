import {resolveFlowVersion,checkCall} from './flow-versions.js';
// A portable single-file JSON package. Includes the complete dependency closure.
import {findRequest} from './core.js';
import {validateFlow,normalizeFlow} from './flow-model.js';
import {redactMarked} from './data-sources.js';
const kind='nxflow-package',version=1;
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const copy=structuredClone;
const safeId=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
function verifyModel(m){
 if(!m||!['collections','environments','flows','globals'].every(k=>Array.isArray(m[k])))throw Error('Invalid package model');
 const ids=new Set();
 const check=(x,set)=>{if(!x||typeof x.id!=='string'||!safeId.test(x.id)||typeof x.name!=='string'||set.has(x.id))throw Error('Invalid or duplicate package ID');set.add(x.id);};
 const pairs=x=>{if(!Array.isArray(x)||x.some(v=>!v||typeof v.key!=='string'||!Object.hasOwn(v,'value')))throw Error('Invalid variables');};
 pairs(m.globals);
 for(const group of ['collections','environments','flows']){
  const seen=new Set();
  for(const x of m[group]){check(x,seen);if(group!=='flows')pairs(x.variables);
   if(group==='collections'){const walk=items=>{if(!Array.isArray(items))throw Error('Invalid collection');for(const r of items){check(r,ids);if(r.items)walk(r.items);else if(typeof r.method!=='string'||typeof r.url!=='string')throw Error('Invalid request');}};walk(x.items);}
  }
 }
 if(m.activeEnv!=null&&!m.environments.some(e=>e.id===m.activeEnv))throw Error('Unknown environment');
}
export function flowDependencies(m,root){
 const seen=new Set(),visiting=new Set(),requests=new Set(),versions=new Map(),checked=new Set();
 function visit(id,versionId=''){
  if(visiting.has(id))throw Error('Circular subflow: '+id);const identity=JSON.stringify([id,versionId]);if(checked.has(identity))return;
  const current=m.flows.find(x=>x.id===id);if(!current)throw Error('Missing flow: '+id);
  const f=resolveFlowVersion(current,versionId);visiting.add(id);
  if(versionId){if(!versions.has(id))versions.set(id,new Set());versions.get(id).add(versionId);}
  const v=validateFlow(f,id=>!!findRequest(m.collections,id),id=>findRequest(m.collections,id)?.request);if(!v.valid)throw Error(f.name+': '+v.errors.join('; '));
  for(const n of f.nodes){if(n.type==='request')requests.add(n.properties.requestId);if(n.type==='flow'){const child=m.flows.find(x=>x.id===n.properties.flowId);if(!child)throw Error('Missing flow: '+n.properties.flowId);checkCall(n,resolveFlowVersion(child,n.properties.snapshotId));visit(child.id,n.properties.snapshotId);if(n.properties.snapshotId)visit(child.id);}}
  visiting.delete(id);seen.add(id);checked.add(identity);
 }
 visit(root);return {seen,requests,versions};
}
function prune(items,requests){return items.flatMap(x=>x.items?(()=>{const children=prune(x.items,requests);return children.length?[{...x,items:children}]:[];})():requests.has(x.id)?[x]:[]);}
export function exportFlowPackage(model,root,{completeCollections=false,environments=true,scenarios=true,history=false,includeSecrets=false}={}){
 verifyModel(model);const {seen,requests,versions}=flowDependencies(model,root);
 const selected={flows:model.flows.filter(f=>seen.has(f.id)).map(f=>{const x={...f};if(!scenarios)x.scenarios=[];if(!history)delete x.runHistory;const used=versions.get(f.id);if(used)x.snapshots=(f.snapshots||[]).filter(s=>used.has(s.id));else delete x.snapshots;return x;}),collections:model.collections.flatMap(c=>{const used=prune(c.items,requests);return used.length?[completeCollections?c:{...c,items:used}]:[];}),environments:environments?model.environments:[],globals:model.globals,activeEnv:environments?model.activeEnv??null:null};
 // Environments are included conservatively: scripts/templated names may use dynamic references.
 return {format:kind,version,rootFlowId:root,workspace:includeSecrets?copy(selected):redactMarked(selected)};
}
export function importFlowPackage(model,pkg){
 if(pkg?.format!==kind||pkg.version!==version)throw Error('Unsupported NXFlow package');
 verifyModel(model);verifyModel(pkg.workspace);const closure=flowDependencies(pkg.workspace,pkg.rootFlowId);if(closure.seen.size!==pkg.workspace.flows.length)throw Error('Package contains unrelated flows');
 const candidate=copy(model),incoming=copy(pkg.workspace);
 // All conflicts are rejected before changing the target. Identical resources can be reused.
 const safeExisting=redactMarked(candidate),safeIncoming=redactMarked(incoming);
 const fill=(target=[],source=[])=>{for(const v of source)if(v.secret&&v.value!==''&&v.value!=null){const old=target.find(x=>x.key===v.key&&x.secret);if(old&&(old.value===''||old.value==null))old.value=v.value;}};
 const fillResource=(prior,x,group)=>{if(group==='flows'){fill(prior.configurations,x.configurations);for(const s of x.scenarios||[]){const old=prior.scenarios?.find(y=>y.id===s.id);if(old)fill(old.variables,s.variables);}}else fill(prior.variables,x.variables);};
 for(const group of ['collections','environments','flows']){
  for(const x of incoming[group]){
   const prior=candidate[group].find(y=>y.id===x.id);
   if(!prior){candidate[group].push(x);continue;}
   const a=safeExisting[group].find(y=>y.id===x.id),b=safeIncoming[group].find(y=>y.id===x.id);
   if(group==='flows'&&eq({...a,runHistory:undefined,snapshots:undefined},{...b,runHistory:undefined,snapshots:undefined})){for(const snap of x.snapshots||[]){const old=(prior.snapshots||[]).find(s=>s.id===snap.id);if(old&&!eq(old,snap))throw Error('Snapshot conflict: '+snap.id);if(!old)(prior.snapshots??=[]).push(snap);}fillResource(prior,x,group);continue;}
   if(eq(a,b)){fillResource(prior,x,group);continue;}
   if(group==='collections'){
    // Merge partial dependency collections, preserving unrelated requests and folder hierarchies.
    if(!eq({...a,items:[]},{...b,items:[]}))throw Error('Collection conflict: '+x.name);
    const merge=(target,source)=>{for(const item of source){const old=target.find(y=>y.id===item.id);if(!old)target.push(item);else if(old.items&&item.items&&eq({...old,items:[]},{...item,items:[]}))merge(old.items,item.items);else if(!eq(old,item))throw Error('Request conflict: '+item.name);}};
    merge(prior.items,x.items);fillResource(prior,x,group);continue;
   }
   throw Error('Resource conflict: '+x.name);
  }
 }
 for(const v of incoming.globals){const prior=candidate.globals.find(x=>x.key===v.key);if(!prior)candidate.globals.push(v);else if(!eq({...prior,value:prior.secret?'':prior.value},{...v,value:v.secret?'':v.value}))throw Error('Global conflict: '+v.key);else fill([prior],[v]);}
 if(candidate.activeEnv==null)candidate.activeEnv=incoming.activeEnv;
 verifyModel(candidate);flowDependencies(candidate,pkg.rootFlowId);
 return {model:candidate,rootFlowId:pkg.rootFlowId};
}
const encode=bytes=>btoa(Array.from(bytes,b=>String.fromCharCode(b)).join(''));
const decode=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const utf8=new TextEncoder();
async function keyFor(password,salt){if(typeof password!=='string'||password.length<12)throw Error('Use a password of at least 12 characters');const material=await crypto.subtle.importKey('raw',utf8.encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
export async function encryptFlowPackage(pkg,password){
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),key=await keyFor(password,salt);
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,utf8.encode(JSON.stringify(pkg)));
 return {format:'nxflow-encrypted-package',version:1,salt:encode(salt),iv:encode(iv),ciphertext:encode(new Uint8Array(ciphertext))};
}
export async function decryptFlowPackage(pkg,password){
 if(pkg?.format!=='nxflow-encrypted-package'||pkg.version!==1)throw Error('Unsupported encrypted package');
 try{const salt=decode(pkg.salt),iv=decode(pkg.iv);if(salt.length!==16||iv.length!==12)throw Error('Invalid encryption metadata');const key=await keyFor(password,salt),data=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,decode(pkg.ciphertext));return JSON.parse(new TextDecoder().decode(data));}catch{throw Error('Invalid password or corrupted package');}
}

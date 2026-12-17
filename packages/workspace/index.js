import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash,randomUUID} from 'node:crypto';
const groups=['collections','environments','flows'];
const safeId=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
const own=(x,k)=>Object.hasOwn(x,k);
export const emptyModel=()=>({collections:[],environments:[],flows:[],globals:[],activeEnv:null});
export const configDir=()=>process.env.NXFLOW_CONFIG_DIR|| (process.platform==='win32'?path.join(process.env.APPDATA||os.homedir(),'NXFlow'):process.platform==='darwin'?path.join(os.homedir(),'Library','Application Support','NXFlow'):path.join(process.env.XDG_CONFIG_HOME||path.join(os.homedir(),'.config'),'nxflow'));
const configFile=()=>path.join(configDir(),'settings.json');
const defaultSettings=()=>({schemaVersion:1,language:'es',theme:'dark',recentWorkspaces:[],activeWorkspace:null});
const parse=p=>JSON.parse(fs.readFileSync(p,'utf8'));
function plainFile(p){const stat=fs.lstatSync(p);if(!stat.isFile()||stat.isSymbolicLink())throw Error('Not a regular file: '+p);}
function plainDir(p){const stat=fs.lstatSync(p);if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Not a regular directory: '+p);}
function atomic(p,data){
 const tmp=p+'.'+randomUUID()+'.tmp';
 try{fs.writeFileSync(tmp,JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600});fs.renameSync(tmp,p);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
}
function writeIfChanged(p,data){if(fs.existsSync(p)){plainFile(p);if(JSON.stringify(parse(p))===JSON.stringify(data))return;}atomic(p,data);}
function lock(dir,fn){
 const p=path.join(dir,'.nxflow.lock');
 let fd;try{fd=fs.openSync(p,'wx',0o600);}catch(e){if(e.code==='EEXIST')throw Error('Workspace/config busy (.nxflow.lock). Retry; remove a stale lock only after confirming no writer is running.');throw e;}
 try{fs.writeFileSync(fd,String(process.pid));return fn();}finally{fs.closeSync(fd);fs.unlinkSync(p);}
}
function pairs(list){if(!Array.isArray(list)||list.some(v=>!v||typeof v.key!=='string'||!own(v,'value')))throw Error('Invalid variables or parameter list');}
function requestTree(items,ids){
 if(!Array.isArray(items))throw Error('Invalid collection items');
 for(const r of items){if(!r||typeof r.id!=='string'||!safeId.test(r.id)||typeof r.name!=='string'||ids.has(r.id))throw Error('Invalid or duplicate item ID');ids.add(r.id);if(r.items)requestTree(r.items,ids);else if(typeof r.method!=='string'||typeof r.url!=='string')throw Error('Invalid request');}
}
export function validateModel(m){
 if(!m||typeof m!=='object')throw Error('Invalid workspace');
 pairs(m.globals);for(const group of groups){if(!Array.isArray(m[group]))throw Error('Missing '+group);const ids=new Set();for(const item of m[group]){
  if(!item||typeof item.id!=='string'||!safeId.test(item.id)||typeof item.name!=='string'||ids.has(item.id))throw Error('Invalid or duplicate '+group+' ID');ids.add(item.id);
  if(group==='collections'){pairs(item.variables);requestTree(item.items,new Set());}
  if(group==='environments')pairs(item.variables);
  if(group==='flows'){if(!Array.isArray(item.nodes)||!item.nodes.some(n=>n.id===item.start&&n.type==='start'))throw Error('Invalid flow start');const keys=new Set();for(const n of item.nodes){if(!n||typeof n.id!=='string'||!safeId.test(n.id)||typeof n.name!=='string'||keys.has(n.id)||!['start','request','condition','evaluate','variables','output'].includes(n.type))throw Error('Invalid flow node');keys.add(n.id);}for(const n of item.nodes)for(const to of [n.next,n.otherwise])if(to&&!keys.has(to))throw Error('Invalid flow connection');}
 }}
 const itemIds=new Set();for(const c of m.collections)requestTree(c.items,itemIds);
 if(m.activeEnv!=null&&!m.environments.some(v=>v.id===m.activeEnv))throw Error('Unknown active environment');return m;
}
export function scrub(model){const m=structuredClone(model);for(const list of [m.globals,...m.environments.map(x=>x.variables),...m.collections.map(x=>x.variables)])for(const v of list)if(v.secret)v.value='';return m;}
export function getSettings(){
 const p=configFile();if(!fs.existsSync(p))return defaultSettings();plainFile(p);const s={...defaultSettings(),...parse(p)};if(!['es','en'].includes(s.language)||!['dark','light','system'].includes(s.theme)||!Array.isArray(s.recentWorkspaces))throw Error('Invalid settings.json');return s;
}
function changeSettings(change){const dir=configDir();fs.mkdirSync(dir,{recursive:true,mode:0o700});return lock(dir,()=>{const s=change(getSettings());atomic(configFile(),s);return s;});}
export function setSettings(patch){
 if(own(patch,'language')&&!['es','en'].includes(patch.language))throw Error('Use es or en');if(own(patch,'theme')&&!['dark','light','system'].includes(patch.theme))throw Error('Use dark, light or system');
 return changeSettings(s=>({...s,...(own(patch,'language')?{language:patch.language}:{}),...(own(patch,'theme')?{theme:patch.theme}:{})}));
}
export function rememberWorkspace(dir,name){
 return changeSettings(s=>({...s,activeWorkspace:dir,recentWorkspaces:[{path:dir,name},...s.recentWorkspaces.filter(r=>r.path!==dir)].slice(0,20)}));
}
export function closeWorkspace(){return changeSettings(s=>({...s,activeWorkspace:null}));}
function canonical(dir){if(typeof dir!=='string'||!dir.trim())throw Error('Workspace path required');return fs.realpathSync(path.resolve(dir));}
function readUnlocked(dir){
 const manifest=path.join(dir,'workspace.json');plainFile(manifest);const meta=parse(manifest);
 if(meta.schemaVersion!==1||typeof meta.name!=='string')throw Error('Not an NXFlow workspace');
 const m={globals:meta.globals||[],activeEnv:meta.activeEnv??null};
 for(const group of groups){const folder=path.join(dir,group);plainDir(folder);m[group]=fs.readdirSync(folder).filter(n=>n.endsWith('.json')).sort().map(n=>{const f=path.join(folder,n);plainFile(f);const v=parse(f);if(n!==v.id+'.json')throw Error('Filename must match ID: '+n);return v;});}
 validateModel(m);
 const revision=createHash('sha256').update(JSON.stringify({name:meta.name,model:m})).digest('hex');
 return {path:dir,name:meta.name,model:m,revision};
}
export function createWorkspace(dir,name,{activate=true}={}){
 if(typeof name!=='string'||!name.trim())throw Error('Workspace name required');
 fs.mkdirSync(path.resolve(dir),{recursive:true});dir=canonical(dir);
 lock(dir,()=>{for(const key of ['workspace.json',...groups,'.nxflow'])if(fs.existsSync(path.join(dir,key)))throw Error('Folder already has workspace files: '+key);
 for(const key of [...groups,'.nxflow'])fs.mkdirSync(path.join(dir,key),{mode:0o700});
 atomic(path.join(dir,'workspace.json'),{schemaVersion:1,name:name.trim(),globals:[],activeEnv:null});
 });
 const result=loadWorkspace(dir);if(activate)rememberWorkspace(dir,result.name);return result;
}
export function loadWorkspace(dir){dir=canonical(dir);return lock(dir,()=>readUnlocked(dir));}
export function openWorkspace(dir){const r=loadWorkspace(dir);rememberWorkspace(r.path,r.name);return r;}
export function saveWorkspace(dir,expected,model){
 dir=canonical(dir);model=scrub(validateModel(model));
 return lock(dir,()=>{
 const current=readUnlocked(dir);if(current.revision!==expected){const error=Error('Workspace changed on disk. Reload before saving; changes were not overwritten.');error.code='REVISION_CONFLICT';throw error;}
 for(const group of groups){const folder=path.join(dir,group),desired=new Set(model[group].map(x=>x.id+'.json'));for(const item of model[group])writeIfChanged(path.join(folder,item.id+'.json'),item);
 for(const n of fs.readdirSync(folder))if(n.endsWith('.json')&&!desired.has(n)){plainFile(path.join(folder,n));fs.unlinkSync(path.join(folder,n));}}
 writeIfChanged(path.join(dir,'workspace.json'),{schemaVersion:1,name:current.name,globals:model.globals,activeEnv:model.activeEnv??null});
 return readUnlocked(dir);
 });
}
export function withRuntimeSecrets(model,environment=process.env){
 const m=structuredClone(model);for(const list of [m.globals,...m.environments.map(x=>x.variables),...m.collections.map(x=>x.variables)])for(const v of list)if(v.secret){const key='NXFLOW_SECRET_'+v.key.replace(/[^a-zA-Z0-9_]/g,'_').toUpperCase();if(own(environment,key))v.value=environment[key];else if(!v.value)v.enabled=false;}return m;
}

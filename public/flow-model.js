import {sourceTypes,defaultSource,validateSource} from './data-sources.js';
// Shared v3 flow graph: independent execution signals and typed data connections.
const prop=(key,label,kind,initial,extra={})=>({key,label,kind,initial,...extra});
const expr=(initial='null')=>prop('expression','Expresión JSON / referencias','json',initial);
const done=[['done','Done']];
const sourceProp=type=>prop('source','Origen de datos','source',defaultSource(type));
export const autoTypes=new Set(['evaluate','merge','condition','switch','join','createVariable','display','log','collect','output','assert','delay','variables']);
export const activatesOnData=n=>autoTypes.has(n.type)||pureTypes.has(n.type)||n.type==='request'&&n.properties.trigger==='data';
export const pureTypes=new Set([...sourceTypes.filter(t=>t!=='expression'),'select']);
export const registry=Object.freeze({
 start:{label:'Start',ports:[['start','Start']],properties:[prop('parameters','Entradas de ejecución (JSON)','object',{}),prop('parameterTypes','Tipos y requisitos (JSON)','object',{})]},
 request:{label:'Request',ports:[...done,['success','Success'],['fail','Fail']],properties:[prop('requestId','Petición guardada','request',''),prop('trigger','Activación','select','signal',{options:[['signal','Señal Send'],['data','Al recibir datos']]}),prop('overrides','Overrides JSON','object',{}),prop('sources','Orígenes de variables','sources',{}),prop('timeout','Timeout (ms)','number',30000,{min:1,max:120000})]},
 evaluate:{label:'Evaluate',ports:[...done,['error','Error']],properties:[prop('mode','Modo','select','json',{options:[['json','JSON'],['javascript','JavaScript']]}),prop('inputs','Entradas vinculadas','bindings',[]),expr(),prop('script','JavaScript (return ...)','code','return input;',{when:{mode:'javascript'}})]},
 variables:{label:'Set Variable',ports:done,properties:[prop('operation','Operación','select','set',{options:[['set','Set'],['append','Append'],['increment','Increment'],['delete','Delete']]}),expr('{}')]},
 getVariable:{label:'Get Variable',ports:done,properties:[prop('key','Variable del Flow','text','')]},
 condition:{label:'If',ports:[['true','True'],['false','False']],properties:[expr('false'),prop('inputs','Entradas vinculadas','bindings',[]),prop('mode','Modo','select','json',{options:[['json','JSON'],['javascript','JavaScript']]}),prop('script','JavaScript (return ...)','code','return false;',{when:{mode:'javascript'}})]},
 switch:{label:'Condition',ports:[['default','Default']],properties:[prop('inputs','Entradas vinculadas','bindings',[]),prop('cases','Casos ordenados (JSON: id, label, expression)','array',[{id:'case1',label:'Case 1',expression:'false'}])]},
 join:{label:'Join',ports:done,properties:[prop('inputs','Entradas requeridas','bindings',[])]},
 foreach:{label:'For Each',ports:[['each','Each'],...done],properties:[prop('items','Colección JSON / referencia','json','[]'),prop('maxItems','Máximo de elementos','number',1000,{min:1,max:10000})]},
 merge:{label:'Merge',ports:done,properties:[prop('inputs','Entradas vinculadas','bindings',[]),expr('[]')]},
 output:{label:'Output',ports:done,properties:[expr(),prop('outputName','Nombre de salida (subflow)','text','')]},
 done:{label:'Done',ports:[],properties:[]},
 createVariable:{label:'Create Variable',ports:done,properties:[prop('key','Nombre de variable','text','variable'),sourceProp('null')]},
 ...Object.fromEntries(sourceTypes.filter(t=>!['getVariable','expression'].includes(t)).map(t=>[t,{label:({getConfiguration:'Get Configuration',getEnvironment:'Get Environment',datetime:'Date & Time',bool:'Bool'}[t]||t[0].toUpperCase()+t.slice(1)),ports:done,properties:[sourceProp(t)]}])),
 display:{label:'Display',ports:done,properties:[expr()]},
 log:{label:'Log',ports:done,properties:[expr()]},
 assert:{label:'Assert',ports:done,properties:[expr('true')]},
 delay:{label:'Delay',ports:done,properties:[prop('milliseconds','Milisegundos','number',1000,{min:0,max:120000})]},
 collect:{label:'Collect',ports:done,properties:[expr()]},
 while:{label:'While',ports:[['each','Each'],...done],properties:[expr('false'),prop('maxItems','Máximo de iteraciones','number',1000,{min:1,max:10000})]},
 break:{label:'Break',ports:[],properties:[]},
 continue:{label:'Continue',ports:[],properties:[]},
 repeat:{label:'Repeat',ports:[['each','Each'],...done],properties:[prop('count','Repeticiones','number',1,{min:0,max:10000}),prop('maxItems','Máximo de elementos','number',1000,{min:1,max:10000})]},
 flow:{label:'Flow',ports:done,properties:[prop('flowId','Subflow','text',''),prop('snapshotId','Versión (vacío = actual)','text',''),prop('inputs','Entradas vinculadas','bindings',[]),prop('configurations','Configuraciones del padre (JSON)','array',[]),prop('outputNames','Salidas nombradas (JSON)','array',[])]}
});
const safeId=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const id=()=>crypto.randomUUID();
const blockedKeys=new Set(['__proto__','constructor','prototype']);
export function defaults(type){const def=Object.hasOwn(registry,type)?registry[type]:null;if(!def)throw Error('Unknown block type: '+type);return Object.fromEntries(def.properties.map(p=>[p.key,structuredClone(p.initial)]));}
export function normalizeFlow(raw){
 if(!raw||raw.schemaVersion!==3)throw Error('NXFlow requires flow schema v3. Previous flow versions are not supported.');
 return structuredClone(raw);
}
export const defaultPort=n=>n.type==='start'?'start':n.type==='condition'?'true':n.type==='switch'?'default':['foreach','repeat','while'].includes(n.type)?'each':'done';
export const execInput=n=>n.type==='request'?'send':'start';
const defPort=(id,label,kind,type='any')=>({id,label,kind,type});
export function requestVariables(request,overrides={}){
 if(!request)return [];
 const r={...request,...overrides},keys=new Set();
 const scan=v=>{if(typeof v==='string'){for(const m of v.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)){const key=m[1].trim();if(key&&!key.split('.').some(k=>blockedKeys.has(k)))keys.add(key);}}else if(v&&typeof v==='object')for(const x of Object.values(v))scan(x);};
 scan(r.url);scan(r.method);scan(r.auth);scan((r.headers||[]).filter(x=>x.enabled!==false));scan((r.params||[]).filter(x=>x.enabled!==false));if(r.bodyType!=='none'&&!['GET','HEAD'].includes(r.method?.toUpperCase()))scan(r.body);return [...keys].sort();
}
export function blockPorts(n,request){
 const p={...defaults(n.type),...n.properties},inputs=[],outputs=[];
 if(n.type!=='start')inputs.push(defPort(execInput(n),n.type==='request'?'Send':'Start','execution'));
 for(const [key,label] of registry[n.type].ports)outputs.push(defPort(key,label,'execution'));
 if(!['start','done','break','continue'].includes(n.type)&&!outputs.some(p=>p.id==='error'))outputs.push(defPort('error','Error','execution'));
 const input=(k,l,t)=>inputs.push(defPort(k,l,'data',t)),output=(k,l,t)=>outputs.push(defPort(k,l,'data',t));
 if(n.type==='start'){output('input','Input');for(const key of new Set([...Object.keys(p.parameters),...Object.keys(p.parameterTypes)]))output('input:'+key,key,p.parameterTypes[key]?.type||'any');}
 if(n.type==='request'){for(const key of requestVariables(request,p.overrides))input('var:'+key,key);for(const [k,l,t] of [['response','Response','object'],['body','Body','any'],['status','Status','number'],['headers','Headers','object'],['raw','Raw','string'],['duration','Duration','number']])output(k,l,t);}
 if(['evaluate','merge','condition','switch','join','flow'].includes(n.type)){for(const b of p.inputs)input('input:'+b.name,b.name);output('result','Result');}
 if(n.type==='variables'){input('value','Value');output('value','Variables');}
 if(n.type==='getVariable')output('value','Value');
 if(n.type==='condition')input('condition','Condition');
 if(n.type==='switch')for(const c of p.cases)outputs.push(defPort('case:'+c.id,c.label,'execution'));
 if(n.type==='flow'){for(const b of p.configurations)input('config:'+b.name,b.name);for(const name of p.outputNames)output('output:'+name,name);}
 if(['foreach','repeat','while'].includes(n.type)){if(n.type==='foreach')input('list','List','array');output('item','Item');output('index','Index','number');output('results','Results','array');}
 if(['output','display','log','assert','collect','delay'].includes(n.type)){input('value','Value');output('result','Result');}
 if(n.type==='createVariable'){input('value','Value');output('value','Value');}
 if(pureTypes.has(n.type)&&n.type!=='getVariable'){if(n.type==='select')input('value','Data');output('result','Result');}
 if(n.type==='done')input('result','Result');
 if(!['start','done','break','continue'].includes(n.type))output('errorDetails','Error details','object');
 return {inputs,outputs};
}
export function newFlow(name){const start=id(),end=id();return {id:id(),name,start,schemaVersion:3,nodes:[{id:start,name:'start',type:'start',properties:defaults('start')},{id:end,name:'done',type:'done',properties:{}}],edges:[{id:id(),kind:'execution',from:start,port:'start',to:end,toPort:'start'}],layout:{[start]:{x:35,y:40},[end]:{x:325,y:40}}};}
export const execEdges=(f,from,port)=>f.edges.filter(e=>e.kind==='execution'&&(!from||e.from===from)&&(!port||e.port===port));
export function target(f,nodeId,port='done'){return execEdges(f,nodeId,port)[0]?.to||'';}
export function position(f,nodeId){const p=f.layout[nodeId];return p&&Number.isFinite(p.x)&&Number.isFinite(p.y)?p:{x:35,y:40};}
function edgePorts(f,e,requestFor){
 const source=f.nodes.find(n=>n.id===e.from),dest=f.nodes.find(n=>n.id===e.to);
 if(!source||!dest||source===dest||!['execution','data'].includes(e.kind))throw Error('Invalid connection');
 const a=blockPorts(source,requestFor?.(source.properties.requestId)).outputs.find(p=>p.id===e.port&&p.kind===e.kind);
 let b=blockPorts(dest,requestFor?.(dest.properties.requestId)).inputs.find(p=>p.id===e.toPort&&p.kind===e.kind);
 // Structural loads do not have the collection. Validate discovered request ports at execution/editor time.
 if(!b&&!requestFor&&e.kind==='data'&&dest.type==='request'&&typeof e.toPort==='string'&&e.toPort.startsWith('var:')&&e.toPort.length>4)b=defPort(e.toPort,e.toPort,'data');
 if(!a||!b||a.type!=='any'&&b.type!=='any'&&a.type!==b.type&&!e.path)throw Error('Incompatible ports: '+e.port+' → '+e.toPort);
 if(e.path!==undefined&&(e.kind!=='data'||typeof e.path!=='string'||!e.path||(e.path.startsWith('/')?e.path.slice(1).split('/').map(k=>k.replace(/~1/g,'/').replace(/~0/g,'~')):e.path.replace(/\[(\d+)\]/g,'.$1').split('.')).some(k=>blockedKeys.has(k)||!e.path.startsWith('/')&&!k)))throw Error('Invalid data path');
 return {a,b};
}
export function connectPorts(f,{from,port,to,toPort,kind='execution',path},requestFor){
 const dest=f.nodes.find(n=>n.id===to);
 const edge={id:id(),kind,from,port,to,toPort:toPort||(kind==='execution'&&dest?execInput(dest):'')};
 if(path!==undefined&&path!=='')edge.path=path;
 edgePorts(f,edge,requestFor);
 if(f.edges.some(e=>e.kind===kind&&e.from===from&&e.port===port&&e.to===to&&e.toPort===edge.toPort&&e.path===edge.path))return f.edges.find(e=>e.kind===kind&&e.from===from&&e.port===port&&e.to===to&&e.toPort===edge.toPort&&e.path===edge.path);
 const old=f.edges;
 f.edges=kind==='data'?old.filter(e=>!(e.kind==='data'&&e.to===to&&e.toPort===edge.toPort)):old.slice();
 f.edges.push(edge);
 try{assertAcyclic(f);}catch(err){f.edges=old;throw err;}return edge;
}
export function disconnect(f,edgeId){if(!f.edges.some(e=>e.id===edgeId))throw Error('Unknown connection');f.edges=f.edges.filter(e=>e.id!==edgeId);}
export function connect(f,from,port,to){
 const old=f.edges;f.edges=old.filter(e=>!(e.kind==='execution'&&e.from===from&&e.port===port));
 try{if(to)connectPorts(f,{from,port,to});}catch(err){f.edges=old;throw err;}
}
export function addBlock(f,type,name,after){
 if(['start','done'].includes(type))throw Error('Only one Start and Done are allowed');
 const n={id:id(),type,name:name||type+(f.nodes.length-1),properties:defaults(type)};
 if(f.nodes.some(x=>x.name===n.name))n.name+='-'+n.id.slice(0,4);
 const count=f.nodes.length;f.nodes.splice(f.nodes.findIndex(n=>n.type==='done'),0,n);f.layout[n.id]={x:35+(count%3)*290,y:40+Math.floor(count/3)*240};
 if(after){const previous=f.nodes.find(x=>x.id===after);if(previous&&previous.type!=='done'){
  const port=defaultPort(previous),old=execEdges(f,after,port),end=old.length===1&&f.nodes.find(x=>x.id===old[0].to)?.type==='done'?old[0].to:null;
  if(!old.length||end){if(end){disconnect(f,old[0].id);f.layout[n.id]=position(f,end);f.layout[end]={x:f.layout[n.id].x+290,y:f.layout[n.id].y};}connectPorts(f,{from:after,port,to:n.id});if(end&&registry[type].ports.some(([p])=>p==='done'))connectPorts(f,{from:n.id,port:'done',to:end});}
 }}
 return n;
}
export function removeBlock(f,nodeId){const n=f.nodes.find(n=>n.id===nodeId);if(!n||['start','done'].includes(n.type))throw Error('Cannot remove Start or Done');f.nodes=f.nodes.filter(n=>n.id!==nodeId);f.edges=f.edges.filter(e=>e.from!==nodeId&&e.to!==nodeId);delete f.layout[nodeId];}
export function updateBlock(f,nodeId,key,value){
 const n=f.nodes.find(x=>x.id===nodeId);if(!n)throw Error('Unknown block');
 if(key==='name'){if(typeof value!=='string'||!value.trim()||f.nodes.some(x=>x.id!==nodeId&&x.name===value))throw Error('Block name must be unique');n.name=value;return;}
 const p=registry[n.type].properties.find(x=>x.key===key);if(!p)throw Error('Unknown property: '+key);checkProperty(p,value);
 const previous=n.properties[key];n.properties[key]=value;
 // Renaming an alias by position preserves its cable. Removing an alias disconnects it.
 if(key==='inputs'&&Array.isArray(previous)){const oldNames=new Set(previous.map(b=>b.name)),newNames=new Set(value.map(b=>b.name));for(const e of f.edges.filter(e=>e.kind==='data'&&e.to===n.id&&e.toPort.startsWith('input:'))){const alias=e.toPort.slice(6);if(newNames.has(alias))continue;const index=previous.findIndex(b=>b.name===alias),replacement=value[index]?.name;if(previous.length===value.length&&replacement&&!oldNames.has(replacement))e.toPort='input:'+replacement;else f.edges=f.edges.filter(x=>x.id!==e.id);}}
 if(key==='cases')f.edges=f.edges.filter(e=>!(e.from===n.id&&e.port.startsWith('case:')&&!value.some(c=>'case:'+c.id===e.port)));
 if(key==='outputNames')f.edges=f.edges.filter(e=>!(e.from===n.id&&e.port.startsWith('output:')&&!value.includes(e.port.slice(7))));
 if(key==='configurations')f.edges=f.edges.filter(e=>!(e.to===n.id&&e.toPort.startsWith('config:')&&!value.some(b=>'config:'+b.name===e.toPort)));
 if(key==='parameterTypes')f.edges=f.edges.filter(e=>!(e.from===n.id&&e.port.startsWith('input:')&&!Object.hasOwn(value,e.port.slice(6))&&!Object.hasOwn(n.properties.parameters||{},e.port.slice(6))));
 if(key==='parameters')f.edges=f.edges.filter(e=>!(e.from===n.id&&e.port.startsWith('input:')&&!Object.hasOwn(value,e.port.slice(6))&&!Object.hasOwn(n.properties.parameterTypes||{},e.port.slice(6))));
}
const reservedAliases=new Set('input blocks flow env global collection configuration iteration inputs context constructor __proto__ prototype undefined NaN Infinity eval arguments await break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield'.split(' '));
export function validInputName(name){return typeof name==='string'&&/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)&&!reservedAliases.has(name);}
export function inputExpression(value){if(typeof value!=='string')throw Error('Input expression must be text');const v=value.trim();if(/^\{\{[^{}]+\}\}$/.test(v))return v;return JSON.parse(v);}
export function validateInputs(value){if(!Array.isArray(value))throw Error('Inputs must be an array');const names=new Set();for(const b of value){if(!b||!validInputName(b.name)||names.has(b.name))throw Error('Invalid or duplicate input alias: '+b?.name);names.add(b.name);if(b.source)validateSource(b.source);else inputExpression(b.expression);}return value;}
export function upstreamNodes(f,id){const seen=new Set([id]),queue=[id];while(queue.length){const target=queue.shift();for(const edge of f.edges)if(edge.to===target&&!seen.has(edge.from)){seen.add(edge.from);queue.push(edge.from);}}return f.nodes.filter(n=>n.id!==id&&seen.has(n.id));}
export const NODE_WIDTH=236,PORT_TOP=65,PORT_HEIGHT=34;
export function portPoint(f,nodeId,port,direction,requestFor,portResolver){const n=f.nodes.find(n=>n.id===nodeId),p=position(f,nodeId),ports=(portResolver?portResolver(f,n):blockPorts(n,requestFor?.(n.properties.requestId)))[direction],index=ports.findIndex(x=>x.id===port);return {x:p.x+(direction==='outputs'?NODE_WIDTH:0),y:p.y+PORT_TOP+Math.max(0,index)*PORT_HEIGHT};}
export function edgeGeometry(f,edge,requestFor,portResolver){const p=portPoint(f,edge.from,edge.port,'outputs',requestFor,portResolver),q=portPoint(f,edge.to,edge.toPort,'inputs',requestFor,portResolver),curve=Math.max(52,Math.abs(q.x-p.x)*.45);return {path:'M '+p.x+' '+p.y+' C '+(p.x+curve)+' '+p.y+', '+(q.x-curve)+' '+q.y+', '+q.x+' '+q.y,x:(p.x+q.x)/2,y:(p.y+q.y)/2};}
function checkProperty(p,value){
 if(p.kind==='bindings'||p.key==='configurations')validateInputs(value);
 if(p.kind==='array'&&!Array.isArray(value))throw Error('Invalid '+p.key);
 if(p.key==='cases'){const ids=new Set();for(const c of value){if(!c||typeof c.id!=='string'||!safeId.test(c.id)||ids.has(c.id)||typeof c.label!=='string'||typeof c.expression!=='string')throw Error('Invalid condition case');ids.add(c.id);JSON.parse(c.expression);}}
 if(p.key==='outputNames'&&(new Set(value).size!==value.length||value.some(k=>typeof k!=='string'||!k||blockedKeys.has(k))))throw Error('Invalid output names');
 if(p.key==='parameterTypes'&&Object.entries(value||{}).some(([k,v])=>blockedKeys.has(k)||!v||!['any','string','number','boolean','object','array','null'].includes(v.type)||v.required!==undefined&&typeof v.required!=='boolean'))throw Error('Invalid parameter types');
 if(p.kind==='source')validateSource(value);
 if(p.kind==='sources'){if(!value||Array.isArray(value)||typeof value!=='object')throw Error('Invalid sources');Object.values(value).forEach(x=>validateSource(x));}
 if(p.kind==='number'&&(!Number.isInteger(value)||value<p.min||value>p.max))throw Error('Invalid '+p.key);
 if(p.kind==='select'&&!p.options.some(([k])=>k===value))throw Error('Invalid '+p.key);
 if(p.kind==='object'&&(!value||Array.isArray(value)||typeof value!=='object'))throw Error('Invalid '+p.key);
 if(p.key==='parameters'&&Object.keys(value).some(k=>!k||blockedKeys.has(k)))throw Error('Invalid parameter name');
 if(['json','code','request','text'].includes(p.kind)&&typeof value!=='string')throw Error('Invalid '+p.key);
 if(p.kind==='json')JSON.parse(value);
}
function assertAcyclic(f){
 const adjacency=new Map(f.nodes.map(n=>[n.id,[]])),degrees=new Map(f.nodes.map(n=>[n.id,0]));
 for(const e of f.edges){adjacency.get(e.from).push(e.to);degrees.set(e.to,degrees.get(e.to)+1);}
 const queue=f.nodes.filter(n=>degrees.get(n.id)===0).map(n=>n.id);let count=0;
 for(let i=0;i<queue.length;i++){count++;for(const to of adjacency.get(queue[i])){degrees.set(to,degrees.get(to)-1);if(degrees.get(to)===0)queue.push(to);}}
 if(count!==f.nodes.length)throw Error('Ciclo no soportado');
}
export function validateStructure(f){
 if(!f||f.schemaVersion!==3||!Array.isArray(f.nodes)||!Array.isArray(f.edges)||!f.layout||typeof f.layout!=='object')throw Error('Invalid flow schema v3');
 const ids=new Set(),names=new Set();
 const pairs=list=>{if(!Array.isArray(list)||list.some(v=>!v||typeof v.key!=='string'||!v.key||blockedKeys.has(v.key)||!Object.hasOwn(v,'value'))||new Set(list.map(v=>v.key)).size!==list.length)throw Error('Invalid flow configuration or scenario variables');};
 pairs(f.configurations||[]);if(f.scenarios!==undefined){if(!Array.isArray(f.scenarios)||new Set(f.scenarios.map(s=>s.id)).size!==f.scenarios.length)throw Error('Invalid scenarios');for(const scenario of f.scenarios){if(typeof scenario.id!=='string'||!safeId.test(scenario.id)||typeof scenario.name!=='string')throw Error('Invalid scenario');pairs(scenario.variables);}}
 for(const n of f.nodes){if(!n||typeof n.id!=='string'||!safeId.test(n.id)||ids.has(n.id)||typeof n.name!=='string'||!n.name.trim()||names.has(n.name)||!Object.hasOwn(registry,n.type)||!n.properties||typeof n.properties!=='object'||Array.isArray(n.properties))throw Error('Invalid or duplicate block');ids.add(n.id);names.add(n.name);}
 if(f.nodes.filter(n=>n.type==='start').length!==1||!f.nodes.some(n=>n.id===f.start&&n.type==='start')||f.nodes.filter(n=>n.type==='done').length!==1)throw Error('Flow requires one Start and one Done');
 const ports=new Set(),edges=new Set();
 if(f.snapshots!==undefined){if(!Array.isArray(f.snapshots))throw Error('Invalid snapshots');const ids=new Set();for(const s of f.snapshots){if(!s||typeof s.id!=='string'||!safeId.test(s.id)||ids.has(s.id)||typeof s.name!=='string'||!s.graph||typeof s.graph!=='object')throw Error('Invalid snapshot');ids.add(s.id);const {start,nodes,edges,layout}=s.graph;validateStructure({...f,start,nodes,edges,layout,snapshots:undefined});}}
 for(const e of f.edges){if(!e||typeof e.id!=='string'||!safeId.test(e.id)||edges.has(e.id))throw Error('Invalid connection ID');edges.add(e.id);edgePorts(f,e);const key=e.kind==='data'?JSON.stringify([e.to,e.toPort]):JSON.stringify([e.from,e.port,e.to,e.toPort]);if(ports.has(key))throw Error('Duplicate connection');ports.add(key);}
 for(const p of Object.values(f.layout))if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0)throw Error('Invalid layout');
 return f;
}
export function reachable(f,starts,stops=new Set()){
 const seen=new Set(),queue=[...starts],nodes=new Map(f.nodes.map(n=>[n.id,n])),outgoing=new Map(f.nodes.map(n=>[n.id,[]])),triggered=new Set();
 for(const e of f.edges){outgoing.get(e.from)?.push(e);if(e.kind==='execution')triggered.add(e.to);}
 for(let i=0;i<queue.length;i++){const id=queue[i];if(seen.has(id)||stops.has(id))continue;seen.add(id);for(const e of outgoing.get(id)||[]){const target=nodes.get(e.to);if(e.kind==='execution'||activatesOnData(target)&&!triggered.has(e.to))queue.push(e.to);}}
 return seen;
}
export function validateFlow(raw,hasRequest=()=>true,requestFor){
 const errors=[];let f;try{f=validateStructure(normalizeFlow(raw));assertAcyclic(f);}catch(e){return {valid:false,errors:[e.message]};}
 for(const n of f.nodes){
  for(const p of registry[n.type].properties){if(p.when&&!Object.entries(p.when).every(([k,v])=>(n.properties[k]??defaults(n.type)[k])===v))continue;if(['evaluate','condition'].includes(n.type)&&p.key==='expression'&&n.properties.mode==='javascript')continue;try{checkProperty(p,n.properties[p.key]??p.initial);}catch(e){errors.push(n.name+': '+e.message);}}
  if(n.type==='request'&&!hasRequest(n.properties.requestId))errors.push('Missing request: '+n.name);
  if(n.type==='request'&&requestFor){const keys=new Set(requestVariables(requestFor(n.properties.requestId),n.properties.overrides));for(const k of Object.keys(n.properties.sources||{}))if(!keys.has(k))errors.push('Unknown request variable: '+k);}
  if(['foreach','repeat','while'].includes(n.type)&&!execEdges(f,n.id,'each').length)errors.push('Missing loop body: '+n.name);
 }
 if(requestFor)for(const edge of f.edges)try{edgePorts(f,edge,requestFor);}catch(e){errors.push(e.message);}
 // Each loop has its own execution scope. Only the loop's Results output may
 // cross its boundary; item/index belong to the per-item scope.
 for(const loop of f.nodes.filter(n=>['foreach','repeat','while'].includes(n.type))){
  const outside=reachable(f,execEdges(f,loop.id,'done').map(e=>e.to)),inside=reachable(f,execEdges(f,loop.id,'each').map(e=>e.to),outside);
  for(const e of f.edges.filter(e=>e.kind==='data')){
   if(inside.has(e.from)&&!inside.has(e.to))errors.push('Loop data must leave through Results: '+e.from+' → '+e.to);
   if(e.from===loop.id&&['item','index'].includes(e.port)&&!inside.has(e.to))errors.push('Item/Index are only available inside their loop');
   if(e.from===loop.id&&e.port==='results'&&inside.has(e.to))errors.push('Results are only available after the loop');
  }
  if([...inside].some(id=>f.nodes.find(n=>n.id===id)?.type==='done'))errors.push('Connect loop Done to the final Done block, not Each');
 }
 const loopBodies=f.nodes.filter(n=>['foreach','repeat','while'].includes(n.type)).map(n=>reachable(f,execEdges(f,n.id,'each').map(e=>e.to),reachable(f,execEdges(f,n.id,'done').map(e=>e.to))));for(const n of f.nodes.filter(n=>['break','continue'].includes(n.type)))if(!loopBodies.some(body=>body.has(n.id)))errors.push(n.name+' must be inside a loop');
 const variableKeys=new Set(),outputNames=new Set();for(const n of f.nodes){if(n.type==='createVariable'){const key=n.properties.key??'variable';if(!key||blockedKeys.has(key)||variableKeys.has(key)||f.nodes.some(x=>x.id===key))errors.push('Invalid or duplicate variable: '+key);variableKeys.add(key);}if(n.type==='output'&&n.properties.outputName){const key=n.properties.outputName;if(blockedKeys.has(key)||outputNames.has(key))errors.push('Invalid or duplicate output: '+key);outputNames.add(key);}}
 const active=reachable(f,[f.start]);for(const n of f.nodes)if(n.type==='done'&&!active.has(n.id))errors.push('Done is not reachable from Start');
 for(const e of f.edges.filter(e=>e.kind==='data'))if(active.has(e.to)&&!active.has(e.from)&&!pureTypes.has(f.nodes.find(n=>n.id===e.from)?.type))errors.push('Data source is disconnected: '+e.from);
 return {valid:!errors.length,errors};
}
export function listRows(f){const rows=[],seen=new Set();function walk(id,depth,branch,stops=new Set()){if(!id||stops.has(id))return;const n=f.nodes.find(n=>n.id===id);if(!n)return;if(seen.has(id)){rows.push({id,depth,branch,reference:true});return;}seen.add(id);rows.push({id,depth,branch,reference:false});const next=execEdges(f,id);if(['foreach','repeat','while'].includes(n.type)){const after=next.filter(e=>e.port==='done'),boundary=new Set([...stops,...reachable(f,after.map(e=>e.to))]);for(const e of next.filter(e=>e.port==='each'))walk(e.to,depth+1,'Body',boundary);for(const e of after)walk(e.to,depth,'Done',stops);}else for(const e of next)walk(e.to,depth+(['condition','switch'].includes(n.type)?1:0),n.type==='condition'?(e.port==='true'?'True':'False'):n.type==='switch'?(e.port==='default'?'Default':n.properties.cases?.find(c=>'case:'+c.id===e.port)?.label||e.port):e.port==='success'||e.port==='fail'?e.port:'',stops);}
 walk(f.start,0,'');for(const n of f.nodes)if(!seen.has(n.id))walk(n.id,0,'Disconnected');return rows;
}


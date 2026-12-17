// Canonical schema, shared by editor, CLI, storage and runtime.
const prop=(key,label,kind,initial,extra={})=>({key,label,kind,initial,...extra});
const expr=(initial='null')=>prop('expression','Expresión JSON / referencias','json',initial);
export const registry=Object.freeze({
 start:{label:'Start',ports:[['next','Siguiente']],properties:[]},
 request:{label:'Request',ports:[['next','Siguiente']],properties:[prop('requestId','Petición guardada','request',''),prop('overrides','Overrides JSON','object',{}),prop('timeout','Timeout (ms)','number',30000,{min:1,max:120000})]},
 evaluate:{label:'Evaluate',ports:[['next','Siguiente']],properties:[prop('mode','Modo','select','json',{options:[['json','JSON'],['javascript','JavaScript']]}),prop('inputs','Entradas vinculadas','bindings',[]),expr(),prop('script','JavaScript (return ...)','code','return input;',{when:{mode:'javascript'}})]},
 variables:{label:'Variables',ports:[['next','Siguiente']],properties:[prop('operation','Operación','select','set',{options:[['set','Set'],['append','Append'],['increment','Increment'],['delete','Delete']]}),expr('{}')]},
 condition:{label:'Condition',ports:[['true','Verdadero'],['false','Falso']],properties:[expr('false')]},
 foreach:{label:'For Each',ports:[['body','Cuerpo de iteración'],['next','Después del bucle']],properties:[prop('items','Colección JSON / referencia','json','[]'),prop('maxItems','Máximo de elementos','number',1000,{min:1,max:10000})]},
 merge:{label:'Merge',ports:[['next','Siguiente']],properties:[expr('[]')]},
 output:{label:'Output',ports:[['next','Siguiente']],properties:[expr()]}
});
const safeId=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const id=()=>crypto.randomUUID();
export function defaults(type){const def=Object.hasOwn(registry,type)?registry[type]:null;if(!def)throw Error('Unknown block type: '+type);return Object.fromEntries(def.properties.map(p=>[p.key,structuredClone(p.initial)]));}
export function migrateFlow(raw){
 if(!raw||!Array.isArray(raw.nodes))throw Error('Invalid flow definition');
 if(raw.schemaVersion===2){const f=structuredClone(raw);if(f.layout&&typeof f.layout==='object')for(const [i,n] of f.nodes.entries())if(n&&typeof n.id==='string'&&!Object.hasOwn(f.layout,n.id))Object.defineProperty(f.layout,n.id,{value:{x:35+(i%3)*205,y:40+Math.floor(i/3)*105},enumerable:true,writable:true,configurable:true});return f;}
 if(raw.schemaVersion!=null&&raw.schemaVersion!==1)throw Error('Unsupported flow schema');
 const f={id:raw.id,name:raw.name,start:raw.start,schemaVersion:2,nodes:[],edges:[],layout:{}};
 for(const [i,n] of raw.nodes.entries()){
  const properties=defaults(n.type);
  for(const k of Object.keys(properties))if(Object.hasOwn(n,k))properties[k]=structuredClone(n[k]);
  f.nodes.push({id:n.id,type:n.type,name:n.name,properties});
  f.layout[n.id]={x:Number.isFinite(n.x)?n.x:35+(i%3)*205,y:Number.isFinite(n.y)?n.y:40+Math.floor(i/3)*105};
  for(const [port,to] of [[n.type==='condition'?'true':'next',n.next],['false',n.otherwise],['body',n.body]])if(typeof to==='string'&&to)f.edges.push({from:n.id,port,to});
 }
 return f;
}
export function newFlow(name){const start=id();return {id:id(),name,start,schemaVersion:2,nodes:[{id:start,name:'start',type:'start',properties:{}}],edges:[],layout:{[start]:{x:35,y:40}}};}
export function target(f,nodeId,port='next'){return f.edges.find(e=>e.from===nodeId&&e.port===port)?.to||'';}
export function position(f,nodeId){const p=f.layout[nodeId];return p&&Number.isFinite(p.x)&&Number.isFinite(p.y)?p:{x:35,y:40};}
export function connect(f,from,port,to){
 const n=f.nodes.find(x=>x.id===from);
 if(!n||!registry[n.type].ports.some(([p])=>p===port)||to&&(!f.nodes.some(x=>x.id===to)||to===from||to===f.start))throw Error('Invalid connection');
 f.edges=f.edges.filter(e=>e.from!==from||e.port!==port);if(to)f.edges.push({from,port,to});
}
export function addBlock(f,type,name,after){
 if(type==='start')throw Error('Only one Start block is allowed');
 const n={id:id(),type,name:name||type+f.nodes.length,properties:defaults(type)};
 if(f.nodes.some(x=>x.name===n.name))n.name+='-'+n.id.slice(0,4);
 const count=f.nodes.length;f.nodes.push(n);f.layout[n.id]={x:35+(count%3)*205,y:40+Math.floor(count/3)*105};
 if(after){const previous=f.nodes.find(x=>x.id===after);if(previous){const port=previous.type==='condition'?'true':previous.type==='foreach'?'body':'next';if(!target(f,after,port))connect(f,after,port,n.id);}}
 return n;
}
export function removeBlock(f,nodeId){if(nodeId===f.start)throw Error('Cannot remove Start');f.nodes=f.nodes.filter(n=>n.id!==nodeId);f.edges=f.edges.filter(e=>e.from!==nodeId&&e.to!==nodeId);delete f.layout[nodeId];}
export function updateBlock(f,nodeId,key,value){
 const n=f.nodes.find(x=>x.id===nodeId);if(!n)throw Error('Unknown block');
 if(key==='name'){if(typeof value!=='string'||!value.trim()||f.nodes.some(x=>x.id!==nodeId&&x.name===value))throw Error('Block name must be unique');n.name=value;return;}
 const p=registry[n.type].properties.find(x=>x.key===key);if(!p)throw Error('Unknown property: '+key);
 checkProperty(p,value);n.properties[key]=value;
}
const reservedAliases=new Set('input blocks flow env global collection iteration inputs context constructor __proto__ prototype undefined NaN Infinity eval arguments await break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield'.split(' '));
export function validInputName(name){return typeof name==='string'&&/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)&&!reservedAliases.has(name);}
export function inputExpression(value){if(typeof value!=='string')throw Error('Input expression must be text');const v=value.trim();if(/^\{\{[^{}]+\}\}$/.test(v))return v;return JSON.parse(v);}
export function validateInputs(value){if(!Array.isArray(value))throw Error('Inputs must be an array');const names=new Set();for(const b of value){if(!b||!validInputName(b.name)||names.has(b.name))throw Error('Invalid or duplicate input alias: '+b?.name);names.add(b.name);inputExpression(b.expression);}return value;}
export function upstreamNodes(f,id){const seen=new Set([id]),queue=[id];while(queue.length){const target=queue.shift();for(const edge of f.edges)if(edge.to===target&&!seen.has(edge.from)){seen.add(edge.from);queue.push(edge.from);}}return f.nodes.filter(n=>n.id!==id&&seen.has(n.id));}
export function edgeGeometry(f,edge){const p=position(f,edge.from),q=position(f,edge.to);return {path:'M '+(p.x+148)+' '+(p.y+30)+' C '+(p.x+205)+' '+(p.y+30)+', '+(q.x-55)+' '+(q.y+30)+', '+q.x+' '+(q.y+30),x:(p.x+148+q.x)/2,y:(p.y+q.y)/2+24};}
function checkProperty(p,value){
 if(p.kind==='bindings')validateInputs(value);
 if(p.kind==='number'&&(!Number.isInteger(value)||value<p.min||value>p.max))throw Error('Invalid '+p.key);
 if(p.kind==='select'&&!p.options.some(([k])=>k===value))throw Error('Invalid '+p.key);
 if(p.kind==='object'&&(!value||Array.isArray(value)||typeof value!=='object'))throw Error('Invalid '+p.key);
 if(['json','code','request'].includes(p.kind)&&typeof value!=='string')throw Error('Invalid '+p.key);
 if(p.kind==='json')JSON.parse(value);
}
export function validateStructure(f){
 if(f.schemaVersion!==2||!Array.isArray(f.nodes)||!Array.isArray(f.edges)||!f.layout||typeof f.layout!=='object')throw Error('Invalid flow schema');
 const ids=new Set(),names=new Set();
 for(const n of f.nodes){if(!n||typeof n.id!=='string'||!safeId.test(n.id)||ids.has(n.id)||typeof n.name!=='string'||!n.name.trim()||names.has(n.name)||!Object.hasOwn(registry,n.type)||!n.properties||typeof n.properties!=='object'||Array.isArray(n.properties))throw Error('Invalid or duplicate block');ids.add(n.id);names.add(n.name);}
 if(f.nodes.filter(n=>n.type==='start').length!==1||!f.nodes.some(n=>n.id===f.start&&n.type==='start'))throw Error('Invalid Start');
 const ports=new Set();
 for(const e of f.edges){const n=f.nodes.find(n=>n.id===e.from),key=e.from+':'+e.port;if(!n||!ids.has(e.to)||e.to===f.start||!registry[n.type].ports.some(([p])=>p===e.port)||ports.has(key))throw Error('Invalid flow edge');ports.add(key);}
 for(const p of Object.values(f.layout))if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0)throw Error('Invalid layout');
 return f;
}
export function validateFlow(raw,hasRequest=()=>true){
 const errors=[];let f;try{f=validateStructure(migrateFlow(raw));}catch(e){return {valid:false,errors:[e.message]};}
 for(const n of f.nodes){
  for(const p of registry[n.type].properties){if(p.when&&!Object.entries(p.when).every(([k,v])=>(n.properties[k]??defaults(n.type)[k])===v))continue;if(n.type==='evaluate'&&p.key==='expression'&&n.properties.mode==='javascript')continue;try{checkProperty(p,n.properties[p.key]??p.initial);}catch(e){errors.push(n.name+': '+e.message);}}
  if(n.type==='request'&&!hasRequest(n.properties.requestId))errors.push('Missing request: '+n.name);
  if(n.type==='foreach'&&!target(f,n.id,'body'))errors.push('Missing loop body: '+n.name);
 }
 const seen=new Set(),stack=new Set();function visit(id){if(stack.has(id)){errors.push('Ciclo no soportado: '+id);return;}if(seen.has(id))return;seen.add(id);stack.add(id);for(const e of f.edges.filter(x=>x.from===id))visit(e.to);stack.delete(id);}
 for(const n of f.nodes)visit(n.id);return {valid:!errors.length,errors};
}
// Each definition appears once; later joins are represented as references.
export function listRows(f){
 const rows=[],seen=new Set();function walk(id,depth,branch,stops=new Set()){if(!id||stops.has(id))return;const n=f.nodes.find(n=>n.id===id);if(!n)return;if(seen.has(id)){rows.push({id,depth,branch,reference:true});return;}seen.add(id);rows.push({id,depth,branch,reference:false});
 if(n.type==='condition'){walk(target(f,id,'true'),depth+1,'True',stops);walk(target(f,id,'false'),depth+1,'False',stops);}
 else if(n.type==='foreach'){const next=target(f,id,'next'),boundary=new Set(stops);if(next)boundary.add(next);walk(target(f,id,'body'),depth+1,'Body',boundary);walk(next,depth,'After',stops);}
 else walk(target(f,id),depth,'',stops);
 }
 walk(f.start,0,'');for(const n of f.nodes)if(!seen.has(n.id))walk(n.id,0,'Disconnected');return rows;
}

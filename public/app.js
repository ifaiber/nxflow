import {createFlowSnapshot,restoreFlowSnapshot,resolveFlowVersion,flowContract} from './flow-versions.js';
import {sourceTypes,defaultSource,validateSource,selectPath} from './data-sources.js';
import {exportFlowPackage,importFlowPackage,encryptFlowPackage,decryptFlowPackage,flowDependencies} from './flow-package.js';
import {exportWorkspace,exportEnvironment} from './exports.js';
import {registry,normalizeFlow,validateStructure,newFlow,addBlock,removeBlock,updateBlock,connect,target,position,listRows,validateFlow,defaults,upstreamNodes,edgeGeometry,blockPorts,connectPorts,disconnect,portPoint,NODE_WIDTH,PORT_TOP,PORT_HEIGHT} from './flow-model.js';
import {uid,request,importPostman,findRequest,contextFor,prepare,runFlow} from './core.js';
import {ask,confirmAction,chooseExport,chooseFlowExport} from './desktop.js';
import {translate} from './i18n.js';
const root=document.querySelector('#app');
const desktop=window.nxflow;
let inlineSourcePort='',flowSettings=false,scenarioId='',zoom=1,sidebarOpen=true,inspectorOpen=true,resultsOpen=false,paletteSearch='',wiring=null,dragging=false,editorView='diagram',blockSearch='',blockFilter='',checkedBlocks=new Set(),bulkKey='',bulkValue='';const histories=new Map();
let canvasMenu=null,selectedEdge=null,returnFlow=null,outputSelection=null;const expandedRequests=new Set();
function checkpoint(){const f=flow();if(!f)return;const h=histories.get(f.id)||{undo:[],redo:[]};h.undo.push(structuredClone(f));if(h.undo.length>50)h.undo.shift();h.redo=[];histories.set(f.id,h);}
function restore(direction){const f=flow(),h=histories.get(f.id);if(!h?.[direction].length)return;h[direction==='undo'?'redo':'undo'].push(structuredClone(f));model.flows[model.flows.indexOf(f)]=h[direction].pop();if(!node())nodeId=flow().start;}
let settings={language:'es',theme:'dark',recentWorkspaces:[]},workspace=null,revision=null,settingsOpen=false,saveQueue=Promise.resolve(),pending=0,blocked=false,dirtySnapshot='',switching=false;
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const e=escape;
const demo=request('Consultar ejemplo');demo.url='{{baseUrl}}/get';
const initial={collections:[{id:uid(),name:'Mi colección',variables:[],items:[demo]}],environments:[{id:uid(),name:'Desarrollo',variables:[{key:'baseUrl',value:'https://httpbin.org',enabled:true}]}],globals:[],flows:[]};
let model;try{model=desktop?{collections:[],environments:[],globals:[],flows:[],activeEnv:null}:JSON.parse(localStorage.getItem('nxflow.v1'))||initial;}catch{model=initial;}
model.flows=model.flows.map(f=>validateStructure(normalizeFlow(f)));
let page='requests',selected=model.collections[0]?.items[0]?.id,tab='Body',responseTab='Body',flowId=model.flows[0]?.id,nodeId=null,flowInput='{}',response=null,notice='',busy=false,controller,stepState={},flowResults=[],envEdit=model.environments[0]?.id;
if(model.activeEnv===undefined&&model.environments.length)model.activeEnv=model.environments[0].id;
const env=()=>model.environments.find(x=>x.id===model.activeEnv);
const current=()=>findRequest(model.collections,selected);
const flow=()=>model.flows.find(x=>x.id===flowId);
const node=()=>flow()?.nodes.find(x=>x.id===nodeId);
function safeModel(){return exportWorkspace(model).workspace;}
function save(){
 const safe=desktop?structuredClone(model):safeModel(),serialized=JSON.stringify(safe);
 if(!desktop){try{localStorage.setItem('nxflow.v1',serialized);}catch{notice='No se pudo guardar localmente';}return;}
 if(!workspace||serialized===dirtySnapshot)return;
 dirtySnapshot=serialized;if(blocked)return;
 pending++;saveQueue=saveQueue.then(async()=>{if(blocked)return;try{const r=await desktop.saveWorkspace(revision,safe);revision=r.revision;}catch(error){blocked=true;notice=error.message+' · Recarga los archivos o exporta tus cambios antes de cerrar.';render();}}).finally(()=>pending--);
}
function adopt(snapshot){
 workspace=snapshot?{path:snapshot.path,name:snapshot.name}:null;revision=snapshot?.revision||null;
 histories.clear();canvasMenu=null;selectedEdge=null;returnFlow=null;model=snapshot?.model||{collections:[],environments:[],globals:[],flows:[],activeEnv:null};
 model.flows=model.flows.map(f=>validateStructure(normalizeFlow(f)));dirtySnapshot=JSON.stringify(model);blocked=false;
 if(!current())selected=listRequests()[0]?.[0];if(!flow())flowId=model.flows[0]?.id;if(!node())nodeId=flow()?.start||null;
 if(!model.environments.some(x=>x.id===envEdit)&&envEdit!=='globals')envEdit=model.environments[0]?.id||'globals';
}
function theme(){document.documentElement.dataset.theme=settings.theme==='system'?(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):settings.theme;document.documentElement.lang=settings.language;}
async function workspaceAction(action,id){
 if(switching||busy)return;switching=true;
 try{await saveQueue;if(blocked&&!await confirmAction('Hay cambios sin guardar. ¿Descartarlos?'))return;
 if(action==='reload-workspace'){const r=await desktop.readWorkspace();adopt(r);return;}
 if(action==='close-workspace'){await desktop.closeWorkspace();adopt(null);settings=await desktop.settings();return;}
 let dir=action==='recent-workspace'?id:await desktop.chooseFolder();if(!dir)return;
 let snapshot;if(action==='create-workspace'){const name=await ask(settings.language==='en'?'Workspace name':'Nombre del workspace',dir.split(/[\\/]/).filter(Boolean).at(-1)||'NXFlow');if(!name)return;snapshot=await desktop.createWorkspace(dir,name);}else snapshot=await desktop.openWorkspace(dir);
 adopt(snapshot);settings=await desktop.settings();page='requests';response=null;flowResults=[];stepState={};
 }catch(error){notice=error.message;}finally{switching=false;render();}
}
const act=(action,label,cls='',extra='')=>'<button class="'+cls+'" data-action="'+action+'" '+extra+'>'+label+'</button>';
const field=(label,value,key,kind='text')=>'<label class="field">'+label+'<input type="'+kind+'" data-field="'+key+'" value="'+e(value)+'"></label>';
const select=(key,value,options)=>'<select data-field="'+key+'">'+options.map(([v,l])=>'<option value="'+e(v)+'" '+(v===value?'selected':'')+'>'+e(l)+'</option>').join('')+'</select>';
const area=(key,value,placeholder='')=>'<textarea spellcheck="false" data-field="'+key+'" placeholder="'+e(placeholder)+'">'+e(value)+'</textarea>';
const listRequests=()=>{const result=[];const walk=(items,prefix)=>items.forEach(x=>x.items?walk(x.items,prefix+x.name+' / '):result.push([x.id,prefix+x.name]));model.collections.forEach(c=>walk(c.items,c.name+' / '));return result;};
function tree(items,depth=0){return items.map(x=>x.items?'<div class="folder" style="padding-left:'+depth*14+'px">▾ '+e(x.name)+'</div>'+tree(x.items,depth+1):'<button class="tree-item '+(selected===x.id&&page==='requests'?'selected':'')+'" data-action="open-request" data-id="'+e(x.id)+'" style="padding-left:'+depth*14+'px"><span class="method '+e(x.method)+'">'+e(x.method)+'</span><span>'+e(x.name)+'</span></button>').join('');}
const blockIcons={start:'▶',request:'↗',evaluate:'⌘',condition:'⑂',foreach:'↻',variables:'⇥',getVariable:'⇤',merge:'⋈',output:'▤',done:'✓'};
function flowPalette(){
 const q=paletteSearch.toLowerCase(),matches=x=>!q||x.toLowerCase().includes(q);
 return '<section class="palette-panel"><label class="visually-hidden" for="palette-search">Buscar bloques o peticiones</label><input id="palette-search" data-field="paletteSearch" type="search" placeholder="Buscar bloques o peticiones" value="'+e(paletteSearch)+'"><h3>Bloques</h3><div class="block-palette">'+Object.keys(types).filter(t=>!['start','done'].includes(t)&&matches(types[t])).map(t=>act('add-node','<span class="block-symbol type-'+t+'">'+(blockIcons[t]||'◆')+'</span><span>'+e(types[t])+'</span><span class="palette-add">+</span>','palette-item','data-id="'+t+'"')).join('')+'</div><h3>Peticiones guardadas</h3>'+listRequests().filter(([id,name])=>matches(name)).map(([id,name])=>{const r=requestFor(id);return act('add-request-block','<span class="method '+e(r.method)+'">'+e(r.method)+'</span><span class="palette-request-name">'+e(name)+'</span><span class="palette-add">+</span>','palette-item','data-id="'+e(id)+'" title="'+e(name)+'"');}).join('')+'</section>';
}
function side(){
 return '<aside class="resource-sidebar"><div class="section-head"><span>'+({requests:'COLECCIONES',environments:'ENTORNOS',flows:'FLOWS'}[page])+'</span>'+act('new-'+({requests:'collection',environments:'env',flows:'flow'}[page]),'+','icon')+'</div>'+
 (page==='requests'?model.collections.map(c=>'<div class="collection"><div class="collection-head"><span>▾ '+e(c.name)+'</span>'+act('new-request','+','icon','data-id="'+e(c.id)+'"')+'</div>'+tree(c.items,1)+'</div>').join(''):page==='environments'?model.environments.map(x=>act('open-env',e(x.name),'tree-item '+(envEdit===x.id?'selected':''),'data-id="'+e(x.id)+'"')).join('')+act('open-env','Variables globales','tree-item '+(envEdit==='globals'?'selected':''),'data-id="globals"'):model.flows.map(x=>act('open-flow',e(x.name),'tree-item '+(flowId===x.id?'selected':''),'data-id="'+e(x.id)+'"')).join('')+(flow()?flowPalette():''))+
 '<div class="side-bottom">'+act('import','↑ Importar JSON','outline')+act('export','↓ Exportar workspace','ghost')+'</div></aside>';
}
function keyValues(items,key,secret=false){return '<div class="pairs"><div class="pair head"><span>Activo</span><span>Clave</span><span>Valor</span>'+(secret?'<span>Secreto</span>':'')+'<span></span></div>'+items.map((p,i)=>'<div class="pair '+(secret?'secret':'')+'"><input type="checkbox" data-pair="'+key+'" data-index="'+i+'" data-prop="enabled" '+(p.enabled!==false?'checked':'')+'><input data-pair="'+key+'" data-index="'+i+'" data-prop="key" value="'+e(p.key)+'" placeholder="Nombre"><input type="'+(p.secret?'password':'text')+'" data-pair="'+key+'" data-index="'+i+'" data-prop="value" value="'+e(p.value)+'" placeholder="Valor">'+(secret?'<input type="checkbox" data-pair="'+key+'" data-index="'+i+'" data-prop="secret" '+(p.secret?'checked':'')+'>':'')+act('delete-pair','×','icon','data-key="'+key+'" data-index="'+i+'"')+'</div>').join('')+act('add-pair','+ Añadir variable / parámetro','ghost','data-key="'+key+'"')+'</div>';}
function requestView(){const r=current()?.request;if(!r)return '<div class="empty"><h2>Tu próxima integración empieza aquí</h2><p>Crea una colección y agrega una petición o importa un JSON de Postman.</p>'+act('new-collection','Nueva colección','primary')+'</div>';
const tabs=['Params','Headers','Body','Auth','Variables'];let content='';
if(tab==='Params'||tab==='Headers')content=keyValues(r[tab==='Params'?'params':'headers'],tab.toLowerCase());
if(tab==='Body')content='<div class="inline"><span>Formato</span>'+select('bodyType',r.bodyType,[['none','Sin body'],['json','JSON'],['raw','Texto / XML'],['form','Form URL Encoded'],...(r.bodyType==='unsupported'?[['unsupported','No soportado']]:[])])+'</div>'+(r.bodyType==='none'?'<p class="muted">Esta petición no tiene cuerpo.</p>':area('body',r.body,r.bodyType==='form'?'[{"key":"name","value":"{{name}}"}]':'{"key":"{{variable}}"}'));
if(tab==='Auth'){const a=r.auth||{type:'none'};content='<div class="auth">'+select('auth.type',a.type,[['none','Sin autenticación'],['bearer','Bearer Token'],['basic','Basic Auth'],['apikey','API Key'],...(a.type==='unsupported'?[['unsupported','No soportado']]:[])])+(a.type==='bearer'?field('Token',a.token,'auth.token','password'):a.type==='basic'?field('Usuario',a.username,'auth.username')+field('Contraseña',a.password,'auth.password','password'):a.type==='apikey'?field('Nombre',a.key,'auth.key')+field('Valor',a.value,'auth.value','password')+select('auth.in',a.in||'header',[['header','Header'],['query','Query']]):'')+'<p class="muted">Recomendado: referencia una variable secreta del entorno. Las credenciales escritas directamente en la petición se guardan localmente.</p></div>';}
if(tab==='Variables')content=keyValues(current().collection.variables,'collectionVars');
let rr=response? response.error?'<div class="error">'+e(response.error)+'</div>':'<div class="response-status"><b class="'+(response.status<400?'ok':'bad')+'">'+response.status+' '+e(response.statusText)+'</b><span>'+response.duration+' ms</span><span>'+response.size+' B</span></div><div class="tabs">'+['Body','Headers','Raw'].map(t=>act('response-tab',t,responseTab===t?'active':'','data-id="'+t+'"')).join('')+'</div><pre>'+e(responseTab==='Headers'?JSON.stringify(response.headers,null,2):responseTab==='Raw'?response.raw:typeof response.body==='string'?response.body:JSON.stringify(response.body,null,2))+'</pre>':'<div class="empty small">Ejecuta una petición para ver su respuesta.</div>';
return '<div class="workspace"><div class="work-title"><div><div class="eyebrow">'+e(current().collection.name)+'</div><input class="title-input" data-field="name" value="'+e(r.name)+'"></div>'+(returnFlow?act('return-flow','← Volver al flow','outline'):'')+act('delete-request','Eliminar','ghost')+'</div><div class="urlbar">'+select('method',r.method,['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].map(x=>[x,x]))+'<input data-field="url" value="'+e(r.url)+'" placeholder="https://api.example.com/resource">'+act(busy?'cancel':'send',busy?'Cancelar':'Enviar ↗','primary')+'</div><div class="tabs">'+tabs.map(t=>act('tab',t,tab===t?'active':'','data-id="'+t+'"')).join('')+'</div><section class="config">'+content+'</section><section class="response"><div class="section-head">Respuesta</div>'+rr+'</section></div>';}
function envView(){const x=envEdit==='globals'?{name:'Variables globales',variables:model.globals}:model.environments.find(x=>x.id===envEdit);if(!x)return '<div class="empty"><h2>Entornos</h2>'+act('new-env','Crear entorno','primary')+'</div>';return '<div class="workspace"><div class="work-title"><h2>'+e(x.name)+'</h2>'+'<div class="inline">'+act('export-env','↓ Exportar entorno','outline')+(envEdit==='globals'?'':act('delete-env','Eliminar','ghost'))+'</div>'+'</div><p class="muted">'+(desktop?'Los secretos se guardan cifrados en este equipo, fuera del workspace.':'Los secretos no se guardan al cerrar el navegador.')+' Usa {{nombre}} o {{env.nombre}} en tus peticiones.</p>'+keyValues(x.variables,'envVars',true)+'</div>';}
const requestFor=id=>findRequest(model.collections,id)?.request;
const portsFor=n=>blockPorts(n,requestFor(n.properties.requestId));
function visiblePorts(f,n){
 const ports=portsFor(n);if(n.type!=='request'||expandedRequests.has(n.id))return ports;
 const primary=new Set(['done','success','fail','response','body','status']);
 return {...ports,outputs:ports.outputs.filter(p=>primary.has(p.id)||f.edges.some(e=>e.from===n.id&&e.port===p.id))};
}
const types=Object.fromEntries(Object.entries(registry).map(([k,v])=>[k,v.label]));
function propertyValue(n,p){return n.properties[p.key]??p.initial;}
function inputSources(n){
 const options=[['','Vincular origen…'],['{{input}}','Start · entrada completa'],['{{flow}}','Variables · contexto completo'],['{{iteration.item}}','For Each · elemento'],['{{iteration.index}}','For Each · índice']];
 function add(ref,label){if(!options.some(([v])=>v===ref))options.push([ref,label]);}
 function fields(value,path,label,depth=0){if(!value||typeof value!=='object'||depth>=3)return;for(const k of Object.keys(value).slice(0,30)){if(k.includes('.')||k.includes('{')||k.includes('}'))continue;const p=path+'.'+k;add('{{'+p+'}}',label+' · '+k);fields(value[k],p,label+' · '+k,depth+1);}}
 try{fields(JSON.parse(flowInput),'input','Start');}catch{}
 for(const v of env()?.variables||[])if(v.key)add('{{env.'+v.key+'}}','Environment · '+v.key);
 for(const v of model.globals||[])if(v.key)add('{{global.'+v.key+'}}','Global · '+v.key);
 for(const previous of upstreamNodes(flow(),n.id)){
  const ref='blocks.'+previous.id;add('{{'+ref+'}}',previous.name+' · resultado completo');
  if(previous.type==='request')for(const k of ['body','status','headers','raw','duration'])add('{{'+ref+'.'+k+'}}',previous.name+' · '+k);
  if(previous.type==='variables'){try{const parsed=JSON.parse(previous.properties.expression||'{}');if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))for(const key of Object.keys(parsed))add('{{flow.'+key+'}}','Variable · '+key);}catch{}}
  const recent=flowResults.findLast(r=>r.id===previous.id&&r.state==='done');if(recent)fields(recent.result,ref,previous.name);
 }
 return options;
}
const sourceNames=Object.fromEntries(sourceTypes.map(t=>[t,({getVariable:'Get Variable',getConfiguration:'Get Configuration',getEnvironment:'Get Environment',datetime:'Date & Time',bool:'Bool'}[t]||t[0].toUpperCase()+t.slice(1))]));
function sourceControl(source,key,allowLegacy=false){
 const type=source?.type||'legacy',choices=[...(allowLegacy?[['legacy',key.startsWith('source.request.')?'Usar entorno / colección / global':'Referencia / JSON']]:[]),...sourceTypes.map(t=>[t,sourceNames[t]])];
 let detail='';
 if(source){
 if(source.type==='select'){
 detail=field('Ruta (vacía = dato completo)',source.path||'',key+'.path');
 const [,group,index]=key.split('.'),n=node(),port=group==='binding'?'input:'+n.properties.inputs?.[Number(index)]?.name:group==='request'?'var:'+decodeURIComponent(index):'value',edge=flow().edges.find(x=>x.kind==='data'&&x.to===n.id&&x.toPort===port),recent=edge&&flowResults.findLast(r=>r.id===edge.from&&r.state==='done');
 if(recent){const output=recent.details?.outputs;let value=output&&Object.hasOwn(output,edge.port)?output[edge.port]:undefined;try{if(edge.path)value=selectPath(value,edge.path);}catch{value=undefined;}const options=[['','Dato completo'],...jsonPaths(value).map(p=>[p,p])];if(options.length>1)detail+=select(key+'.path',source.path||'',options);}
 }
 else if(['getVariable','getConfiguration','getEnvironment'].includes(type)){
 const options=type==='getVariable'?flow().nodes.filter(x=>x.type==='createVariable').map(x=>[x.id,x.properties.key]):type==='getConfiguration'?(flow().configurations||[]).map(x=>[x.key,x.key]):(env()?.variables||[]).map(x=>[x.key,x.key]);
 detail=select(key+'.key',source.key,[...(!options.some(([v])=>v===source.key)?[[source.key,source.key]]:[]),...options])+(type==='getVariable'?'<label><input type="checkbox" data-field="'+key+'.pinned" '+(source.pinned?'checked':'')+'> Fijar para iteraciones</label>':'');
 }else if(type==='bool')detail=select(key+'.value',String(source.value),[['true','True'],['false','False']]);
 else if(['list','record'].includes(type))detail=area(key+'.json',JSON.stringify(source,null,2));
 else if(!['null','now'].includes(type))detail=field('Valor',source.value,key+'.value',type==='number'?'number':type==='date'?'date':'text');
 }
 return '<div class="source-editor">'+select(key+'.type',type,choices)+detail+'</div>';
}
// Paths use JSON Pointer so keys with dots, slashes and arrays remain unambiguous.
function jsonPaths(value){const paths=[];const walk=(o,path='',depth=0)=>{if(o&&typeof o==='object'&&depth<7)for(const k of Object.keys(o).slice(0,60)){if(paths.length>=250)break;if(['__proto__','constructor','prototype'].includes(k))continue;const p=path+'/'+k.replace(/~/g,'~0').replace(/\//g,'~1');paths.push(p);walk(o[k],p,depth+1);}};walk(value);return paths;}
function outputExplorer(n,recent){
 const event=recent.findLast(r=>r.state==='done'&&r.details?.outputs),outputs=event?.details.outputs||{},available=Object.keys(outputs).filter(k=>outputs[k]!==undefined&&portsFor(n).outputs.some(p=>p.id===k&&p.kind==='data'));if(!available.length)return '';
 const port=outputSelection?.id===n.id&&available.includes(outputSelection.port)?outputSelection.port:available[0],value=outputs[port],paths=jsonPaths(value);
 return (event.details.inputs&&Object.keys(event.details.inputs).length?'<details class="advanced" data-advanced="input"><summary>Entradas recibidas</summary><pre class="node-result">'+e(JSON.stringify(event.details.inputs,null,2))+'</pre></details>':'')+'<details class="advanced output-explorer" data-advanced="output" open><summary>Explorar salida</summary>'+select('outputPreview',port,available.map(k=>[k,portsFor(n).outputs.find(p=>p.id===k)?.label||k]))+(event.details.signals?.length?'<small class="muted">'+e(event.details.signals.join(' · '))+'</small>':'')+'<pre class="node-result">'+e(JSON.stringify(value,null,2))+'</pre><label>Crear Select desde un campo</label>'+select('outputPath','',[['','Dato completo'],...paths.map(p=>[p,p])])+act('extract-output','+ Crear Select','outline','data-id="'+e(port)+'"')+'</details>';
}
function bindingsEditor(n,value){
 const sources=inputSources(n);
 return '<section class="bindings-editor"><div class="binding-title"><strong>Entradas vinculadas</strong>'+act('add-binding','+ Entrada','outline')+'</div><p class="muted">Elige un origen y asigna un nombre. Puedes editar la ruta o usar un literal JSON. En JavaScript usa el alias directamente o inputs.alias.</p>'+value.map((b,i)=>'<div class="binding-row"><div class="binding-title">'+field('Alias',b.name,'binding.name.'+i)+act('delete-binding','×','icon','data-index="'+i+'" title="Eliminar entrada"')+'</div>'+sourceControl(b.source,'source.binding.'+i,true)+(b.source?'':select('binding.source.'+i,sources.some(([v])=>v===b.expression)?b.expression:'',sources)+field('Referencia / JSON',b.expression,'binding.expression.'+i))+'</div>').join('')+'</section>';
}
function propertyEditor(n,p,prefix='node.'){
 const key=prefix+p.key,value=propertyValue(n,p);
 if(p.kind==='bindings')return bindingsEditor(n,value);
 if(n.type==='start'&&p.key==='parameters')return '<label>Entradas de Start</label>'+Object.entries(value).map(([k,v])=>'<div class="binding-row">'+field('Nombre',k,'startKey.'+encodeURIComponent(k))+field('Valor JSON',JSON.stringify(v),'startValue.'+encodeURIComponent(k))+act('remove-start-input','×','icon','data-id="'+e(k)+'"')+'</div>').join('')+act('add-start-input','+ Entrada','outline')+'<details><summary>JSON completo</summary>'+area(key,JSON.stringify(value,null,2))+'</details>';
 if(p.kind==='source')return sourceControl(value,'source.node');
 if(p.kind==='sources')return '<h3>Orígenes de variables</h3>'+portsFor(n).inputs.filter(p=>p.id.startsWith('var:')).map(p=>'<label>'+e(p.label)+'</label>'+sourceControl(value[p.id.slice(4)],'source.request.'+encodeURIComponent(p.id.slice(4)).replace(/\./g,'%2E'),true)).join('');
 if(p.key==='snapshotId'){const child=model.flows.find(f=>f.id===n.properties.flowId);return '<label>Versión</label>'+select(key,value,[['','Actual'],...(child?.snapshots||[]).map(s=>[s.id,s.name])]);}
 if(p.key==='flowId')return '<label>Subflow</label>'+select(key,value,[['','Seleccionar'],...model.flows.filter(f=>f.id!==flowId).map(f=>[f.id,f.name])]);
 if(n.type==='getVariable'&&p.key==='key')return '<label>Variable</label>'+select(key,value,[[value,value||'Seleccionar'],...flow().nodes.filter(x=>x.type==='createVariable').map(x=>[x.id,x.properties.key])]);
 if(p.kind==='request')return '<label>'+p.label+'</label>'+select(key,value,[['','Seleccionar'],...listRequests()]);
 if(p.kind==='select')return '<label>'+p.label+'</label>'+select(key,value,p.options);
 if(p.kind==='number')return field(p.label,value,key,'number');
 if(p.kind==='text')return field(p.label,value,key);
 return '<label>'+p.label+'</label>'+area(key,['object','array'].includes(p.kind)?JSON.stringify(value,null,2):value);
}
function reconcileRequestPorts(id){
 let removed=0;for(const f of model.flows)for(const n of f.nodes.filter(n=>n.type==='request'&&n.properties.requestId===id)){const allowed=new Set(portsFor(n).inputs.map(p=>p.id));for(const key of Object.keys(n.properties.sources||{}))if(!allowed.has('var:'+key)){delete n.properties.sources[key];removed++;}const before=f.edges.length;f.edges=f.edges.filter(e=>!(e.kind==='data'&&e.to===n.id&&!allowed.has(e.toPort)));removed+=before-f.edges.length;}
 if(removed)notice='Se quitaron conexiones u orígenes de variables que ya no existen en la petición';
}
function setBlockRequest(n,id){
 inlineSourcePort='';const f=flow();updateBlock(f,n.id,'requestId',id);
 const allowed=new Set(portsFor(n).inputs.map(p=>p.id));
 for(const key of Object.keys(n.properties.sources||{}))if(!allowed.has('var:'+key))delete n.properties.sources[key];
 const before=f.edges.length;f.edges=f.edges.filter(e=>!(e.kind==='data'&&e.to===n.id&&!allowed.has(e.toPort)));
 if(before!==f.edges.length)notice='Se quitaron conexiones a variables que ya no existen en la petición';
}
function requestInspector(f,n,links,selectors,recent){
 const found=findRequest(model.collections,n.properties.requestId),p={...defaults('request'),...n.properties},vars=portsFor(n).inputs.filter(x=>x.id.startsWith('var:'));
 return '<div class="request-inspector" data-request-node="'+e(n.id)+'"><h3>HTTP Request</h3>'+select('node.requestId',p.requestId,[['','Seleccionar petición'],...listRequests()])+(found?'<div class="request-summary"><span class="method '+e(found.request.method)+'">'+e(found.request.method)+'</span><span>'+e(found.request.name)+'</span></div>'+act('edit-flow-request','Abrir petición','outline','data-id="'+e(found.request.id)+'"'):'<p class="muted">Selecciona una petición de tus colecciones.</p>')+
 '<div class="request-trigger"><label>Activación</label>'+select('node.trigger',p.trigger,[['signal','Señal Send'],['data','Al recibir datos']])+(p.trigger==='data'?'<small class="muted">Si conectas Send, la señal tiene prioridad.</small>':'')+'</div><div class="request-variables"><h3>Variables <small>'+vars.length+'</small></h3>'+(vars.length?vars.map(port=>{const chip=sourceLabel(f,n,port);return '<div class="request-variable-row"><label>'+e(port.label)+'</label><button class="variable-origin '+e(chip?.kind||'unset')+'" data-action="edit-request-source" data-id="'+e(port.id)+'">'+e(chip?.label||'Usar entorno')+' <span>⌄</span></button>'+(inlineSourcePort===port.id?sourceControl(p.sources[port.id.slice(4)],'source.request.'+encodeURIComponent(port.id.slice(4)).replace(/\./g,'%2E'),true):'')+'</div>';}).join(''):'<p class="muted">Sin variables detectadas.</p>')+'</div>'+
 '<details class="advanced" data-advanced="settings"><summary>Configuración adicional</summary>'+field('Nombre del bloque',n.name,'node.name')+field('Timeout (ms)',p.timeout,'node.timeout','number')+'<label>Overrides JSON</label>'+area('node.overrides',JSON.stringify(p.overrides,null,2))+'</details><details class="advanced" data-advanced="connections"><summary>Conexiones</summary>'+selectors+links+'</details>'+
 outputExplorer(n,recent)+(recent.length&&!recent.some(r=>r.details?.outputs)?'<h3>Último resultado</h3><pre class="node-result">'+e(JSON.stringify(recent.at(-1).result,null,2))+'</pre>':'')+'<div class="request-inspector-actions">'+act('duplicate-node','Duplicar','outline')+act('delete-node','Eliminar bloque','ghost')+'</div></div>';
}
function inspectorView(f,n){
 if(!n)return '<p class="muted">Selecciona un bloque para configurarlo.</p>';
 const def=registry[n.type],props={...defaults(n.type),...n.properties},ports=portsFor(n);
 const links=f.edges.filter(e=>e.to===n.id||e.from===n.id).map(edge=>{
  const from=f.nodes.find(x=>x.id===edge.from),to=f.nodes.find(x=>x.id===edge.to);
  return '<div class="connection-row"><span class="wire-key '+edge.kind+'"></span><span>'+e(from.name+'.'+edge.port+' → '+to.name+'.'+edge.toPort)+'</span>'+act('remove-edge','×','icon','data-id="'+e(edge.id)+'" title="Desconectar"')+(edge.kind==='data'?'<label class="path-field">Ruta opcional'+field('',edge.path||'','edgepath.'+edge.id)+'</label>':'')+'</div>';
 }).join('');
 const inputSelectors=ports.inputs.filter(p=>p.kind==='data').map(p=>{
  const linked=f.edges.find(e=>e.kind==='data'&&e.to===n.id&&e.toPort===p.id),options=[['','Sin conexión']];
  for(const other of f.nodes.filter(x=>x.id!==n.id))for(const source of portsFor(other).outputs.filter(x=>x.kind==='data'&&(p.type==='any'||x.type==='any'||p.type===x.type)))options.push([JSON.stringify([other.id,source.id]),other.name+' · '+source.label]);
  return '<label>'+e(p.label)+'</label>'+select('datain.'+p.id,linked?JSON.stringify([linked.from,linked.port]):'',options);
 }).join('');
 const recent=flowResults.filter(x=>x.id===n.id);
 if(n.type==='request')return requestInspector(f,n,links,ports.outputs.filter(p=>p.kind==='execution').map(({id:port,label})=>'<label>'+e(label)+'</label>'+select('edge.'+port,'',[['','Añadir destino…'],...f.nodes.filter(x=>x.id!==n.id&&x.type!=='start').map(x=>[x.id,x.name])])).join('')+inputSelectors,recent);
 return '<h3>'+def.label+'</h3>'+field('Nombre único',n.name,'node.name')+'<small class="muted">ID: '+e(n.id)+'</small>'+def.properties.filter(p=>(!p.when||Object.entries(p.when).every(([k,v])=>props[k]===v))&&!(n.type==='evaluate'&&p.key==='expression'&&props.mode==='javascript')).map(p=>propertyEditor(n,p)).join('')+
 '<h3>Conexiones</h3>'+ports.outputs.filter(p=>p.kind==='execution').map(({id:port,label})=>'<label>'+e(label)+'</label>'+select('edge.'+port,'',[['','Añadir destino…'],...f.nodes.filter(x=>x.id!==n.id&&x.type!=='start').map(x=>[x.id,x.name])])).join('')+inputSelectors+links+outputExplorer(n,recent)+(recent.length&&!recent.some(r=>r.details?.outputs)?'<h3>Salida de la última ejecución</h3><pre class="node-result">'+e(JSON.stringify(recent.at(-1).result,null,2))+'</pre><small>'+recent.length+' evento(s)</small>':'')+(['start','done'].includes(n.type)?'':act('duplicate-node','Duplicar','outline')+act('delete-node','Eliminar bloque','ghost'));
}
function summarize(n){const p=n.properties;if(n.type==='request'){const r=findRequest(model.collections,p.requestId);return r?r.request.method+' '+r.request.url:'Sin petición';}if(n.type==='foreach')return p.items;if(n.type==='evaluate'&&p.mode==='javascript')return p.script;return p.expression||n.type;}
function edgesMarkup(f){return f.edges.map(edge=>{const g=edgeGeometry(f,edge,requestFor,visiblePorts),color=edge.kind==='data'?'#79a9f8':edge.port==='fail'||edge.port==='false'?'#d98b83':'#9ba9ba',chosen=selectedEdge===edge.id;return '<path class="wire-hit" data-wire="'+e(edge.id)+'" tabindex="0" role="button" aria-label="Seleccionar conexión" d="'+g.path+'" stroke="transparent" stroke-width="16" fill="none"/><path class="wire-line '+(chosen?'selected':'')+'" data-edge-id="'+e(edge.id)+'" d="'+g.path+'" stroke="'+(chosen?'#95c3ff':color)+'" stroke-width="'+(chosen?3:2)+'" '+(edge.kind==='data'?'stroke-dasharray="6 4"':'')+' fill="none" marker-end="url(#'+(edge.kind==='data'?'data-arrow':'arrow')+')"/>';}).join('');}
function removeEdge(id){
 const f=flow(),edge=f.edges.find(x=>x.id===id);if(!edge)return;
 checkpoint();disconnect(f,id);
 const n=f.nodes.find(x=>x.id===edge.to);
 if(edge.kind==='data'&&n.type==='request'&&edge.toPort.startsWith('var:')){const key=edge.toPort.slice(4),source=n.properties.sources?.[key];if(source?.type==='select'&&!source.source)delete n.properties.sources[key];}
 if(edge.kind==='data'&&edge.toPort.startsWith('input:')){const b=n.properties.inputs?.find(b=>'input:'+b.name===edge.toPort);if(b?.source?.type==='select'&&!b.source.source){delete b.source;b.expression??='null';}}
 selectedEdge=null;canvasMenu=null;
}
function openCanvasMenu(x,y,mode='blocks',id=null,source=null){
 const canvas=root.querySelector('.canvas'),rect=canvas?.getBoundingClientRect();if(!canvas||!rect||busy)return;
 canvasMenu={mode,id,source,x:Math.max(8,Math.min(x,window.innerWidth-320)),y:Math.max(8,Math.min(y,window.innerHeight-390)),at:{x:Math.max(0,(x-rect.left)/zoom),y:Math.max(0,(y-rect.top)/zoom)},query:''};
 render();root.querySelector('[data-field="canvasSearch"]')?.focus();
}
function canvasMenuMarkup(){
 if(!canvasMenu)return '';
 const m=canvasMenu,q=m.query.toLowerCase(),found=x=>x.toLowerCase().includes(q);
 let content='';
 if(m.mode==='wire')content=act('remove-edge','Desconectar cable','menu-item danger','data-id="'+e(m.id)+'"');
 else{
  content='<input class="canvas-search" data-field="canvasSearch" placeholder="'+(m.mode==='request'?'Buscar petición':'Buscar bloque o petición')+'" value="'+e(m.query)+'" autocomplete="off">';
  if(m.mode==='blocks')content+='<div class="menu-caption">Bloques</div>'+Object.entries(types).filter(([t,label])=>!['start','done'].includes(t)&&found(label)&&(!m.source||insertionPort(m.source,t))).map(([t,label])=>act('canvas-add-node','<span class="block-symbol type-'+t+'">'+(blockIcons[t]||'◆')+'</span>'+e(label),'menu-item','data-id="'+t+'"')).join('');
  content+='<div class="menu-caption">Peticiones guardadas</div>'+listRequests().filter(([id,label])=>found(label)&&(!m.source||insertionPort(m.source,'request',requestFor(id)))).map(([id,label])=>act(m.mode==='request'?'choose-request':'canvas-add-request','<span class="method '+e(requestFor(id).method)+'">'+e(requestFor(id).method)+'</span><span>'+e(label)+'</span>','menu-item','data-id="'+e(id)+'"')).join('');
  if(m.mode==='request')content+='<div class="menu-caption">Crear petición</div>'+model.collections.filter(c=>found(c.name)).map(c=>act('create-flow-request','+ '+e(c.name),'menu-item','data-id="'+e(c.id)+'"')).join('')+(!model.collections.length?act('create-flow-request','+ Nueva colección','menu-item','data-id="new"'):'');
 }
 return '<div class="canvas-menu" role="dialog" aria-label="Menú de diagrama" style="left:'+m.x+'px;top:'+m.y+'px"><div class="menu-heading"><strong>'+ (m.mode==='wire'?'Conexión':m.mode==='request'?'Seleccionar petición':m.source?'Conectar a un nuevo bloque':'Añadir bloque')+'</strong>'+act('close-canvas-menu','×','icon')+'</div><div class="menu-body">'+content+'</div></div>';
}

function sourceLabel(f,n,port){
 const linked=f.edges.find(x=>x.kind==='data'&&x.to===n.id&&x.toPort===port.id);
 if(linked){const source=f.nodes.find(x=>x.id===linked.from);return {label:(source?.name||'')+' · '+linked.port+(linked.path?'.'+linked.path:''),kind:'linked'};}
 if(n.type==='request'&&port.id.startsWith('var:')){
  const key=port.id.slice(4);const source=n.properties.sources?.[key];if(source)return {label:sourceNames[source.type]+(source.key?' · '+source.key:''),kind:'fallback'};const collection=findRequest(model.collections,n.properties.requestId)?.collection;
  const scopes=[['env','Environment',env()?.variables,'environment'],['collection','Collection',collection?.variables,'fallback'],['global','Global',model.globals,'fallback']];
  const explicit=scopes.find(([prefix])=>key.startsWith(prefix+'.'));
  if(/^(flow|input|blocks|iteration)(\.|$)/.test(key))return {label:'Contexto de ejecución',kind:'fallback'};
  for(const [prefix,label,values,kind] of explicit?[explicit]:scopes){
   const name=explicit?key.slice(prefix.length+1):key;
   const v=values?.find(x=>x.key===name&&x.enabled!==false&&!(x.secret&&!x.value));
   if(v)return {label:(v.secret?'🔒 ':'')+label,kind};
  }
  return {label:'Sin valor asignado',kind:'unset'};
 }
 if(['evaluate','merge','condition','switch','join','flow'].includes(n.type)&&port.id.startsWith('input:')){
  const b=n.properties.inputs?.find(x=>'input:'+x.name===port.id);if(b?.source)return {label:sourceNames[b.source.type]+(b.source.key?' · '+b.source.key:''),kind:'fallback'};if(b&&b.expression!=='null')return {label:'Expresión',kind:'fallback'};
 }
 return null;
}
function nodePreview(n){
 const p=n.properties;
 if(n.properties.source)return {text:n.properties.source.key||n.properties.source.path||JSON.stringify(n.properties.source.value??n.properties.source.items??n.properties.source.fields??''),label:sourceNames[n.properties.source.type]};
 if(n.type==='evaluate')return {text:p.mode==='javascript'?p.script||'':p.expression||'',label:p.mode==='javascript'?'JavaScript':'JSON'};
 if(n.type==='condition')return {text:p.expression||'',label:'Condición'};
 if(n.type==='foreach')return {text:p.items||'',label:'List'};
 if(n.type==='variables'||n.type==='output'||n.type==='merge')return {text:p.expression||'',label:n.type==='variables'?p.operation||'set':'JSON'};
 if(n.type==='getVariable')return {text:p.key||'',label:'Variable'};
 return null;
}
function nodeHeight(n){const p=visiblePorts(flow(),n);return PORT_TOP+Math.max(p.inputs.length+(['evaluate','merge','condition','switch','join','flow'].includes(n.type)?1:0),p.outputs.length,1)*PORT_HEIGHT+13+(nodePreview(n)?76:0)+(n.type==='request'?26:0);}
function canvasSize(f){return {width:Math.max(670,...f.nodes.map(x=>position(f,x.id).x+NODE_WIDTH+75)),height:Math.max(390,...f.nodes.map(x=>position(f,x.id).y+nodeHeight(x)+50))};}
function refreshEdges(f){const edges=root.querySelector('[data-edge-layer]'),canvas=root.querySelector('.canvas');if(edges)edges.innerHTML=edgesMarkup(f);if(canvas){const size=canvasSize(f);canvas.style.width=size.width+'px';canvas.style.height=size.height+'px';}}
function inlineSource(n){
 if(n.id!==nodeId||!inlineSourcePort)return '';
 const port=inlineSourcePort,bindingIndex=n.properties.inputs?.findIndex(x=>'input:'+x.name===port)??-1;
 let editor='';
 if(bindingIndex>=0){const b=n.properties.inputs[bindingIndex];editor=field('Alias',b.name,'binding.name.'+bindingIndex)+sourceControl(b.source,'source.binding.'+bindingIndex,true)+(b.source?'':field('Referencia / JSON',b.expression,'binding.expression.'+bindingIndex));}
 else if(port.startsWith('var:')){const key=port.slice(4);editor=sourceControl(n.properties.sources?.[key],'source.request.'+encodeURIComponent(key).replace(/\./g,'%2E'),true);}
 if(!editor)return '';
 return '<div class="inline-source-popover"><div class="binding-title"><strong>Origen de entrada</strong>'+act('close-source','×','icon')+'</div>'+editor+'</div>';
}
function nodeMarkup(f,n){
 const p=position(f,n.id),ports=visiblePorts(f,n),preview=nodePreview(n),r=n.type==='request'?findRequest(model.collections,n.properties.requestId):null,state=stepState[n.id]||'';
 const renderPort=(port,index,dir)=>{
  const connected=f.edges.some(edge=>dir==='inputs'?edge.to===n.id&&edge.toPort===port.id:edge.from===n.id&&edge.port===port.id);
  const source=dir==='inputs'&&port.kind==='data'&&port.id!=='input:+'?sourceLabel(f,n,port):null;
  return '<button class="flow-port '+port.kind+' '+dir+' port-'+e(port.id.split(':')[0])+(connected?' is-connected':'')+'" data-port="'+e(port.id)+'" data-kind="'+port.kind+'" data-direction="'+dir+'" data-owner="'+e(n.id)+'" title="'+e(port.label+' · '+port.type+(source?' · '+source.label:''))+'" style="top:'+(PORT_TOP+index*PORT_HEIGHT-PORT_HEIGHT/2)+'px"><span class="port-dot"></span><span class="port-content"><span class="port-label">'+e(port.label)+'</span>'+(source?'<span class="source-chip '+source.kind+'">'+e(source.label)+'</span>':'')+'</span></button>';
 };
 const subtitle=r?e(r.request.name+' · '+r.collection.name):n.type==='request'?'Seleccionar petición':e(types[n.type]);
 const hasOutput=flowResults.some(r=>r.id===n.id&&r.state==='done'&&ports.outputs.some(p=>p.kind==='data'&&r.details?.outputs?.[p.id]!==undefined));
 const stateLabel={running:'Ejecutando',done:'Completado',error:'Error',skipped:'Omitido'}[state];
 return '<div class="node node-type-'+e(n.type)+' '+(nodeId===n.id?'active ':'')+state+'" data-node="'+e(n.id)+'" style="left:'+p.x+'px;top:'+p.y+'px;height:'+nodeHeight(n)+'px"><div class="node-heading"><span class="block-symbol type-'+e(n.type)+'">'+(blockIcons[n.type]||'·')+'</span><div class="node-heading-text"><strong title="'+e(n.name)+'">'+e(n.name)+'</strong><small title="'+subtitle+'">'+subtitle+'</small></div>'+(r?'<span class="method '+e(r.request.method)+'">'+e(r.request.method)+'</span>':'')+(n.type==='request'?act('pick-request','⌄','request-picker','data-id="'+e(n.id)+'" title="Seleccionar petición" aria-label="Seleccionar petición"'):'')+(hasOutput?act('inspect-output','◉','inspect-output','data-id="'+e(n.id)+'" title="Explorar salida" aria-label="Explorar salida"'):'')+(stateLabel?'<span class="node-status" title="'+e(stateLabel)+'" aria-label="'+e(stateLabel)+'"></span>':'')+'</div>'+ports.inputs.map((p,i)=>renderPort(p,i,'inputs')).join('')+ports.outputs.map((p,i)=>renderPort(p,i,'outputs')).join('')+(['evaluate','merge','condition','switch','join','flow'].includes(n.type)?renderPort({id:'input:+',kind:'data',type:'any',label:'+ Entrada'},ports.inputs.length,'inputs'):'')+(preview?'<div class="node-preview"><small>'+e(preview.label)+'</small><pre>'+e(preview.text.slice(0,200))+'</pre></div>':'')+(n.type==='request'?act('toggle-request-ports',expandedRequests.has(n.id)?(settings.language==='en'?'− Fewer ports':'− Menos puertos'):(settings.language==='en'?'+ More ports':'+ Más puertos'),'extra-ports','data-id="'+e(n.id)+'"'):'')+inlineSource(n)+'</div>';
}
function insertionPort(source,type,request){
 const output=portsFor(flow().nodes.find(n=>n.id===source.owner)).outputs.find(p=>p.id===source.port&&p.kind===source.kind);
 if(!output)return null;
 const ports=blockPorts({type,properties:{...defaults(type),...(request?{requestId:request.id}:{})}},request).inputs;
 if(source.kind==='execution')return ports.find(p=>p.kind==='execution')?.id||null;
 if(['evaluate','merge','condition','switch','join','flow'].includes(type))return 'input:+';
 const available=ports.filter(p=>p.kind==='data'&&(output.type==='any'||p.type==='any'||p.type===output.type));
 // Request variables are selectable; never arbitrarily assign data to one of several.
 if(type==='request')return available.length===1?available[0].id:null;
 return available[0]?.id||null;
}
function linkOnCopy(copy,source,dest){
 let toPort=dest.port;
 if(source.kind!==dest.kind)throw Error('Conecta puertos del mismo tipo');
 if(toPort==='input:+'){
  const n=copy.nodes.find(n=>n.id===dest.owner),b=structuredClone(n.properties.inputs||[]);let i=1;while(b.some(x=>x.name==='value'+i))i++;b.push({name:'value'+i,expression:'null',source:{type:'select',path:''}});updateBlock(copy,n.id,'inputs',b);toPort='input:value'+i;
 }
 if(source.kind==='data'){const n=copy.nodes.find(x=>x.id===dest.owner);if(toPort.startsWith('input:')){const binding=n.properties.inputs?.find(x=>'input:'+x.name===toPort);if(binding&&!binding.source)binding.source={type:'select',path:''};else if(binding&&binding.source?.type!=='select')binding.source={type:'select',path:''};}if(toPort.startsWith('var:')){n.properties.sources??={};n.properties.sources[toPort.slice(4)]={type:'select',path:''};}}
 connectPorts(copy,{kind:source.kind,from:source.owner,port:source.port,to:dest.owner,toPort},requestFor);
 return toPort;
}
function wireConnect(source,dest){
 const f=flow(),copy=structuredClone(f);const toPort=linkOnCopy(copy,source,dest.dataset);
 checkpoint();f.nodes=copy.nodes;f.edges=copy.edges;nodeId=dest.dataset.owner;inlineSourcePort=toPort;flowSettings=false;save();
}
function insertConnected(type,request,at,source,path=''){
 const f=flow(),copy=structuredClone(f),n=addBlock(copy,type,request?.name);if(request)n.properties.requestId=request.id;
 copy.layout[n.id]=at;
 if(source){const port=insertionPort(source,type,request);if(!port)throw Error('No hay una entrada compatible');linkOnCopy(copy,source,{owner:n.id,port,kind:source.kind});if(type==='request'&&source.kind==='data')n.properties.trigger='data';}
 if(type==='select'&&path)n.properties.source={type:'select',path};
 checkpoint();f.nodes=copy.nodes;f.edges=copy.edges;f.layout=copy.layout;nodeId=n.id;canvasMenu=null;wiring=null;flowSettings=false;inlineSourcePort='';inspectorOpen=true;
}
function flowOptions(f){
 const rows=(values,prefix)=>values.map((v,i)=>'<div class="binding-row">'+field('Nombre',v.key,prefix+'.'+i+'.key')+select(prefix+'.'+i+'.type',v.secret?'secret':typeof v.value==='boolean'?'bool':typeof v.value==='number'?'number':'string',[['string','String'],['number','Number'],['bool','Bool'],['secret','Secret']])+(prefix==='flowconfig'?select(prefix+'.'+i+'.environmentKey',v.environmentKey||'',[['','Valor directo'],...(env()?.variables||[]).map(v=>[v.key,'Environment · '+v.key])]):'')+field('Valor',v.value,prefix+'.'+i+'.value',v.secret?'password':'text')+act('remove-flow-value','Eliminar','ghost','data-key="'+prefix+'" data-index="'+i+'"')+'</div>').join('');
 const scenario=(f.scenarios||[]).find(s=>s.id===scenarioId);const versions=(f.snapshots||[]).map(v=>'<div class="binding-row"><strong>'+e(v.name)+'</strong><small>'+e(v.at)+'</small>'+act('restore-snapshot','Restaurar','outline','data-id="'+e(v.id)+'"')+'</div>').join('');const history=(f.runHistory||[]).map(r=>'<div class="binding-row"><strong>'+e(r.status)+'</strong><small>'+e(r.at)+' · '+r.duration+' ms · '+r.events+' eventos</small></div>').join('');
 return '<div class="inspector"><h3>Configuraciones del Flow</h3>'+rows(f.configurations||[],'flowconfig')+act('add-flow-config','+ Configuración','outline')+'<h3>Escenarios</h3>'+select('scenarioId',scenarioId,[['','Entrada manual'],...(f.scenarios||[]).map(s=>[s.id,s.name])])+act('add-scenario','+ Escenario','outline')+(scenario?rows(scenario.variables,'scenarioValue')+act('add-scenario-value','+ Entrada','outline')+act('delete-scenario','Eliminar escenario','ghost'):'')+'<h3>Historial de ejecuciones</h3>'+(history||'<p class="muted">Sin ejecuciones</p>')+'<h3>Versiones del diagrama</h3>'+act('create-snapshot','+ Snapshot','outline')+(versions||'<p class="muted">Sin versiones</p>')+'</div>';
}
function flowView(){
 const f=flow();if(!f)return '<div class="empty"><h2>Automatiza tus integraciones</h2><p>Conecta peticiones y transforma sus resultados.</p>'+act('new-flow','Crear flow','primary')+'</div>';
 const n=node(),history=histories.get(f.id),paths=edgesMarkup(f);
 const sz=canvasSize(f);
 const canvas='<div class="canvas-frame"><div class="canvas-scroll"><div class="canvas" style="zoom:'+zoom+';width:'+sz.width+'px;height:'+sz.height+'px"><svg class="edges" width="100%" height="100%"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="#9ba9ba"/></marker><marker id="data-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="#6aa9f8"/></marker></defs><g data-edge-layer>'+paths+'</g><path data-wire-preview fill="none" stroke-width="2" stroke-dasharray="5 3"/></svg>'+f.nodes.map(a=>nodeMarkup(f,a)).join('')+'</div></div><div class="canvas-tools">'+act('open-canvas-menu','+ Bloque','tool-button add-block-tool')+act('zoom-out','−','tool-button','title="Alejar" aria-label="Alejar"')+'<span class="zoom-level">'+Math.round(zoom*100)+'%</span>'+act('zoom-in','+','tool-button','title="Acercar" aria-label="Acercar"')+act('zoom-fit','Ajustar','tool-button')+act('zoom-reset','100%','tool-button')+'</div></div>'+canvasMenuMarkup();
 const chosen=f.nodes.filter(n=>checkedBlocks.has(n.id)),sameType=chosen.length&&chosen.every(x=>x.type===chosen[0].type),possible=sameType?registry[chosen[0].type].properties:[],bulk=possible.find(p=>p.key===bulkKey);
 const rows=listRows(f).filter(r=>{const n=f.nodes.find(x=>x.id===r.id);return (!blockFilter||n.type===blockFilter)&&(!blockSearch||(n.name+' '+n.type+' '+JSON.stringify(n.properties)+' '+summarize(n)).toLowerCase().includes(blockSearch.toLowerCase()));});
 const list='<div class="block-list"><div class="list-tools"><input data-field="blockSearch" placeholder="Buscar bloques y propiedades" value="'+e(blockSearch)+'">'+select('blockFilter',blockFilter,[['','Todos los tipos'],...Object.entries(types)])+'</div>'+ (chosen.length?'<div class="bulk-tools"><span>'+chosen.length+' seleccionados</span>'+select('bulkKey',bulkKey,[['','Propiedad'],...possible.map(p=>[p.key,p.label])])+(bulk?'<input data-field="bulkValue" placeholder="Valor JSON / texto" value="'+e(bulkValue)+'">'+act('bulk-update','Aplicar','primary'):'')+'</div>':'')+rows.map(r=>{const b=f.nodes.find(n=>n.id===r.id);return '<div class="block-row '+(b.id===nodeId?'active':'')+'" style="margin-left:'+Math.min(r.depth,8)*17+'px">'+(r.reference?'':'<input type="checkbox" data-check="'+e(b.id)+'" '+(checkedBlocks.has(b.id)?'checked':'')+'>')+'<button class="block-select" data-action="select-node" data-id="'+e(b.id)+'"><small>'+e(r.branch?r.branch+' · ':'')+types[b.type]+(r.reference?' · referencia':'')+'</small><strong>'+e(b.name)+'</strong><span>'+e(summarize(b))+'</span></button>'+act('locate-node','↗','icon','data-id="'+e(b.id)+'" title="Ver en diagrama"')+'</div>';}).join('')+(rows.length?'':'<p class="muted">Sin coincidencias</p>')+'</div>';
 const runPanel='<section class="run-drawer"><div class="drawer-heading">'+act('toggle-results',(resultsOpen?'▾':'▸')+' Entrada y resultados','ghost')+'<span class="muted">'+(flowResults.length?flowResults.length+' eventos':'Sin ejecución')+'</span></div>'+(resultsOpen?'<div class="drawer-body"><div><label>Entrada JSON</label>'+area('flowInput',flowInput)+'</div><div><h3>Resultados</h3><pre>'+e(flowResults.map(x=>x.name+' · '+x.state+(x.result!==undefined?'\n'+JSON.stringify(x.result,null,2):'')).join('\n\n')||'Sin ejecución')+'</pre></div></div>':'')+'</section>';
 return '<div class="workspace flow-work"><div class="work-title"><div class="flow-title"><span class="eyebrow">Flows</span><input class="title-input" data-field="flow.name" value="'+e(f.name)+'"></div>'+select('scenarioId',scenarioId,[['','Entrada manual'],...(f.scenarios||[]).map(s=>[s.id,s.name])])+act(busy?'cancel':'run-flow',busy?'Cancelar':'▶ Ejecutar','primary')+'</div><div class="flow-toolbar">'+act('toggle-sidebar',sidebarOpen?'◧ Ocultar panel':'◧ Mostrar panel','ghost')+act('view-diagram','Diagrama',editorView==='diagram'?'active outline':'outline')+act('view-list','Lista',editorView==='list'?'active outline':'outline')+act('undo','↶','tool-button',history?.undo.length?'title="Deshacer"':'disabled title="Deshacer"')+act('redo','↷','tool-button',history?.redo.length?'title="Rehacer"':'disabled title="Rehacer"')+act('validate-flow','Validar','outline')+act('flow-settings','Configuraciones','outline')+act('export-flow','Exportar Flow','outline')+'<span class="toolbar-spacer"></span>'+act('toggle-inspector',inspectorOpen?'Ocultar propiedades':'Propiedades','ghost')+'</div><div class="flow-grid '+(!inspectorOpen?'inspector-hidden':'')+'">'+(editorView==='diagram'?canvas:list)+(inspectorOpen?(flowSettings?flowOptions(f):'<div class="inspector" data-node-id="'+e(n?.id||'')+'"><div class="inspector-kicker">Propiedades del bloque</div>'+inspectorView(f,n)+'</div>'):'')+'</div><div class="wire-legend"><span class="wire-key execution"></span>Ejecución <span class="wire-key data"></span>Datos <span class="legend-hint">Arrastra una salida para conectar o crear · Selecciona un cable para quitarlo</span></div>'+runPanel+'</div>';

}
function render(){const advancedNode=root.querySelector('.inspector')?.dataset.nodeId,advancedStates=new Map([...root.querySelectorAll('details[data-advanced]')].map(el=>[el.dataset.advanced,el.open]));const previousScroll=root.querySelector('.canvas-scroll'),scrollX=previousScroll?.scrollLeft||0,scrollY=previousScroll?.scrollTop||0;theme();if(desktop&&(settingsOpen||!workspace||page==='home')){
 root.innerHTML='<header><div class="brand"><span class="mark">N<span>×</span></span> NXFlow</div><div class="env-select"></div>'+act('settings','⚙ Configuración','ghost')+(workspace?act('back-workspace','Volver','outline'):'')+'</header><div class="welcome">'+(notice?'<div class="notice">'+e(notice)+'</div>':'')+(settingsOpen?'<h1>Ajustes globales</h1><div class="settings-card"><label>Idioma</label>'+select('settings.language',settings.language,[['es','Español'],['en','Inglés']])+'<label>Tema</label>'+select('settings.theme',settings.theme,[['dark','Oscuro'],['light','Claro'],['system','Sistema']])+'<p class="muted">Configuración independiente del workspace.</p>'+act('settings','Volver','outline')+'</div>':'<h1>Workspace</h1><p class="muted">Crea un workspace o abre uno existente. Tus recursos se guardarán como archivos JSON.</p><div class="welcome-actions">'+act('create-workspace','+ Nuevo workspace','primary')+act('open-workspace','Abrir workspace','outline')+(workspace?act('reload-workspace','Recargar archivos','outline')+act('close-workspace','Cerrar workspace','ghost'):'')+'</div><h3>Workspace recientes</h3>'+settings.recentWorkspaces.map(r=>'<button class="recent" data-action="recent-workspace" data-id="'+e(r.path)+'"><strong data-user-content>'+e(r.name)+'</strong><small>'+e(r.path)+'</small></button>').join(''))+'</div>';
 translate(root,settings.language);if(advancedNode&&root.querySelector('.inspector')?.dataset.nodeId===advancedNode)for(const details of root.querySelectorAll('details[data-advanced]'))if(advancedStates.has(details.dataset.advanced))details.open=advancedStates.get(details.dataset.advanced);return;
 }root.innerHTML='<header><div class="brand"><span class="mark">N<span>×</span></span> NXFlow</div><nav>'+[['requests','Peticiones'],['flows','Flows'],['environments','Environments']].map(([id,name])=>act('page',name,page===id?'active':'','data-id="'+id+'"')).join('')+'</nav><div class="env-select"><span class="dot"></span>'+select('activeEnv',model.activeEnv||'',[['','Sin entorno'],...model.environments.map(x=>[x.id,x.name])])+'</div>'+(desktop?act('workspace-home','⌂ '+e(workspace?.name||'Workspace'),'outline','title="'+e(workspace?.path||'')+'"')+act('settings','⚙ Configuración','ghost'):'')+'</header><main class="'+(page==='flows'&&!sidebarOpen?'sidebar-hidden':'')+'">'+(page==='flows'&&!sidebarOpen?'':side())+'<article class="'+(page==='flows'?'flow-article':'')+'">'+ (notice?'<div class="notice">'+e(notice)+act('dismiss','×','icon')+'</div>':'')+(page==='requests'?requestView():page==='environments'?envView():flowView())+'</article></main>';translate(root,settings.language);if(advancedNode&&root.querySelector('.inspector')?.dataset.nodeId===advancedNode)for(const details of root.querySelectorAll('details[data-advanced]'))if(advancedStates.has(details.dataset.advanced))details.open=advancedStates.get(details.dataset.advanced);const scroll=root.querySelector('.canvas-scroll');if(scroll){scroll.scrollLeft=scrollX;scroll.scrollTop=scrollY;} }
function pairsFor(k){return k==='envVars'?(envEdit==='globals'?model.globals:model.environments.find(x=>x.id===envEdit).variables):k==='collectionVars'?current().collection.variables:current().request[k];}
async function change(el){if(switching)return;const key=el.dataset.field;let val=el.value;if(el.dataset.check){el.checked?checkedBlocks.add(el.dataset.check):checkedBlocks.delete(el.dataset.check);render();return;}if(el.dataset.pair){const p=pairsFor(el.dataset.pair)[Number(el.dataset.index)];p[el.dataset.prop]=el.type==='checkbox'?el.checked:val;if(page==='requests'&&['headers','params'].includes(el.dataset.pair))reconcileRequestPorts(current()?.request.id);save();if(el.dataset.prop==='secret')render();return;}if(!key)return;
if(key.startsWith('startKey.')||key.startsWith('startValue.')){try{const f=flow(),n=node(),old=decodeURIComponent(key.slice(key.indexOf('.')+1)),p=structuredClone(n.properties.parameters||{});if(key.startsWith('startKey.')){if(!val||Object.hasOwn(p,val))throw Error('Nombre inválido o duplicado');const copy=structuredClone(f),c=copy.nodes.find(x=>x.id===n.id);c.properties.parameters=Object.fromEntries(Object.entries(p).map(([k,v])=>[k===old?val:k,v]));for(const edge of copy.edges)if(edge.from===n.id&&edge.port==='input:'+old)edge.port='input:'+val;for(const scenario of copy.scenarios||[])for(const item of scenario.variables)if(item.key===old)item.key=val;validateStructure(copy);checkpoint();f.nodes=copy.nodes;f.edges=copy.edges;f.scenarios=copy.scenarios;}else{p[old]=JSON.parse(val);checkpoint();updateBlock(f,n.id,'parameters',p);}save();render();}catch(error){notice=error.message;render();}return;}
if(key.startsWith('source.')){try{
 const [,group,...parts]=key.split('.'),prop=parts.pop(),n=node(),f=flow();
 const index=parts[0],name=decodeURIComponent(index||'');let target,source;
 if(group==='binding'){target=structuredClone(n.properties.inputs||[]);source=target[Number(index)].source;}
 else if(group==='request'){target=structuredClone(n.properties.sources||{});source=target[name];}
 else source=structuredClone(n.properties.source||defaults(n.type).source);
 if(prop==='type'){source=val==='legacy'?null:defaultSource(val);if(source&&['getVariable','getConfiguration','getEnvironment'].includes(source.type)){
 const list=source.type==='getVariable'?f.nodes.filter(x=>x.type==='createVariable').map(x=>x.id):source.type==='getConfiguration'?(f.configurations||[]).map(x=>x.key):(env()?.variables||[]).map(x=>x.key);source.key=list[0]||'variable';}}
 else if(prop==='json')source=JSON.parse(val);
 else {source={...source,[prop]:prop==='pinned'?el.checked:prop==='value'&&source.type==='number'?Number(val):prop==='value'&&source.type==='bool'?val==='true':val};}
 if(source)validateSource(source);
 const property=group==='binding'?'inputs':group==='request'?'sources':'source';
 if(group==='binding'){const b=target[Number(index)];if(source)b.source=source;else{delete b.source;b.expression??='null';}}
 else if(group==='request'){if(source)target[name]=source;else delete target[name];}
 else target=source;
 updateBlock(structuredClone(f),n.id,property,target);checkpoint();updateBlock(f,n.id,property,target);
 // A non-Select source acts as an inline constant/reference, so discard its old cable.
 if((!source||source.type!=='select')&&group!=='node'){const port=group==='binding'?'input:'+target[Number(index)].name:'var:'+name;f.edges=f.edges.filter(x=>!(x.kind==='data'&&x.to===n.id&&x.toPort===port));}
 save();render();
 }catch(error){notice=error.message;render();}return;}
 if(key.startsWith('binding.')){const [,part,index]=key.split('.');if(part==='source'&&!val)return;try{const n=node(),bindings=structuredClone(n.properties.inputs||[]);bindings[Number(index)][part==='name'?'name':'expression']=val;updateBlock(structuredClone(flow()),nodeId,'inputs',bindings);checkpoint();updateBlock(flow(),nodeId,'inputs',bindings);save();if(part==='source')render();}catch(error){notice=error.message;render();}return;}
if(key.startsWith('settings.')){try{settings=await desktop.updateSettings({[key.slice(9)]:val});}catch(error){notice=error.message;}render();return;}
if(['blockSearch','blockFilter','bulkKey','bulkValue'].includes(key)){if(key==='blockSearch')blockSearch=val;if(key==='blockFilter')blockFilter=val;if(key==='bulkKey')bulkKey=val;if(key==='bulkValue')bulkValue=val;if(key!=='bulkValue'&&key!=='blockSearch')render();return;}
if(key==='outputPreview'){outputSelection={id:nodeId,port:val};render();return;}
if(key==='outputPath')return;
if(key==='canvasSearch'){if(canvasMenu)canvasMenu.query=val;return;}
if(key==='paletteSearch'){paletteSearch=val;return;}
if(key==='scenarioId'){scenarioId=val;render();return;}
else if(key.startsWith('flowconfig.')||key.startsWith('scenarioValue.')){try{const [prefix,index,prop]=key.split('.'),f=flow(),list=prefix==='flowconfig'?f.configurations:f.scenarios.find(s=>s.id===scenarioId).variables,v=list[Number(index)];const next={...v};if(prop==='type'){next.secret=val==='secret';next.value=val==='bool'?false:val==='number'?0:'';}else if(prop==='value'){next.value=typeof v.value==='boolean'?val==='true':typeof v.value==='number'?Number(val):val;if(typeof next.value==='number'&&!Number.isFinite(next.value))throw Error('Número inválido');}else if(prop==='environmentKey'){if(val){next.environmentKey=val;next.value='';}else delete next.environmentKey;}else next[prop]=val;const copy=structuredClone(f),test=prefix==='flowconfig'?copy.configurations:copy.scenarios.find(s=>s.id===scenarioId).variables;test[Number(index)]=next;validateStructure(copy);checkpoint();list[Number(index)]=next;save();render();}catch(error){notice=error.message;render();}return;}
else if(key==='activeEnv')model.activeEnv=val||null;
else if(key==='flowInput'){flowInput=val;return;}
else if(key==='flow.name'){checkpoint();flow().name=val;}
else if(key.startsWith('edge.')){if(!val)return;try{checkpoint();connectPorts(flow(),{from:nodeId,port:key.slice(5),to:val});}catch(error){notice=error.message;render();return;}}
else if(key.startsWith('datain.')){try{const f=flow(),port=key.slice(7),previous=f.edges.find(e=>e.kind==='data'&&e.to===nodeId&&e.toPort===port);if(val){const [from,source]=JSON.parse(val);wireConnect({kind:'data',owner:from,port:source},{dataset:{owner:nodeId,port,kind:'data'}});}else if(previous)removeEdge(previous.id);}catch(error){notice=error.message;render();return;}}
else if(key.startsWith('edgepath.')){try{const f=flow(),edge=f.edges.find(e=>e.id===key.slice(9));const copy=structuredClone(f),candidate=copy.edges.find(e=>e.id===edge.id);if(val)candidate.path=val;else delete candidate.path;validateStructure(copy);checkpoint();f.edges=copy.edges;}catch(error){notice=error.message;render();return;}}
else if(key.startsWith('node.')){const prop=key.slice(5),p=registry[node().type].properties.find(p=>p.key===prop);try{if(['object','array','source','sources'].includes(p?.kind))val=JSON.parse(val);if(p?.kind==='number')val=Number(val);checkpoint();if(node().type==='request'&&prop==='requestId')setBlockRequest(node(),val);else updateBlock(flow(),nodeId,prop,val);if(node().type==='flow'&&['flowId','snapshotId'].includes(prop)){const n=node(),child=model.flows.find(f=>f.id===n.properties.flowId);if(prop==='flowId')n.properties.snapshotId='';if(child){const contract=flowContract(resolveFlowVersion(child,n.properties.snapshotId));const existing=n.properties.inputs||[];updateBlock(flow(),n.id,'inputs',[...new Set([...Object.keys(contract.parameters),...Object.keys(contract.types)])].map(name=>existing.find(b=>b.name===name)||{name,expression:JSON.stringify(contract.parameters[name]??null)}));updateBlock(flow(),n.id,'outputNames',contract.outputs);updateBlock(flow(),n.id,'configurations',(n.properties.configurations||[]).filter(b=>contract.configurations.includes(b.name)));}}if(node().type==='request'&&['requestId','overrides'].includes(prop)){const available=new Set(portsFor(node()).inputs.map(p=>p.id)),f=flow(),before=f.edges.length;for(const k of Object.keys(node().properties.sources||{}))if(!available.has('var:'+k))delete node().properties.sources[k];f.edges=f.edges.filter(e=>!(e.kind==='data'&&e.to===nodeId&&!available.has(e.toPort)));if(before!==f.edges.length)notice='Se quitaron conexiones a variables que ya no existen en la petición';}}catch(error){notice=error.message;render();return;}}
else{const r=current()?.request;if(!r)return;if(key.startsWith('auth.'))r.auth[key.slice(5)]=val;else r[key]=val;reconcileRequestPorts(r.id);}
save();if(el.tagName==='SELECT'||key.startsWith('edge.')||key.startsWith('node.')||key.startsWith('edgepath.')||key.startsWith('datain.'))render();}
root.addEventListener('change',ev=>change(ev.target));
root.addEventListener('input',ev=>{if(desktop&&ev.target.dataset.pair&&ev.target.dataset.prop==='value'&&ev.target.type==='password'){change(ev.target);return;}if(['blockSearch','paletteSearch','canvasSearch'].includes(ev.target.dataset.field)){const key=ev.target.dataset.field;if(key==='blockSearch')blockSearch=ev.target.value;else if(key==='canvasSearch'&&canvasMenu)canvasMenu.query=ev.target.value;else paletteSearch=ev.target.value;const pos=ev.target.selectionStart;render();const field=root.querySelector('[data-field='+key+']');field?.focus();field?.setSelectionRange?.(pos,pos);}});
async function execute(p,signal){if(desktop){const id=uid();const cancel=()=>desktop.cancel(id).catch(()=>{});if(signal?.aborted)throw Error('Ejecución cancelada');signal?.addEventListener('abort',cancel,{once:true});try{return await desktop.request(id,p);}finally{signal?.removeEventListener('abort',cancel);}}const r=await fetch('/api/request',{method:'POST',headers:{'Content-Type':'application/json','X-NXFlow':'local'},body:JSON.stringify(p),signal});const data=await r.json();if(!r.ok)throw Error(data.error||'Error HTTP');return data;}
async function scriptEvaluator(script,scope,signal){if(desktop)return desktop.evaluate(script,scope);const r=await fetch('/api/evaluate',{method:'POST',headers:{'Content-Type':'application/json','X-NXFlow':'local'},body:JSON.stringify({script,scope}),signal});const data=await r.json();if(!r.ok)throw Error(data.error);return data.result;}
function addFlow(){flowResults=[];stepState={};outputSelection=null;canvasMenu=null;selectedEdge=null;inlineSourcePort='';flowSettings=false;scenarioId='';const f=newFlow('Nuevo flow');model.flows.push(f);flowId=f.id;nodeId=f.start;page='flows';checkedBlocks.clear();}
root.addEventListener('click',async ev=>{const b=ev.target.closest('[data-action]');if(!b||switching)return;const a=b.dataset.action,id=b.dataset.id;notice='';if(canvasMenu&&!['close-canvas-menu','choose-request','create-flow-request','canvas-add-node','canvas-add-request','remove-edge','pick-request','open-canvas-menu'].includes(a))canvasMenu=null;try{
if(['create-workspace','open-workspace','recent-workspace','reload-workspace','close-workspace'].includes(a)){await workspaceAction(a,id);return;}
else if(a==='settings'){settingsOpen=!settingsOpen;render();return;}
else if(a==='workspace-home'){settings=await desktop.settings();page='home';render();return;}
else if(a==='back-workspace'){settingsOpen=false;page='requests';render();return;}
else if(a==='page'){page=id;response=null;canvasMenu=null;selectedEdge=null;returnFlow=null;}
else if(a==='new-collection'){const name=await ask('Nombre de la colección','Nueva colección');if(name){const c={id:uid(),name,variables:[],items:[request()]};model.collections.push(c);selected=c.items[0].id;page='requests';}}
else if(a==='new-request'){const r=request();model.collections.find(x=>x.id===id).items.push(r);selected=r.id;page='requests';response=null;}
else if(a==='open-request'){selected=id;response=null;tab='Body';}
else if(a==='delete-request'){if(model.flows.some(f=>[f.nodes,...(f.snapshots||[]).map(s=>s.graph.nodes)].some(nodes=>nodes.some(n=>n.properties?.requestId===selected))))throw Error('Petición referenciada por un flow');if(await confirmAction('¿Eliminar petición?')){const walk=items=>{const i=items.findIndex(x=>x.id===selected);if(i>=0){items.splice(i,1);return true;}return items.some(x=>x.items&&walk(x.items));};model.collections.some(c=>walk(c.items));selected=null;response=null;}}
else if(a==='new-env'){const name=await ask('Nombre del entorno','QA');if(name){const x={id:uid(),name,variables:[]};model.environments.push(x);envEdit=x.id;model.activeEnv=x.id;page='environments';}}
else if(a==='open-env')envEdit=id;
else if(a==='delete-env'){if(await confirmAction('¿Eliminar entorno?')){model.environments=model.environments.filter(x=>x.id!==envEdit);if(model.activeEnv===envEdit)model.activeEnv=null;envEdit=model.environments[0]?.id;}}
else if(a==='tab')tab=id;
else if(a==='response-tab')responseTab=id;
else if(a==='add-pair')pairsFor(b.dataset.key).push({key:'',value:'',enabled:true});
else if(a==='delete-pair'){pairsFor(b.dataset.key).splice(Number(b.dataset.index),1);if(page==='requests'&&['headers','params'].includes(b.dataset.key))reconcileRequestPorts(current()?.request.id);}
else if(a==='import'){document.querySelector('#import').click();return;}
else if(a==='export'||a==='export-env'){const includeSecrets=await chooseExport();if(includeSecrets===null)return;const x=envEdit==='globals'?{name:'Globals',variables:model.globals}:model.environments.find(e=>e.id===envEdit);const data=a==='export'?exportWorkspace(model,{includeSecrets}):exportEnvironment(x,{includeSecrets,globals:envEdit==='globals'});const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download=a==='export'?'nxflow-workspace.json':(x.name.replace(/[^a-zA-Z0-9_-]/g,'_')+'.postman_environment.json');link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notice=includeSecrets?'Exportación con secretos en texto plano':'Exportación sin valores secretos';}
else if(a==='remove-edge'){removeEdge(id);}
else if(a==='close-canvas-menu'){canvasMenu=null;render();return;}
else if(a==='open-canvas-menu'){const rect=root.querySelector('.canvas-scroll').getBoundingClientRect();openCanvasMenu(rect.left+24,rect.top+24);return;}
else if(a==='pick-request'){nodeId=id;flowSettings=false;inlineSourcePort='';const rect=b.getBoundingClientRect();openCanvasMenu(rect.left,rect.bottom,'request',id);return;}
else if(a==='choose-request'){const n=flow().nodes.find(n=>n.id===canvasMenu?.id);if(!n)return;checkpoint();setBlockRequest(n,id);canvasMenu=null;nodeId=n.id;}
else if(a==='create-flow-request'){const n=flow().nodes.find(n=>n.id===canvasMenu?.id);if(!n)return;let c=model.collections.find(c=>c.id===id);if(!c&&id==='new'){c={id:uid(),name:'Nueva colección',variables:[],items:[]};model.collections.push(c);}if(!c)return;const r=request();c.items.push(r);checkpoint();setBlockRequest(n,r.id);canvasMenu=null;returnFlow={flowId,nodeId:n.id};selected=r.id;page='requests';tab='Body';response=null;}
else if(a==='edit-flow-request'){returnFlow={flowId,nodeId};selected=id;page='requests';tab='Body';response=null;canvasMenu=null;}
else if(a==='return-flow'){flowId=returnFlow.flowId;nodeId=returnFlow.nodeId;returnFlow=null;page='flows';response=null;}
else if(a==='toggle-request-ports'){expandedRequests.has(id)?expandedRequests.delete(id):expandedRequests.add(id);render();return;}
else if(a==='edit-request-source'){inlineSourcePort=inlineSourcePort===id?'':id;render();return;}
else if(a==='canvas-add-node'||a==='canvas-add-request'){const m=canvasMenu;if(!m)return;const r=a==='canvas-add-request'?requestFor(id):null;insertConnected(r?'request':id,r,m.at,m.source);}
else if(a==='extract-output'){const n=node(),path=root.querySelector('[data-field="outputPath"]')?.value||'',p=position(flow(),n.id);insertConnected('select',null,{x:p.x+NODE_WIDTH+54,y:p.y},{owner:n.id,port:id,kind:'data'},path);}

else if(a==='add-binding'){const n=node(),bindings=structuredClone(n.properties.inputs||[]);let i=1;while(bindings.some(b=>b.name==='value'+i))i++;bindings.push({name:'value'+i,expression:'null'});checkpoint();updateBlock(flow(),nodeId,'inputs',bindings);}
else if(a==='delete-binding'){const n=node(),bindings=structuredClone(n.properties.inputs||[]);bindings.splice(Number(b.dataset.index),1);checkpoint();updateBlock(flow(),nodeId,'inputs',bindings);}

else if(a==='new-flow')addFlow();
else if(a==='open-flow'){canvasMenu=null;selectedEdge=null;inlineSourcePort='';flowSettings=false;scenarioId='';wiring=null;flowId=id;nodeId=flow().start;checkedBlocks.clear();stepState={};flowResults=[];}
else if(a==='add-start-input'){const f=flow(),n=node(),p=structuredClone(n.properties.parameters||{});let i=1;while(Object.hasOwn(p,'input'+i))i++;const name='input'+i;checkpoint();p[name]='';updateBlock(f,n.id,'parameters',p);if(!(f.scenarios||[]).length)f.scenarios=[{id:uid(),name:'Default',variables:Object.entries(p).map(([key,value])=>({key,value}))}];else for(const scenario of f.scenarios)if(!scenario.variables.some(x=>x.key===name))scenario.variables.push({key:name,value:''});}
else if(a==='remove-start-input'){checkpoint();const f=flow(),p=structuredClone(node().properties.parameters);delete p[id];updateBlock(f,nodeId,'parameters',p);for(const scenario of f.scenarios||[])scenario.variables=scenario.variables.filter(x=>x.key!==id);}
else if(a==='create-snapshot'){const name=await ask('Nombre de la versión','Versión '+((flow().snapshots||[]).length+1));if(!name)return;checkpoint();createFlowSnapshot(flow(),name);}
else if(a==='restore-snapshot'){if(!await confirmAction('¿Restaurar el diagrama? Se mantienen configuraciones y escenarios actuales.'))return;const copy=structuredClone(flow());restoreFlowSnapshot(copy,id);const result=validateFlow(copy,requestFor,requestFor);if(!result.valid)throw Error(result.errors.join(' · '));checkpoint();restoreFlowSnapshot(flow(),id);nodeId=flow().start;notice='Versión restaurada';}
else if(a==='close-source'){inlineSourcePort='';render();return;}
else if(a==='flow-settings'){inlineSourcePort='';flowSettings=!flowSettings;inspectorOpen=true;render();return;}
else if(a==='add-flow-config'||a==='add-scenario-value'){const f=flow(),list=a==='add-flow-config'?(f.configurations??=[]):f.scenarios.find(s=>s.id===scenarioId).variables;let i=1;while(list.some(v=>v.key==='value'+i))i++;checkpoint();list.push({key:'value'+i,value:'',secret:false});}
else if(a==='remove-flow-value'){checkpoint();const list=b.dataset.key==='flowconfig'?flow().configurations:flow().scenarios.find(s=>s.id===scenarioId).variables;list.splice(Number(b.dataset.index),1);}
else if(a==='add-scenario'){const name=await ask('Nombre del escenario','QA');if(!name)return;checkpoint();const scenario={id:uid(),name,variables:Object.entries(flow().nodes.find(x=>x.id===flow().start).properties.parameters||{}).map(([key,value])=>({key,value}))};(flow().scenarios??=[]).push(scenario);scenarioId=scenario.id;}
else if(a==='delete-scenario'){checkpoint();flow().scenarios=flow().scenarios.filter(s=>s.id!==scenarioId);scenarioId='';}
else if(a==='export-flow'){const options=await chooseFlowExport();if(!options)return;let data=exportFlowPackage(model,flowId,options);if(options.includeSecrets){const password=await ask('Contraseña del paquete (mínimo 12 caracteres)','',true);if(!password)return;data=await encryptFlowPackage(data,password);}const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download=flow().name.replace(/[^a-zA-Z0-9_-]/g,'_')+'.nxflow';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notice='Paquete exportado con dependencias';}
else if(a==='toggle-sidebar'){sidebarOpen=!sidebarOpen;render();return;}
else if(a==='toggle-inspector'){inspectorOpen=!inspectorOpen;render();return;}
else if(a==='toggle-results'){resultsOpen=!resultsOpen;render();return;}
else if(['zoom-in','zoom-out','zoom-reset','zoom-fit'].includes(a)){
 const viewport=root.querySelector('.canvas-scroll'),size=canvasSize(flow());
 zoom=a==='zoom-reset'?1:a==='zoom-fit'?Math.max(.25,Math.min(1,viewport.clientWidth/size.width,viewport.clientHeight/size.height)):Math.max(.25,Math.min(2,zoom+(a==='zoom-in'?.1:-.1)));
 render();if(a==='zoom-fit'||a==='zoom-reset'){const v=root.querySelector('.canvas-scroll');v.scrollLeft=0;v.scrollTop=0;}return;
}
else if(a==='view-diagram'){editorView='diagram';render();return;}
else if(a==='view-list'){canvasMenu=null;selectedEdge=null;editorView='list';render();return;}
else if(a==='inspect-output'){nodeId=id;flowSettings=false;inspectorOpen=true;render();const explorer=root.querySelector('.output-explorer');if(explorer){explorer.open=true;explorer.scrollIntoView?.({block:'nearest'});}return;}
else if(a==='select-node'){nodeId=id;flowSettings=false;inspectorOpen=true;render();return;}
else if(a==='locate-node'){nodeId=id;editorView='diagram';render();root.querySelector('[data-node="'+id+'"]')?.scrollIntoView?.({block:'nearest',inline:'nearest'});return;}
else if(a==='undo'||a==='redo'){canvasMenu=null;selectedEdge=null;restore(a);}
else if(a==='validate-flow'){const result=validateFlow(flow(),id=>!!requestFor(id),requestFor);if(result.valid){flowDependencies(model,flowId);notice='Flow válido';}else notice=result.errors.join(' · ');}
else if(a==='add-node'||a==='add-request-block'){checkpoint();const f=flow(),r=a==='add-request-block'?requestFor(id):null,n=addBlock(f,r?'request':id,r?.name,nodeId||f.start);if(r)n.properties.requestId=id;
 const p=position(f,n.id);let y=p.y;const others=f.nodes.filter(x=>x.id!==n.id);
 while(others.some(x=>{const q=position(f,x.id);return p.x<q.x+NODE_WIDTH+18&&p.x+NODE_WIDTH+18>q.x&&y<q.y+nodeHeight(x)+22&&y+nodeHeight(n)+22>q.y;}))y+=40;
 f.layout[n.id]={x:p.x,y};nodeId=n.id;flowSettings=false;inspectorOpen=true;}
else if(a==='duplicate-node'){checkpoint();const previous=node(),copy=addBlock(flow(),previous.type,previous.name+' copy');copy.properties=structuredClone(previous.properties);nodeId=copy.id;}
else if(a==='delete-node'){checkpoint();removeBlock(flow(),nodeId);checkedBlocks.delete(nodeId);nodeId=flow().start;}
else if(a==='bulk-update'){const f=flow(),nodes=f.nodes.filter(n=>checkedBlocks.has(n.id)),p=registry[nodes[0]?.type]?.properties.find(p=>p.key===bulkKey);if(!p||nodes.some(n=>n.type!==nodes[0].type))throw Error('Selecciona bloques del mismo tipo');let value=bulkValue;if(['object','array','number','bindings','source','sources'].includes(p.kind))value=JSON.parse(value);const copy=structuredClone(f);for(const n of nodes)updateBlock(copy,n.id,bulkKey,value);checkpoint();model.flows[model.flows.indexOf(f)]=copy;notice='Propiedades actualizadas';}
else if(a==='cancel'){controller?.abort();return;}
else if(a==='send'&&!busy){const r=current();busy=true;controller=new AbortController();render();try{response=await execute(prepare(r.request,contextFor({globals:model.globals,environment:env(),collection:r.collection})),controller.signal);}catch(err){response={error:err.message};}finally{busy=false;}}
else if(a==='run-flow'&&!busy){const f=structuredClone(flow()),started=Date.now(),startedAt=new Map();let status='Completed';busy=true;controller=new AbortController();stepState={};flowResults=[];resultsOpen=true;render();try{if(new Set(f.nodes.map(x=>x.name)).size!==f.nodes.length)throw Error('Los nombres de bloques deben ser únicos');await runFlow(f,{collections:structuredClone(model.collections),globals:structuredClone(model.globals),environment:structuredClone(env()),flows:structuredClone(model.flows),scenarioId:scenarioId||undefined,input:JSON.parse(flowInput),execute,evaluateScript:scriptEvaluator,signal:controller.signal,onStep:(n,state,result,iteration,details)=>{stepState[n.id]=state;if(state==='running')startedAt.set(n.id,Date.now());else flowResults.push({id:n.id,name:n.name,state,result,iteration:iteration?.index,details,duration:Date.now()-(startedAt.get(n.id)||Date.now())});render();}});}catch(err){status=controller.signal.aborted?'Cancelled':'Failed';notice=err.message;}finally{busy=false;const original=model.flows.find(x=>x.id===f.id);if(original){(original.runHistory??=[]).unshift({at:new Date(started).toISOString(),duration:Date.now()-started,status,events:flowResults.length});original.runHistory=original.runHistory.slice(0,30);}}}
}catch(err){notice=err.message;}save();render();});
document.querySelector('#import').addEventListener('change',async ev=>{const messages=[];for(const file of ev.target.files){try{let data=JSON.parse(await file.text());if(data.format==='nxflow-encrypted-package'){const password=await ask('Contraseña del paquete','',true);if(!password)continue;data=await decryptFlowPackage(data,password);}if(data.format==='nxflow-package'){const imported=importFlowPackage(model,data);model=imported.model;flowId=imported.rootFlowId;nodeId=flow().start;page='flows';scenarioId='';flowSettings=false;messages.push(file.name+': Flow y dependencias importados');continue;}if(data.nxflow===1){if(!Array.isArray(data.workspace?.collections)||!Array.isArray(data.workspace?.environments)||!Array.isArray(data.workspace?.flows)||!Array.isArray(data.workspace?.globals))throw Error('Workspace inválido');if(await confirmAction('¿Reemplazar workspace local?')){model=data.workspace;model.flows=model.flows.map(f=>validateStructure(normalizeFlow(f)));model.activeEnv??=null;selected=null;envEdit=model.environments[0]?.id;flowId=model.flows[0]?.id;nodeId=null;}continue;}const out=importPostman(data);if(out.kind==='collection'){model.collections.push(out.value);page='requests';selected=listRequests().at(-1)?.[0];}else if(out.kind==='environment'){model.environments.push(out.value);envEdit=out.value.id;model.activeEnv=out.value.id;page='environments';}else{model.globals.push(...out.value.variables);envEdit='globals';page='environments';}messages.push(file.name+': importado',...(out.warnings||[]));}catch(err){messages.push(file.name+': '+err.message);}}notice=messages.join(' · ');ev.target.value='';save();render();});
root.addEventListener('pointerdown',ev=>{
 const port=ev.target.closest('[data-port]');if(!port||busy||switching)return;
 if(port.dataset.direction!=='outputs')return;
 ev.preventDefault();ev.stopPropagation();const source={...port.dataset},f=flow();wiring=source;dragging=true;
 const sourceType=portsFor(f.nodes.find(n=>n.id===source.owner)).outputs.find(p=>p.id===source.port)?.type;
 for(const target of root.querySelectorAll('[data-direction=inputs]')){const type=portsFor(f.nodes.find(n=>n.id===target.dataset.owner)).inputs.find(p=>p.id===target.dataset.port)?.type||'any';if(target.dataset.kind===source.kind&&target.dataset.owner!==source.owner&&(sourceType==='any'||type==='any'||sourceType===type))target.classList.add('compatible');}const canvas=root.querySelector('.canvas'),preview=root.querySelector('[data-wire-preview]');
 const from=portPoint(f,source.owner,source.port,'outputs',requestFor,visiblePorts),startX=ev.clientX,startY=ev.clientY;let moved=false;
 const move=e=>{if(Math.abs(e.clientX-startX)+Math.abs(e.clientY-startY)>5)moved=true;const rect=canvas.getBoundingClientRect(),x=(e.clientX-rect.left)/zoom,y=(e.clientY-rect.top)/zoom;preview.setAttribute('stroke',source.kind==='data'?'#6aa9f8':'#9ba9ba');preview.setAttribute('d','M '+from.x+' '+from.y+' C '+(from.x+60)+' '+from.y+', '+(x-60)+' '+y+', '+x+' '+y);};
 const cleanup=()=>{document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',up);document.removeEventListener('pointercancel',cancel);dragging=false;preview.removeAttribute('d');for(const target of root.querySelectorAll('.compatible'))target.classList.remove('compatible');};
 const cancel=()=>{cleanup();wiring=null;};
 const up=e=>{const dest=(document.elementFromPoint?.(e.clientX,e.clientY)||e.target)?.closest?.('[data-port]');cleanup();if(dest?.dataset.direction==='inputs'){try{wireConnect(source,dest);notice='Conexión creada';}catch(err){notice=err.message;}wiring=null;render();}else if(moved&&(document.elementFromPoint?.(e.clientX,e.clientY)||e.target)?.closest?.('.canvas-scroll')&&!(document.elementFromPoint?.(e.clientX,e.clientY)||e.target)?.closest?.('[data-node],.canvas-menu,[data-wire]')){wiring=null;openCanvasMenu(e.clientX,e.clientY,'blocks',null,source);}else if(moved){wiring=null;notice='Selecciona una entrada compatible o arrastra una conexión';render();}};
 document.addEventListener('pointermove',move);document.addEventListener('pointerup',up);document.addEventListener('pointercancel',cancel);
});
root.addEventListener('click',ev=>{const port=ev.target.closest('[data-port]');if(!port||busy)return;if(port.dataset.direction==='outputs'){wiring={...port.dataset};return;}if(wiring){try{wireConnect(wiring,port);notice='Conexión creada';}catch(err){notice=err.message;}wiring=null;render();}else{nodeId=port.dataset.owner;flowSettings=false;inspectorOpen=true;inlineSourcePort=port.dataset.port;
 if(inlineSourcePort==='input:+'){const n=node(),bindings=structuredClone(n.properties.inputs||[]);let i=1;while(bindings.some(b=>b.name==='value'+i))i++;const name='value'+i;bindings.push({name,expression:'null'});checkpoint();updateBlock(flow(),n.id,'inputs',bindings);inlineSourcePort='input:'+name;save();}render();}});
root.addEventListener('contextmenu',ev=>{const wire=ev.target.closest('[data-wire]');if(wire){ev.preventDefault();selectedEdge=wire.dataset.wire;openCanvasMenu(ev.clientX,ev.clientY,'wire',selectedEdge);return;}if(ev.target.closest('.canvas-scroll')&&!ev.target.closest('[data-node],.canvas-menu')){ev.preventDefault();selectedEdge=null;openCanvasMenu(ev.clientX,ev.clientY);}});
root.addEventListener('click',ev=>{const wire=ev.target.closest('[data-wire]');if(wire&&!busy){selectedEdge=wire.dataset.wire;openCanvasMenu(ev.clientX,ev.clientY,'wire',selectedEdge);}else if(ev.target.closest('.canvas-scroll')&&!ev.target.closest('[data-node],.canvas-menu,[data-action]')&&!canvasMenu&&!dragging&&ev.detail===0){selectedEdge=null;openCanvasMenu(ev.clientX,ev.clientY);}else if(canvasMenu&&!ev.target.closest('.canvas-menu,.canvas-scroll,[data-action]')){canvasMenu=null;render();}});
document.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&(wiring||canvasMenu||selectedEdge)){wiring=null;canvasMenu=null;selectedEdge=null;render();}if(['Delete','Backspace'].includes(ev.key)&&selectedEdge&&!busy&&!ev.target.closest?.('input,textarea,select,[contenteditable]')){ev.preventDefault();removeEdge(selectedEdge);save();render();}if(['Enter',' '].includes(ev.key)&&ev.target.matches?.('[data-wire]')){ev.preventDefault();const rect=ev.target.getBoundingClientRect();selectedEdge=ev.target.dataset.wire;openCanvasMenu(rect.left,rect.top,'wire',selectedEdge);}});

root.addEventListener('pointerdown',ev=>{
 const viewport=ev.target.closest('.canvas-scroll');if(!viewport||ev.target.closest('[data-node],[data-wire],.canvas-menu')||ev.button!==0||busy)return;
 ev.preventDefault();const x=ev.clientX,y=ev.clientY,sx=viewport.scrollLeft,sy=viewport.scrollTop;dragging=true;viewport.classList.add('panning');
 try{viewport.setPointerCapture?.(ev.pointerId);}catch{}
 let moved=false;const move=m=>{if(Math.abs(m.clientX-x)+Math.abs(m.clientY-y)>5)moved=true;if(moved){canvasMenu=null;root.querySelector('.canvas-menu')?.remove();viewport.scrollLeft=sx+x-m.clientX;viewport.scrollTop=sy+y-m.clientY;}};
 const end=event=>{dragging=false;viewport.classList.remove('panning');viewport.removeEventListener('pointermove',move);viewport.removeEventListener('pointerup',end);viewport.removeEventListener('pointercancel',end);if(!moved&&event.type!=='pointercancel'){selectedEdge=null;wiring=null;openCanvasMenu(x,y);}};
 viewport.addEventListener('pointermove',move);viewport.addEventListener('pointerup',end);viewport.addEventListener('pointercancel',end);
});
root.addEventListener('pointerdown',ev=>{const el=ev.target.closest('[data-node]');if(!el||ev.button!==0||busy||ev.target.closest('[data-port],.inline-source-popover,[data-action],input,select,textarea'))return;const f=flow(),n=f.nodes.find(x=>x.id===el.dataset.node);nodeId=n.id;inlineSourcePort='';flowSettings=false;const x=ev.clientX,y=ev.clientY,p=position(f,n.id),ox=p.x,oy=p.y;let moved=false;dragging=true;try{el.setPointerCapture?.(ev.pointerId);}catch{}const move=m=>{if(!moved){checkpoint();moved=true;canvasMenu=null;selectedEdge=null;}const pos={x:Math.max(0,ox+(m.clientX-x)/zoom),y:Math.max(0,oy+(m.clientY-y)/zoom)};f.layout[n.id]=pos;el.style.left=pos.x+'px';el.style.top=pos.y+'px';refreshEdges(f);};const up=()=>{el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',up);el.removeEventListener('pointercancel',up);dragging=false;const scroll=root.querySelector('.canvas-scroll'),sx=scroll?.scrollLeft||0,sy=scroll?.scrollTop||0;save();render();const nextScroll=root.querySelector('.canvas-scroll');if(nextScroll){nextScroll.scrollLeft=sx;nextScroll.scrollTop=sy;}};el.addEventListener('pointermove',move);el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);});
async function boot(){
 if(desktop){try{settings=await desktop.settings();if(settings.activeWorkspace){const snapshot=await desktop.readWorkspace();if(snapshot)adopt(snapshot);}}catch(error){notice=error.message;}}
 render();
 if(desktop)setInterval(async()=>{if(!workspace||pending||blocked||switching||busy||dragging||document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;try{const r=await desktop.readWorkspace();if(r&&r.revision!==revision&&!pending&&!blocked&&!switching&&!busy&&!dragging&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)){adopt(r);notice=settings.language==='en'?'Workspace refreshed from disk.':'Workspace actualizado desde disco.';render();}}catch(error){if(!error.message.includes('busy')){notice=error.message;render();}}},2000);
}
window.addEventListener('beforeunload',event=>{if(desktop&&(pending||blocked)){event.preventDefault();event.returnValue='';}});
boot();


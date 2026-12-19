import {resolveFlowVersion,checkCall} from './flow-versions.js';
import {resolveSource,selectPath,configurationValues} from './data-sources.js';
import {normalizeFlow,validateFlow,defaults,inputExpression,execEdges,reachable,pureTypes,activatesOnData} from './flow-model.js';
export const uid = () => crypto.randomUUID();
export const request = (name='Nueva petición') => ({id:uid(),name,method:'GET',url:'',headers:[],params:[],auth:{type:'none'},body:'',bodyType:'none'});
export const pairs = values => (values||[]).map(v=>({key:v.key??v.name??'',value:v.value??'',enabled:!(v.disabled||v.enabled===false)}));
export const vars = values => Object.fromEntries((values||[]).filter(v=>v.enabled!==false&&v.key&&!(v.secret&&!v.value)).map(v=>[v.key,v.value]));
export function at(source,path){
  return path.split('.').reduce((o,k)=>o!=null&&Object.hasOwn(Object(o),k)&&!['__proto__','constructor','prototype'].includes(k)?o[k]:undefined,source);
}
export function resolve(value,context){
  if(Array.isArray(value))return value.map(v=>resolve(v,context));
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,resolve(v,context)]));
  if(typeof value!=='string')return value;
  const lookup=k=>{const v=Object.hasOwn(context,k)?context[k]:at(context,k);if(v===undefined)throw Error('Variable no definida: '+k);return v;};
  const exact=value.match(/^\{\{\s*([^{}]+?)\s*\}\}$/);
  if(exact)return lookup(exact[1]);
  return value.replace(/\{\{\s*([^{}]+?)\s*\}\}/g,(_,k)=>{const v=lookup(k);return typeof v==='object'?JSON.stringify(v):String(v);});
}
function authFrom(a){
  if(!a)return {type:'none'};
  const p=Object.fromEntries((a[a.type]||[]).map(x=>[x.key,x.value]));
  if(a.type==='bearer')return {type:'bearer',token:p.token||''};
  if(a.type==='basic')return {type:'basic',username:p.username||'',password:p.password||''};
  if(a.type==='apikey')return {type:'apikey',key:p.key||'',value:p.value||'',in:p.in||'header'};
  if(a.type==='noauth')return {type:'none'};
  return {type:'unsupported',original:a.type};
}
export function importPostman(data){
  if(!data||typeof data!=='object')throw Error('Archivo JSON inválido');
  if(Array.isArray(data.values)&&!data.info){
    return {kind:data._postman_variable_scope==='globals'?'globals':'environment',value:{id:uid(),name:data.name||'Entorno importado',variables:pairs(data.values).map((v,i)=>({...v,secret:data.values[i].type==='secret'}))}};
  }
  if(!data.info||!Array.isArray(data.item))throw Error('Formato Postman no reconocido');
  const warnings=[];
  const walk=(items,inherited)=>items.map(item=>{
    if(item.event?.length)warnings.push('Scripts no ejecutados: '+item.name);
    if(Array.isArray(item.item))return {id:uid(),name:item.name,items:walk(item.item,item.auth??inherited)};
    const r=typeof item.request==='string'?{url:item.request}:item.request||{};
    const u=r.url||'';
    let raw=typeof u==='string'?u:u.raw||'';
    if(typeof u==='object')for(const v of u.variable||[]){if(v.key&&v.value!==undefined)raw=raw.replaceAll(':'+v.key,String(v.value));}
    const a=authFrom(r.auth??inherited);
    if(a.type==='unsupported')warnings.push('Autenticación no soportada: '+item.name+' ('+a.original+')');
    let bodyType='none',body='';
    if(r.body&&!r.body.disabled){
      if(r.body.mode==='raw'){bodyType=r.body.options?.raw?.language==='json'?'json':'raw';body=r.body.raw||'';}
      else if(r.body.mode==='urlencoded'){bodyType='form';body=JSON.stringify(pairs(r.body.urlencoded).filter(x=>x.enabled).map(({key,value})=>({key,value})),null,2);}
      else {bodyType='unsupported';warnings.push('Body no soportado: '+item.name+' ('+r.body.mode+')');}
    }
    return {...request(item.name),method:r.method||'GET',url:typeof u==='object'&&u.query?.length?raw.split('?')[0]:raw,params:pairs(u.query),headers:pairs(r.header),auth:a,bodyType,body};
  });
  if(data.event?.length)warnings.push('Scripts de colección no ejecutados');
  return {kind:'collection',value:{id:uid(),name:data.info.name||'Colección importada',variables:pairs(data.variable),items:walk(data.item,data.auth)},warnings};
}
export function findRequest(collections,id){
  function walk(items,c){for(const item of items){if(item.id===id&&!item.items)return {request:item,collection:c};if(item.items){const found=walk(item.items,c);if(found)return found;}}}
  for(const c of collections){const found=walk(c.items,c);if(found)return found;}
}
export function contextFor({globals=[],environment,collection,input={},blocks={},locals={},iteration}={}){
  const g=vars(globals), c=vars(collection?.variables),e=vars(environment?.variables);
  return {...g,...c,...e,...locals,global:g,collection:c,env:e,input,blocks,flow:locals,iteration};
}
export function prepare(r,ctx){
  if(r.auth?.type==='unsupported'||r.bodyType==='unsupported')throw Error('Configuración importada no soportada; edítala antes de ejecutar.');
  const url=new URL(String(resolve(r.url,ctx)));if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('URL HTTP/HTTPS sin credenciales requerida');
  for(const p of r.params||[])if(p.enabled!==false&&p.key)url.searchParams.append(String(resolve(p.key,ctx)),String(resolve(p.value,ctx)));
  const headers=(r.headers||[]).filter(p=>p.enabled!==false&&p.key).map(p=>[String(resolve(p.key,ctx)),String(resolve(p.value,ctx))]);
  const set=(k,v)=>{const i=headers.findIndex(h=>h[0].toLowerCase()===k.toLowerCase());if(i>=0)headers.splice(i,1);headers.push([k,v]);};
  const a=r.auth||{};
  if(a.type==='bearer')set('Authorization','Bearer '+resolve(a.token||'',ctx));
  if(a.type==='basic'){const bytes=new TextEncoder().encode(resolve(a.username||'',ctx)+':'+resolve(a.password||'',ctx));set('Authorization','Basic '+btoa(Array.from(bytes,b=>String.fromCharCode(b)).join('')));}
  if(a.type==='apikey'){const k=String(resolve(a.key||'',ctx)),v=String(resolve(a.value||'',ctx));if(!k)throw Error('Nombre de API key requerido');if(a.in==='query')url.searchParams.set(k,v);else set(k,v);}
  let body;
  const method=String(resolve(r.method||'GET',ctx)).toUpperCase();
  if(!['GET','HEAD'].includes(method)&&r.bodyType!=='none'){
    if(r.bodyType==='json'){body=JSON.stringify(resolve(JSON.parse(r.body||'null'),ctx));if(!headers.some(h=>h[0].toLowerCase()==='content-type'))set('Content-Type','application/json');}
    else if(r.bodyType==='form'){body=new URLSearchParams(resolve(JSON.parse(r.body||'[]'),ctx).map(p=>[p.key,p.value])).toString();if(!headers.some(h=>h[0].toLowerCase()==='content-type'))set('Content-Type','application/x-www-form-urlencoded');}
    else body=String(resolve(r.body||'',ctx));
  }
  return {url:url.href,method,headers,body,timeout:r.timeout??30000};
}
export function evaluateCondition(value){
  if(typeof value==='boolean')return value;
  if(value&&typeof value==='object'){
    const {left,right,op}=value;
    switch(op){case 'eq':return left===right;case 'ne':return left!==right;case 'gt':return left>right;case 'gte':return left>=right;case 'lt':return left<right;case 'lte':return left<=right;case 'exists':return left!==null&&left!==undefined;}
  }
  throw Error('Condition requiere booleano o {left, op, right}');
}
export async function runFlow(raw,{collections=[],globals=[],environment,input={},execute,evaluateScript,onStep=()=>{},signal,flows=[],scenarioId,stack=[],configurationOverrides={},versionId=""}){
 const flow=normalizeFlow(resolveFlowVersion(raw,versionId)),requestFor=id=>findRequest(collections,id)?.request,validation=validateFlow(flow,id=>!!requestFor(id),requestFor);if(!validation.valid)throw Error(validation.errors.join('; '));
 if(stack.includes(flow.id)||stack.length>=20)throw Error('Recursive or too deep subflow: '+flow.name);
 if(!stack.length){const checked=new Set();function preflight(f,chain=[]){if(chain.includes(f.id)||chain.length>=20)throw Error('Recursive or too deep subflow: '+f.name);const identity=JSON.stringify([f.id,f.nodes,f.edges]);if(checked.has(identity))return;const v=validateFlow(f,id=>!!requestFor(id),requestFor);if(!v.valid)throw Error(f.name+': '+v.errors.join('; '));for(const n of f.nodes.filter(x=>x.type==='flow')){const child=flows.find(x=>x.id===n.properties.flowId);if(!child)throw Error('Missing subflow: '+n.properties.flowId);const selected=resolveFlowVersion(child,n.properties.snapshotId);checkCall(n,selected);preflight(selected,[...chain,f.id]);}checked.add(identity);}preflight(flow);}
 const scenario=scenarioId==null?null:(flow.scenarios||[]).find(s=>s.id===scenarioId||s.name===scenarioId);if(scenarioId!=null&&!scenario)throw Error('Unknown scenario: '+scenarioId);
 if(scenario)input={...vars(scenario.variables),...input};
 const configuration=Object.assign(configurationValues(flow,vars(environment?.variables),vars(globals)),configurationOverrides);
 const secretValues=[...globals,...(environment?.variables||[]),...collections.flatMap(c=>c.variables||[]),...(flow.configurations||[]),...(scenario?.variables||[]),...flows.flatMap(f=>f.configurations||[])].filter(v=>v.secret&&typeof v.value==='string'&&v.value).map(v=>v.value);
 const redact=value=>typeof value==='string'?secretValues.reduce((v,secret)=>v.split(secret).join('[REDACTED]'),value):Array.isArray(value)?value.map(redact):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[redact(k),redact(v)])):value;
 const notify=(n,state,result,iteration,details)=>onStep(n,state,redact(result),iteration,redact(details));
 const parameters=flow.nodes.find(n=>n.id===flow.start).properties.parameters||{};if(input&&typeof input==='object'&&!Array.isArray(input))input={...parameters,...input};
 const inputTypes=flow.nodes.find(n=>n.id===flow.start).properties.parameterTypes||{};
 for(const [key,spec] of Object.entries(inputTypes)){if(!Object.hasOwn(Object(input),key)){if(spec.required)throw Error('Missing required input: '+key);continue;}const value=input[key],type=value===null?'null':Array.isArray(value)?'array':typeof value;if(spec.type!=='any'&&type!==spec.type)throw Error('Invalid input type: '+key+' (expected '+spec.type+')');}
 const locals=Object.create(null),results=[];let steps=0;
 const check=()=>{if(signal?.aborted)throw Error('Ejecución cancelada');if(++steps>50000)throw Error('Flow step limit exceeded');};
 const rootBlocks=Object.create(null);
 const byId=new Map(flow.nodes.map(n=>[n.id,n]));
 const incoming=new Map(flow.nodes.map(n=>[n.id,[]])),outgoing=new Map(flow.nodes.map(n=>[n.id,[]])),triggered=new Set();
 for(const edge of flow.edges){outgoing.get(edge.from).push(edge);if(edge.kind==='data')incoming.get(edge.to).push(edge);else triggered.add(edge.to);}
 const nextExec=(id,port)=>outgoing.get(id).filter(e=>e.kind==='execution'&&(!port||e.port===port));
 const executed=new Set(),variableAliases=new Map();
 const writeVariable=(key,value)=>{locals[key]=value;const alias=variableAliases.get(key);if(alias)locals[alias]=value;};
 const deleteVariable=key=>{delete locals[key];const alias=variableAliases.get(key);if(alias)delete locals[alias];};
 const implicitlyActivated=n=>activatesOnData(n)&&!triggered.has(n.id);
 function sourceKeys(source){if(!source)return [];if(source.type==='getVariable')return [source.key];if(source.type==='select')return sourceKeys(source.source);if(source.type==='list')return source.items.flatMap(sourceKeys);if(source.type==='record')return Object.values(source.fields).flatMap(sourceKeys);return [];}
 function neededVariables(n){const p=n.properties;return [...(p.inputs||[]).flatMap(b=>sourceKeys(b.source)),...(p.configurations||[]).flatMap(b=>sourceKeys(b.source)),...Object.values(p.sources||{}).flatMap(sourceKeys),...sourceKeys(p.source),...(n.type==='getVariable'?[p.key]:[])];}

 // Precompute cross-scope dependencies so an activated loop does not begin
 // before independent upstream producers have emitted the data its body needs.
 const loopDependencies=new Map();
 for(const n of flow.nodes.filter(n=>['foreach','repeat','while'].includes(n.type))){
  const outside=reachable(flow,execEdges(flow,n.id,'done').map(e=>e.to)),inside=reachable(flow,execEdges(flow,n.id,'each').map(e=>e.to),outside);
  loopDependencies.set(n.id,flow.edges.filter(e=>e.kind==='data'&&inside.has(e.to)&&!inside.has(e.from)&&e.from!==n.id));
 }

 function portValue(edge,values){
  const outputs=values.get(edge.from);
  if(!outputs?.has(edge.port))return {ready:false};
  let value=outputs.get(edge.port);
  if(edge.path)try{value=selectPath(value,edge.path);}catch{throw Error('Missing value on connection: '+edge.path);}
  if(value===undefined)throw Error('Missing value on connection: '+byId.get(edge.from).name+'.'+edge.port+(edge.path?'.'+edge.path:''));
  return {ready:true,value:structuredClone(value)};
 }
 function outputPorts(n,result,namedOutputs={}){
  if(n.type==='flow')return new Map([['result',result],...Object.entries(namedOutputs).map(([k,v])=>['output:'+k,v])]);
  if(n.type==='start')return new Map([['input',result],...[...new Set([...Object.keys(n.properties.parameters||{}),...Object.keys(n.properties.parameterTypes||{})])].map(k=>['input:'+k,result?.[k]])]);
  if(n.type==='request')return new Map([['response',result],...['body','status','headers','raw','duration'].map(k=>[k,result?.[k]])]);
  if(['foreach','repeat','while'].includes(n.type))return new Map([['results',result]]);
  if(['variables','getVariable','createVariable'].includes(n.type))return new Map([['value',result]]);
  return new Map([['result',result]]);
 }
 async function scope(starts,blocks,values,iteration,stops=new Set(),initialSignal,pinned=structuredClone(locals)){
  const pending=new Map(starts.filter(n=>!stops.has(n)).map(n=>[n,initialSignal])),completed=new Set();let last,terminal,control;
  const signalTo=(nodeId,port,value)=>{for(const e of nextExec(nodeId,port))if(!stops.has(e.to)&&!completed.has(e.to)){
   // Multiple execution arrivals are OR triggers, never duplicate a block in a scope.
   pending.set(e.to,value);
  }};
  const makeContext=()=>({...contextFor({globals,environment,input,blocks,locals,iteration}),configuration});
  const sourceValue=(source,connected,ctx=makeContext())=>resolveSource(source,{ctx,connected,resolve,expression:inputExpression,pinned:iteration?pinned:undefined});
  // Only pure nodes without incoming execution signals may be evaluated on demand.
  function ensurePure(id,visiting=new Set()){
   if(values.has(id))return true;
   const n=byId.get(id);if(!pureTypes.has(n.type)||stops.has(id)||triggered.has(id)||nextExec(id).length)return false;
   if(visiting.has(id))throw Error('Circular data source');visiting.add(id);
   const data=Object.create(null);
   for(const edge of incoming.get(id)){if(!values.has(edge.from)&&!ensurePure(edge.from,visiting))return false;const v=portValue(edge,values);if(!v.ready)return false;data[edge.toPort]=v.value;}
   const p={...defaults(n.type),...n.properties};
   if(neededVariables(n).some(k=>!Object.hasOwn(locals,k)))return false;
   const result=n.type==='getVariable'?locals[p.key]:sourceValue(p.source,data.value);if(result===undefined)throw Error('Missing Select input');check();executed.add(id);values.set(id,outputPorts(n,result));blocks[id]=result;blocks[n.name]=result;results.push({id,name:n.name,type:n.type,result});notify(n,'done',result,iteration,{inputs:data,outputs:Object.fromEntries(values.get(id))});visiting.delete(id);return true;
  }
  while(pending.size){
   if(signal?.aborted)throw Error('Ejecución cancelada');
   let picked;
   for(const [id,previous] of pending){
    const n=byId.get(id);if(n.type==='done'&&pending.size>1)continue;
    const data=Object.create(null);let ready=true;
    if(neededVariables(n).some(k=>!Object.hasOwn(locals,k)&&flow.nodes.some(x=>x.type==='createVariable'&&(x.id===k||x.properties.key===k))))continue;
    for(const edge of incoming.get(id)){if(!values.has(edge.from))ensurePure(edge.from);const source=portValue(edge,values);if(!source.ready){ready=false;break;}data[edge.toPort]=source.value;}
    if(ready&&['foreach','repeat','while'].includes(n.type)){
     let items;try{items=n.type==='while'?[null]:n.type==='repeat'?Array.from({length:n.properties.count??1}):Object.hasOwn(data,'list')?data.list:resolve(JSON.parse(n.properties.items??defaults(n.type).items),contextFor({globals,environment,input,blocks,locals,iteration}));}catch{}
     if(!Array.isArray(items)||items.length>0)for(const edge of loopDependencies.get(id)||[]){if(!values.get(edge.from)?.has(edge.port)&&!ensurePure(edge.from)){ready=false;break;}}
    }
    if(ready){picked={id,n,previous,data};break;}
   }
   if(!picked)throw Error('Missing data dependencies for: '+[...pending.keys()].map(id=>byId.get(id).name).join(', '));
   const {id,n,previous,data}=picked,p={...defaults(n.type),...n.properties};pending.delete(id);completed.add(id);executed.add(id);check();let result,namedOutputs={},ports=['done'];
   notify(n,'running',undefined,iteration);
   try{
    const ctx=makeContext();
    const expression=(scope=ctx)=>resolve(JSON.parse(p.expression),scope);
    const linked=(key,fallback)=>Object.hasOwn(data,key)?data[key]:fallback();
    const bindings=(list=p.inputs||[],prefix='input:')=>Object.fromEntries(list.map(b=>{
     const has=Object.hasOwn(data,prefix+b.name),connected=data[prefix+b.name];
     if(b.source){if(b.source.type==='select'&&!b.source.source&&!has)throw Error('Missing Select connection: '+b.name);return [b.name,sourceValue(b.source,connected,ctx)];}
     return [b.name,has?connected:resolve(inputExpression(b.expression),ctx)];
    }));
    if(n.type==='start'){result=input&&typeof input==='object'&&!Array.isArray(input)?{...p.parameters,...input}:input;ports=['start'];}
    else if(n.type==='request'){
     const found=findRequest(collections,p.requestId),scoped={...contextFor({globals,environment,collection:found.collection,input,blocks,locals,iteration}),configuration};
     for(const [key,source] of Object.entries(p.sources||{})){const wired=Object.hasOwn(data,'var:'+key);if(source.type==='select'&&!source.source&&!wired)throw Error('Missing Select connection: '+key);Object.defineProperty(scoped,key,{value:sourceValue(source,data['var:'+key],scoped),enumerable:true,configurable:true,writable:true});}
     for(const [name,value] of Object.entries(data))if(name.startsWith('var:')&&!Object.hasOwn(p.sources||{},name.slice(4)))Object.defineProperty(scoped,name.slice(4),{value,enumerable:true,configurable:true,writable:true});
     const prepared=prepare({...found.request,...p.overrides,timeout:p.timeout},scoped);
     try{result=await execute(prepared,signal);}
     catch(error){if(signal?.aborted||!execEdges(flow,id,'fail').length)throw error;result={error:error.message,status:null,body:null,headers:{}};ports=['fail'];}
     if(ports[0]!=='fail')ports=['done',result.status>=200&&result.status<300?'success':'fail'];
    }else if(n.type==='evaluate'||n.type==='merge'){
     const inputs=bindings();const scoped={...ctx,inputs};
     try{if(n.type==='evaluate'&&p.mode==='javascript'){if(!evaluateScript)throw Error('JavaScript evaluator unavailable');result=await evaluateScript(p.script,scoped,signal);}else result=resolve(JSON.parse(p.expression),scoped);}
     catch(error){throw error;}
    }else if(n.type==='join'){result=bindings();}
    else if(n.type==='switch'){const scoped={...ctx,inputs:bindings()};const match=p.cases.find(c=>evaluateCondition(resolve(JSON.parse(c.expression),scoped)));result=previous??null;ports=[match?'case:'+match.id:'default'];}
    else if(n.type==='condition'){const scoped={...ctx,inputs:bindings()};result=evaluateCondition(Object.hasOwn(data,'condition')?data.condition:p.mode==='javascript'?await evaluateScript(p.script,scoped,signal):expression(scoped));ports=[result?'true':'false'];}
    else if(n.type==='createVariable'){result=linked('value',()=>sourceValue(p.source,undefined,ctx));if(!p.key||['__proto__','constructor','prototype'].includes(p.key))throw Error('Invalid variable name');variableAliases.set(p.key,n.id);variableAliases.set(n.id,p.key);writeVariable(p.key,structuredClone(result));}
    else if(pureTypes.has(n.type)&&n.type!=='getVariable'){result=sourceValue(p.source,data.value,ctx);if(result===undefined)throw Error('Missing Select input');}
    else if(n.type==='flow'){const child=flows.find(x=>x.id===p.flowId);if(!child)throw Error('Missing subflow: '+p.flowId);const selected=resolveFlowVersion(child,p.snapshotId);checkCall(n,selected);const events=await runFlow(child,{collections,globals,environment,input:bindings(),configurationOverrides:bindings(p.configurations,'config:'),versionId:p.snapshotId,execute,evaluateScript,signal,flows,stack:[...stack,flow.id]});result=events.findLast(x=>x.type==='done')?.result;for(const output of selected.nodes.filter(x=>x.type==='output'&&x.properties.outputName)){const event=events.findLast(x=>x.id===output.id);if(event)namedOutputs[output.properties.outputName]=event.result;}}
    else if(n.type==='delay'){await new Promise((resolve,reject)=>{const abort=()=>{clearTimeout(timer);reject(Error('Ejecución cancelada'));};const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve();},p.milliseconds);signal?.addEventListener('abort',abort,{once:true});});result=linked('value',()=>previous??null);}
    else if(n.type==='assert'){result=evaluateCondition(linked('value',expression));if(!result)throw Error('Assertion failed: '+n.name);}
    
    else if(n.type==='variables'){
     const value=linked('value',expression);if(p.operation==='delete'){if(!Array.isArray(value)||value.some(x=>typeof x!=='string'))throw Error('Delete requires an array of names');for(const k of value)deleteVariable(k);result=value;}
     else{if(!value||Array.isArray(value)||typeof value!=='object')throw Error('Variables requiere un objeto JSON');for(const [k,v] of Object.entries(value)){
      if(['__proto__','constructor','prototype'].includes(k))throw Error('Invalid variable name');
      if(p.operation==='append'){const previous=locals[k]??[];if(!Array.isArray(previous))throw Error('Append requires array');writeVariable(k,[...previous,...(Array.isArray(v)?v:[v])]);}
      else if(p.operation==='increment'){const previous=locals[k]??0;if(typeof v!=='number'||typeof previous!=='number')throw Error('Increment requires numbers');writeVariable(k,previous+v);}
      else writeVariable(k,v);
     }result=structuredClone(locals);}
    }else if(n.type==='getVariable'){if(!Object.hasOwn(locals,p.key))throw Error('Variable no definida: '+p.key);result=locals[p.key];}
    else if(['break','continue'].includes(n.type)){if(!iteration)throw Error('Loop control outside loop');control=n.type;result=previous??null;ports=[];}
    else if(['foreach','repeat','while'].includes(n.type)){
     const items=n.type==='while'?Array.from({length:p.maxItems},(_,i)=>i):n.type==='repeat'?Array.from({length:p.count},(_,i)=>i):linked('list',()=>resolve(JSON.parse(p.items),ctx));if(!Array.isArray(items))throw Error('For Each requires an array');if(items.length>p.maxItems)throw Error('For Each item limit exceeded');
     result=[];const after=execEdges(flow,id,'done').map(e=>e.to),boundary=new Set([...stops,...reachable(flow,after)]);boundary.add(flow.nodes.find(n=>n.type==='done').id);
     const loopPinned=structuredClone(locals);let stopped=false;for(const [index,item] of items.entries()){if(n.type==='while'&&!evaluateCondition(resolve(JSON.parse(p.expression),makeContext()))){stopped=true;break;}check();const iter={item,index,...(iteration?{parent:iteration}:{})};const scoped=Object.assign(Object.create(null),blocks),childValues=new Map(values);childValues.set(id,new Map([['item',item],['index',index]]));const child=await scope(execEdges(flow,id,'each').map(e=>e.to),scoped,childValues,iter,boundary,item,loopPinned);if(child.control==='break'){stopped=true;break;}if(child.control!=='continue')result.push(child.last??null);}if(n.type==='while'&&!stopped&&evaluateCondition(resolve(JSON.parse(p.expression),makeContext())))throw Error('While iteration limit exceeded');
    }else if(['output','display','log','collect'].includes(n.type))result=linked('value',()=>p.expression==='null'&&n.type!=='output'?previous??null:expression());
    else if(n.type==='done'){result=linked('result',()=>previous);ports=[];terminal=true;}
    else throw Error('Unsupported block '+n.type);
    if(signal?.aborted)throw Error('Ejecución cancelada');
    blocks[n.id]=result;if(n.name!==n.id&&!flow.nodes.some(x=>x.id===n.name))blocks[n.name]=result;
    values.set(id,outputPorts(n,result,namedOutputs));last=result;results.push({id:n.id,name:n.name,type:n.type,result,...(iteration?{iteration:iteration.index}:{})});notify(n,'done',result,iteration,{inputs:data,outputs:Object.fromEntries(values.get(id)),signals:ports});
    if(control)break;
    for(const port of ports)signalTo(id,port,result);
    for(const edge of outgoing.get(id).filter(e=>e.kind==='data'))if(!stops.has(edge.to)&&!completed.has(edge.to)&&implicitlyActivated(byId.get(edge.to)))pending.set(edge.to,result);
   }catch(e){notify(n,'error',e.message,iteration);if(signal?.aborted||!nextExec(id,'error').length)throw e;
    const failure={error:e.message};blocks[id]=failure;if(n.name!==n.id&&!byId.has(n.name))blocks[n.name]=failure;values.set(id,new Map([['errorDetails',failure]]));results.push({id,name:n.name,type:n.type,result:failure,...(iteration?{iteration:iteration.index}:{})});last=failure;signalTo(id,'error',failure);for(const edge of outgoing.get(id).filter(e=>e.kind==='data'&&e.port==='errorDetails'))if(!stops.has(edge.to)&&!completed.has(edge.to)&&implicitlyActivated(byId.get(edge.to)))pending.set(edge.to,failure);
   }
  }
  if(!iteration&&!terminal)throw Error('Flow ended without reaching Done');
  return {last,control};
 }
 try{await scope([flow.start],rootBlocks,new Map(),undefined);}catch(error){throw Error(redact(error.message));}
 for(const n of flow.nodes)if(!executed.has(n.id))notify(n,'skipped',undefined);
 return stack.length?results:results.map(redact);
}


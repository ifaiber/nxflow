import {migrateFlow,validateFlow,target,defaults,inputExpression} from './flow-model.js';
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
  const method=String(r.method||'GET').toUpperCase();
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
export async function runFlow(raw,{collections=[],globals=[],environment,input={},execute,evaluateScript,onStep=()=>{},signal}){
 const flow=migrateFlow(raw),validation=validateFlow(flow,id=>!!findRequest(collections,id));if(!validation.valid)throw Error(validation.errors.join('; '));
 const locals=Object.create(null),results=[];let steps=0;
 const check=()=>{if(signal?.aborted)throw Error('Ejecución cancelada');if(++steps>50000)throw Error('Flow step limit exceeded');};
 const rootBlocks=Object.create(null);
 async function chain(start,blocks,iteration,stops=new Set()){
  let id=start,last;const visited=new Set();
  while(id&&!stops.has(id)){
   check();if(visited.has(id))throw Error('Ciclo no soportado');visited.add(id);
   const n=flow.nodes.find(x=>x.id===id),p={...defaults(n.type),...n.properties};let result,next=target(flow,id);
   onStep(n,'running',undefined,iteration);
   try{
    const ctx=contextFor({globals,environment,input,blocks,locals,iteration});
    const expression=()=>resolve(JSON.parse(p.expression),ctx);
    if(n.type==='start')result=input;
    else if(n.type==='request'){
     const found=findRequest(collections,p.requestId),scoped=contextFor({globals,environment,collection:found.collection,input,blocks,locals,iteration});
     result=await execute(prepare({...found.request,...p.overrides,timeout:p.timeout},scoped),signal);
    }else if(n.type==='evaluate'){
     const inputs=Object.fromEntries(p.inputs.map(b=>[b.name,resolve(inputExpression(b.expression),ctx)]));const scoped={...ctx,inputs};if(p.mode==='javascript'){if(!evaluateScript)throw Error('JavaScript evaluator unavailable');result=await evaluateScript(p.script,scoped,signal);}else result=resolve(JSON.parse(p.expression),scoped);
    }else if(n.type==='condition'){result=evaluateCondition(expression());next=target(flow,id,result?'true':'false');}
    else if(n.type==='variables'){
     const value=expression();if(p.operation==='delete'){if(!Array.isArray(value)||value.some(x=>typeof x!=='string'))throw Error('Delete requires an array of names');for(const k of value)delete locals[k];result=value;}
     else{if(!value||Array.isArray(value)||typeof value!=='object')throw Error('Variables requiere un objeto JSON');for(const [k,v] of Object.entries(value)){
      if(['__proto__','constructor','prototype'].includes(k))throw Error('Invalid variable name');
      if(p.operation==='append'){const previous=locals[k]??[];if(!Array.isArray(previous))throw Error('Append requires array');locals[k]=[...previous,...(Array.isArray(v)?v:[v])];}
      else if(p.operation==='increment'){const previous=locals[k]??0;if(typeof v!=='number'||typeof previous!=='number')throw Error('Increment requires numbers');locals[k]=previous+v;}
      else locals[k]=v;
     }result=structuredClone(locals);}
    }else if(n.type==='foreach'){
     const items=resolve(JSON.parse(p.items),ctx);if(!Array.isArray(items))throw Error('For Each requires an array');if(items.length>p.maxItems)throw Error('For Each item limit exceeded');
     result=[];const body=target(flow,id,'body'),boundary=new Set(stops);if(next)boundary.add(next);
     for(const [index,item] of items.entries()){check();const iter={item,index,...(iteration?{parent:iteration}:{})};const scoped=Object.assign(Object.create(null),blocks);const output=await chain(body,scoped,iter,boundary);result.push(output??null);}
    }else if(n.type==='output'||n.type==='merge')result=expression();
    else throw Error('Unsupported block '+n.type);
    blocks[n.id]=result;if(n.name!==n.id&&!flow.nodes.some(x=>x.id===n.name))blocks[n.name]=result;
    last=result;results.push({id:n.id,name:n.name,type:n.type,result,...(iteration?{iteration:iteration.index}:{})});onStep(n,'done',result,iteration);
   }catch(e){onStep(n,'error',e.message,iteration);throw e;}
   id=next;
  }
  return last;
 }
 await chain(flow.start,rootBlocks,undefined);return results;
}

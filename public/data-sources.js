// Shared, serializable input sources. No code evaluation in this resolver.
export const sourceTypes=['select','getVariable','getConfiguration','getEnvironment','string','number','bool','null','now','date','datetime','list','record','template','expression'];
const forbidden=new Set(['__proto__','constructor','prototype']);
const own=(o,k)=>o!=null&&Object.hasOwn(Object(o),k)&&!forbidden.has(k);
export function selectPath(value,path=''){
 if(!path)return value;
 // JSON Pointer plus dotted paths and numeric bracket notation.
 const parts=path.startsWith('/')?path.slice(1).split('/').map(x=>x.replace(/~1/g,'/').replace(/~0/g,'~')):path.replace(/\[(\d+)\]/g,'.$1').split('.');
 for(const k of parts){if(!own(value,k))throw Error('Missing Select path: '+path);value=value[k];}
 return value;
}
export function validateSource(s,depth=0){
 if(depth>20||!s||typeof s!=='object'||Array.isArray(s)||!sourceTypes.includes(s.type))throw Error('Invalid data source');
 const str=(v,label)=>{if(typeof v!=='string')throw Error('Invalid '+label);};
 switch(s.type){
 case 'select':str(s.path??'','Select path');if(s.source)validateSource(s.source,depth+1);break;
 case 'getVariable':case 'getConfiguration':case 'getEnvironment':str(s.key,'source key');if(!s.key||forbidden.has(s.key))throw Error('Invalid source key');break;
 case 'string':case 'template':case 'expression':str(s.value,'source value');break;
 case 'number':if(typeof s.value!=='number'||!Number.isFinite(s.value))throw Error('Invalid Number');break;
 case 'bool':if(typeof s.value!=='boolean')throw Error('Invalid Bool');break;
 case 'date':case 'datetime':str(s.value,'date');if(s.type==='date'&&!/^\d{4}-\d{2}-\d{2}$/.test(s.value))throw Error('Invalid Date');if(s.type==='datetime'&&!/(Z|[+-]\d{2}:\d{2})$/.test(s.value))throw Error('Date & Time requires timezone');{const d=new Date(s.value);if(!Number.isFinite(+d)||(s.type==='date'&&d.toISOString().slice(0,10)!==s.value))throw Error('Invalid date');}break;
 case 'list':if(!Array.isArray(s.items))throw Error('Invalid List');s.items.forEach(x=>validateSource(x,depth+1));break;
 case 'record':if(!s.fields||typeof s.fields!=='object'||Array.isArray(s.fields)||Object.keys(s.fields).some(k=>forbidden.has(k)))throw Error('Invalid Record');Object.values(s.fields).forEach(x=>validateSource(x,depth+1));break;
 }
 return s;
}
export function resolveSource(s,{ctx={},connected,resolve,expression,clock=Date.now,pinned}={}){
 validateSource(s);
 const read=(o,k)=>{if(!own(o,k))throw Error('Missing '+s.type+': '+k);return o[k];};
 switch(s.type){
 case 'select': return selectPath(s.source?resolveSource(s.source,{ctx,connected,resolve,expression,clock,pinned}):connected,s.path);
 case 'getVariable':return read(s.pinned&&pinned?pinned:ctx.flow,s.key);
 case 'getConfiguration':return read(ctx.configuration,s.key);
 case 'getEnvironment':return read(ctx.env,s.key);
 case 'null':return null;
 case 'now':return clock();
 case 'date':case 'datetime':return Date.parse(s.value);
 case 'list':return s.items.map(x=>resolveSource(x,{ctx,connected,resolve,expression,clock,pinned}));
 case 'record':return Object.fromEntries(Object.entries(s.fields).map(([k,v])=>[k,resolveSource(v,{ctx,connected,resolve,expression,clock,pinned})]));
 case 'template':return String(resolve(s.value,ctx));
 case 'expression':return resolve(expression(s.value),ctx);
 default:return s.value;
 }
}
export function defaultSource(type){
 switch(type){
 case 'select':return {type,path:''};
 case 'getVariable':case 'getConfiguration':case 'getEnvironment':return {type,key:'variable'};
 case 'number':return {type,value:0};
 case 'bool':return {type,value:false};
 case 'date':return {type,value:'2026-01-01'};
 case 'datetime':return {type,value:'2026-01-01T00:00:00Z'};
 case 'list':return {type,items:[]};
 case 'record':return {type,fields:{}};
 case 'null':case 'now':return {type};
 case 'expression':return {type,value:'null'};
 default:return {type,value:''};
 }
}
export function configurationValues(flow,env,globals){
 const out=Object.create(null);
 for(const v of flow.configurations||[]){if(v.enabled===false)continue;
  if(v.environmentKey){if(own(env,v.environmentKey))out[v.key]=env[v.environmentKey];}
  else if(v.globalKey){if(own(globals,v.globalKey))out[v.key]=globals[v.globalKey];}
  else if(!v.secret||v.value!==''&&v.value!=null)out[v.key]=v.value;
 }
 return out;
}
export function secretLists(m){return [m.globals,...m.environments.map(x=>x.variables),...m.collections.map(x=>x.variables),...m.flows.flatMap(f=>[f.configurations||[],...(f.scenarios||[]).map(s=>s.variables||[])])];}
export function redactMarked(model){const copy=structuredClone(model);for(const list of secretLists(copy))for(const v of list)if(v.secret)v.value='';return copy;}

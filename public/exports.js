// Export policy is separate from storage: only explicit opt-in includes live secrets.
export function exportWorkspace(model,{includeSecrets=false}={}){
 const clone=structuredClone(model);
 if(!includeSecrets)for(const list of [clone.globals,...clone.environments.map(x=>x.variables),...clone.collections.map(x=>x.variables)])for(const v of list)if(v.secret)v.value='';
 return {nxflow:1,workspace:clone};
}
export function exportEnvironment(environment,{includeSecrets=false,globals=false}={}){
 return {id:environment.id||'globals',name:environment.name,values:environment.variables.map(v=>({key:v.key,value:v.secret&&!includeSecrets?'':structuredClone(v.value),enabled:v.enabled!==false,type:v.secret?'secret':'default'})),_postman_variable_scope:globals?'globals':'environment'};
}

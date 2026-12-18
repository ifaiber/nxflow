import {validInputName} from '../public/flow-model.js';
import {getQuickJS} from 'quickjs-emscripten';
// Fresh WASM VM per evaluation; no host functions or module loader exposed.
export async function evaluateScript(script,scope,signal){
 if(typeof script!=='string'||script.length>100000)throw Error('Invalid JavaScript script');
 const aliases=Object.keys(scope.inputs||{});if(aliases.some(name=>!validInputName(name)))throw Error('Invalid input alias');
 const serialized=JSON.stringify(scope);if(serialized.length>2_000_000)throw Error('Evaluate context too large');
 if(signal?.aborted)throw Error('Ejecución cancelada');
 const QuickJS=await getQuickJS(),runtime=QuickJS.newRuntime();
 runtime.setMemoryLimit(32*1024*1024);runtime.setMaxStackSize(512*1024);
 const deadline=Date.now()+1000;runtime.setInterruptHandler(()=>Date.now()>deadline||!!signal?.aborted);
 const vm=runtime.newContext();
 try{
  const globals=vm.newString(serialized);vm.setProp(vm.global,'__nx_context',globals);globals.dispose();
  const source='(function(){const context=JSON.parse(__nx_context);const {input,blocks,flow,env,global,collection,configuration,iteration,inputs={}}=context;const value=(function('+aliases.join(',')+'){\n'+script+'\n}).apply(undefined,'+JSON.stringify(aliases)+'.map(name=>inputs[name]));if(value===undefined) return "null";return JSON.stringify(value);})()';
  const result=vm.evalCode(source,'evaluate.js');
  if(result.error){const error=vm.dump(result.error);result.error.dispose();throw Error(error?.message||String(error));}
  const json=vm.getString(result.value);result.value.dispose();if(json.length>2_000_000)throw Error('Evaluate result too large');
  return JSON.parse(json);
 }finally{vm.dispose();runtime.dispose();}
}


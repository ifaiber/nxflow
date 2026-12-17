// Executed in two separate Electron processes on Windows CI.
const {app,safeStorage}=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
app.whenReady().then(async()=>{
 const base=process.env.NXFLOW_VAULT_SMOKE_DIR;
 if(!base)throw Error('Missing smoke directory');
 process.env.NXFLOW_CONFIG_DIR=path.join(base,'config');
 const {createWorkspace,loadWorkspace}=await import('../../packages/workspace/index.js');
 const {createSecretVault,systemEncryption}=await import('../../apps/desktop/secrets.js');
 const vault=createSecretVault(systemEncryption(safeStorage));
 const dir=path.join(base,'workspace');
 const token='nxflow-native-test-credential';
 if(process.argv.includes('--vault-write')){
  const w=createWorkspace(dir,'Smoke',{activate:false});
  w.model.environments=[{id:'qa',name:'QA',variables:[{key:'token',secret:true,value:token}]}];
  await vault.save(w.path,w.revision,w.model);
  const file=path.join(base,'config','secrets');
  assert.equal(fs.readdirSync(file).length,1);
  assert.equal(fs.readFileSync(path.join(file,fs.readdirSync(file)[0])).includes(Buffer.from(token)),false);
 }else{
  const w=loadWorkspace(dir);
  assert.equal(w.model.environments[0].variables[0].value,'');
  const restored=await vault.hydrate(w);
  assert.equal(restored.model.environments[0].variables[0].value,token);
 }
 console.log('Native credential vault smoke passed');app.exit(0);
}).catch(error=>{console.error(error.message);app.exit(1);});

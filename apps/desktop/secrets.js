import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {configDir,loadWorkspace,saveWorkspace,validateModel} from '../../packages/workspace/index.js';

// Keep the encrypted vault outside the shareable workspace. Canonical workspace paths
// and resource scope/ID distinguish identical variable names in different environments.
const identity=dir=>createHash('sha256').update(process.platform==='win32'?dir.toLowerCase():dir).digest('hex');
function* slots(model){
 for(const [scope,id,variables] of [['global','',model.globals],...model.environments.map(x=>['env',x.id,x.variables]),...model.collections.map(x=>['collection',x.id,x.variables]),...model.flows.flatMap(f=>[['flow',f.id,f.configurations||[]],...(f.scenarios||[]).map(s=>['scenario',f.id+':'+s.id,s.variables||[]])])]){
  const seen=new Map();
  for(const v of variables){if(!v.secret)continue;const count=seen.get(v.key)||0;seen.set(v.key,count+1);yield [JSON.stringify([scope,id,v.key,count]),v];}
 }
}
export function systemEncryption(safeStorage,platform=process.platform){
 // On Linux the synchronous provider exposes its backend; explicitly refuse
 // the hardcoded-password fallback. Windows/macOS use the modern async API.
 return platform==='linux'?{
  available:async()=>safeStorage.isEncryptionAvailable()&&['gnome_libsecret','kwallet','kwallet5','kwallet6'].includes(safeStorage.getSelectedStorageBackend()),
  encrypt:async text=>safeStorage.encryptString(text),
  decrypt:async bytes=>safeStorage.decryptString(bytes)
 }:{
  available:()=>safeStorage.isAsyncEncryptionAvailable(),
  encrypt:text=>safeStorage.encryptStringAsync(text),
  decrypt:async bytes=>(await safeStorage.decryptStringAsync(bytes)).result
 };
}
export function createSecretVault(encryption,{directory=path.join(configDir(),'secrets')}={}){
 const file=dir=>path.join(directory,identity(dir)+'.vault');
 async function ensure(){if(!await encryption.available())throw Error('El almacén seguro del sistema no está disponible. No se guardaron secretos.');}
 function exists(dir){return fs.existsSync(file(dir));}
 async function read(dir){
  if(!exists(dir))return new Map();
  await ensure();
  try{
   const p=file(dir);if(!fs.lstatSync(p).isFile())throw Error('Invalid vault file');
   const decoded=JSON.parse(await encryption.decrypt(fs.readFileSync(p)));
   if(decoded.version!==1||decoded.workspace!==identity(dir)||!Array.isArray(decoded.entries)||decoded.entries.some(e=>!Array.isArray(e)||e.length!==2||typeof e[0]!=='string'))throw Error('Invalid vault');
   return new Map(decoded.entries);
  }catch{throw Error('No se pudo descifrar el almacén de secretos. No se sobrescribirá; verifica la cuenta del sistema y el archivo cifrado.');}
 }
 async function hydrate(snapshot){
  const entries=await read(snapshot.path),model=structuredClone(snapshot.model);
  for(const [key,v] of slots(model))if(entries.has(key))v.value=entries.get(key);
  return {...snapshot,model};
 }
 async function save(dir,revision,model){
  validateModel(model);
  const current=loadWorkspace(dir);
  if(current.revision!==revision)throw Error('Workspace changed on disk. Reload before saving; changes were not overwritten.');
  dir=current.path;
  // Verify existing data can be decrypted before allowing a replacement.
  const previous=await read(dir);
  const entries=[...slots(model)].filter(([,v])=>v.value!==''&&v.value!=null).map(([key,v])=>[key,v.value]);
  const unchanged=JSON.stringify([...previous])===JSON.stringify(entries);
  let tmp;
  try{
   if(!unchanged&&entries.length){
    await ensure();
    const bytes=await encryption.encrypt(JSON.stringify({version:1,workspace:identity(dir),entries}));
    if(!Buffer.isBuffer(bytes)||!bytes.length)throw Error('No se pudo cifrar el almacén de secretos.');
    fs.mkdirSync(directory,{recursive:true,mode:0o700});
    tmp=file(dir)+'.'+randomUUID()+'.tmp';
    fs.writeFileSync(tmp,bytes,{flag:'wx',mode:0o600});
   }
   // The workspace writer still validates the revision and scrubs all marked values.
   const saved=saveWorkspace(dir,revision,model);
   if(tmp)fs.renameSync(tmp,file(dir));
   else if(!unchanged&&!entries.length&&exists(dir))fs.unlinkSync(file(dir));
   return {...saved,model:structuredClone(model)};
  }finally{if(tmp&&fs.existsSync(tmp))fs.unlinkSync(tmp);}
 }
 return {hydrate,save};
}


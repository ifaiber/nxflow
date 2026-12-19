import {evaluateScript} from '../../src/evaluate.js';
import {app,BrowserWindow,dialog,ipcMain,safeStorage} from 'electron';
import {fileURLToPath} from 'node:url';
import {createServer,sendRequest} from '../../src/server.js';
import {getSettings,setSettings,createWorkspace,openWorkspace,loadWorkspace,closeWorkspace} from '../../packages/workspace/index.js';
import {createSecretVault,systemEncryption} from './secrets.js';
let server,window,origin,activePath,vault;
let workspaceQueue=Promise.resolve();
function serial(handler){return (...args)=>{const next=workspaceQueue.then(()=>handler(...args));workspaceQueue=next.catch(()=>{});return next;};}
const authorized=new Set(),controllers=new Map();
function handle(channel,handler){
 ipcMain.handle(channel,async(event,...args)=>{
  if(!window||event.sender!==window.webContents||event.senderFrame!==window.webContents.mainFrame||event.senderFrame.url!==origin+'/')throw Error('Unauthorized renderer');
  return handler(...args);
 });
}
function permitted(dir){if(!authorized.has(dir))throw Error('Select the folder or open a recent workspace first');}
function setup(){
 handle('settings:get',getSettings);
 handle('settings:set',setSettings);
 handle('workspace:choose',async()=>{const result=await dialog.showOpenDialog(window,{title:'NXFlow Workspace',properties:['openDirectory','createDirectory']});if(result.canceled||!result.filePaths[0])return null;const dir=result.filePaths[0];authorized.add(dir);return dir;});
 handle('workspace:create',serial(async(dir,name)=>{permitted(dir);const result=await vault.hydrate(createWorkspace(dir,name));activePath=result.path;authorized.add(activePath);return result;}));
 handle('workspace:open',serial(async dir=>{permitted(dir);const result=await vault.hydrate(loadWorkspace(dir));openWorkspace(dir);activePath=result.path;authorized.add(activePath);return result;}));
 handle('workspace:read',serial(()=>activePath?vault.hydrate(loadWorkspace(activePath)):null));
 handle('workspace:save',serial((revision,model)=>{if(!activePath)throw Error('No workspace selected');return vault.save(activePath,revision,model);}));
 handle('workspace:close',serial(()=>{activePath=null;return closeWorkspace();}));
 handle('request:run',async(id,data)=>{if(!activePath)throw Error('No workspace selected');if(typeof id!=='string'||controllers.has(id))throw Error('Invalid execution ID');const controller=new AbortController();controllers.set(id,controller);try{return await sendRequest(data,controller.signal);}finally{controllers.delete(id);}});
 handle('flow:evaluate',(script,scope)=>{if(!activePath)throw Error('No workspace selected');return evaluateScript(script,scope);});
 handle('request:cancel',id=>controllers.get(id)?.abort());
}
if(!app.requestSingleInstanceLock()){app.quit();}else{
 app.on('second-instance',()=>{if(window){if(window.isMinimized())window.restore();window.focus();}});
 app.whenReady().then(async()=>{
  vault=createSecretVault(systemEncryption(safeStorage));
  const settings=getSettings();for(const recent of settings.recentWorkspaces)authorized.add(recent.path);if(settings.activeWorkspace){authorized.add(settings.activeWorkspace);activePath=settings.activeWorkspace;}
  server=createServer({allowRequests:false});await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});origin='http://127.0.0.1:'+server.address().port;
  setup();
  const open=()=>{
   window=new BrowserWindow({width:1440,height:940,minWidth:860,minHeight:620,title:'NXFlow',backgroundColor:'#1b1f26',autoHideMenuBar:true,webPreferences:{preload:fileURLToPath(new URL('./preload.cjs',import.meta.url)),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true}});
   window.webContents.setWindowOpenHandler(()=>({action:'deny'}));window.webContents.on('will-navigate',(event,url)=>{if(url!==origin+'/')event.preventDefault();});
   window.webContents.session.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
   window.on('closed',()=>{window=null;});window.loadURL(origin+'/');
  };
  open();app.on('activate',()=>{if(!window)open();});
 }).catch(error=>{dialog.showErrorBox('NXFlow',error.message);app.quit();});
 app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});app.on('before-quit',()=>{for(const controller of controllers.values())controller.abort();server?.close();});
}


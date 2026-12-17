import {evaluateScript} from '../../src/evaluate.js';
import {app,BrowserWindow,dialog,ipcMain} from 'electron';
import {fileURLToPath} from 'node:url';
import {createServer,sendRequest} from '../../src/server.js';
import {getSettings,setSettings,createWorkspace,openWorkspace,loadWorkspace,saveWorkspace,closeWorkspace} from '../../packages/workspace/index.js';
let server,window,origin,activePath;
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
 handle('workspace:create',(dir,name)=>{permitted(dir);const result=createWorkspace(dir,name);activePath=result.path;authorized.add(activePath);return result;});
 handle('workspace:open',dir=>{permitted(dir);const result=openWorkspace(dir);activePath=result.path;authorized.add(activePath);return result;});
 handle('workspace:read',()=>activePath?loadWorkspace(activePath):null);
 handle('workspace:save',(revision,model)=>{if(!activePath)throw Error('No workspace selected');return saveWorkspace(activePath,revision,model);});
 handle('workspace:close',()=>{activePath=null;return closeWorkspace();});
 handle('request:run',async(id,data)=>{if(!activePath)throw Error('No workspace selected');if(typeof id!=='string'||controllers.has(id))throw Error('Invalid execution ID');const controller=new AbortController();controllers.set(id,controller);try{return await sendRequest(data,controller.signal);}finally{controllers.delete(id);}});
 handle('flow:evaluate',(script,scope)=>{if(!activePath)throw Error('No workspace selected');return evaluateScript(script,scope);});
 handle('request:cancel',id=>controllers.get(id)?.abort());
}
if(!app.requestSingleInstanceLock()){app.quit();}else{
 app.on('second-instance',()=>{if(window){if(window.isMinimized())window.restore();window.focus();}});
 app.whenReady().then(async()=>{
  const settings=getSettings();for(const recent of settings.recentWorkspaces)authorized.add(recent.path);if(settings.activeWorkspace){authorized.add(settings.activeWorkspace);activePath=settings.activeWorkspace;}
  server=createServer({allowRequests:false});await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});origin='http://127.0.0.1:'+server.address().port;
  setup();
  const open=()=>{
   window=new BrowserWindow({width:1440,height:940,minWidth:860,minHeight:620,title:'NXFlow',backgroundColor:'#0e151b',autoHideMenuBar:true,webPreferences:{preload:fileURLToPath(new URL('./preload.cjs',import.meta.url)),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true}});
   window.webContents.setWindowOpenHandler(()=>({action:'deny'}));window.webContents.on('will-navigate',(event,url)=>{if(url!==origin+'/')event.preventDefault();});
   window.webContents.session.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
   window.on('closed',()=>{window=null;});window.loadURL(origin+'/');
  };
  open();app.on('activate',()=>{if(!window)open();});
 }).catch(error=>{dialog.showErrorBox('NXFlow',error.message);app.quit();});
 app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});app.on('before-quit',()=>{for(const controller of controllers.values())controller.abort();server?.close();});
}

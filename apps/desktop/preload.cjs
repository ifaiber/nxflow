const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('nxflow',{
 settings:()=>ipcRenderer.invoke('settings:get'),
 updateSettings:patch=>ipcRenderer.invoke('settings:set',patch),
 chooseFolder:()=>ipcRenderer.invoke('workspace:choose'),
 createWorkspace:(dir,name)=>ipcRenderer.invoke('workspace:create',dir,name),
 openWorkspace:dir=>ipcRenderer.invoke('workspace:open',dir),
 readWorkspace:()=>ipcRenderer.invoke('workspace:read'),
 saveWorkspace:(revision,model)=>ipcRenderer.invoke('workspace:save',revision,model),
 closeWorkspace:()=>ipcRenderer.invoke('workspace:close'),
 evaluate:(script,scope)=>ipcRenderer.invoke('flow:evaluate',script,scope),
 request:(id,data)=>ipcRenderer.invoke('request:run',id,data),
 cancel:id=>ipcRenderer.invoke('request:cancel',id)
});

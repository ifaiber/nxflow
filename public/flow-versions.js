// Immutable graph snapshots; configurations/scenarios remain in their live stores
// and are never copied into graph snapshots.
import {validateStructure,normalizeFlow} from './flow-model.js';
export function createFlowSnapshot(flow,name){
 if(typeof name!=='string'||!name.trim())throw Error('Snapshot name required');
 const {start,nodes,edges,layout}=validateStructure(normalizeFlow(flow));
 const snapshot={id:crypto.randomUUID(),name:name.trim(),at:new Date().toISOString(),graph:{start,nodes,edges,layout}};
 (flow.snapshots??=[]).push(snapshot);return snapshot;
}
export function restoreFlowSnapshot(flow,id){
 const snapshot=(flow.snapshots||[]).find(x=>x.id===id);if(!snapshot)throw Error('Unknown snapshot');
 const graph=structuredClone(snapshot.graph);
 const candidate={...flow,...graph};validateStructure(candidate);
 Object.assign(flow,graph);return flow;
}

// Select a graph revision while keeping live settings (never snapshot secret values).
export function resolveFlowVersion(flow,id){
 if(!id)return flow;
 const snapshot=(flow.snapshots||[]).find(x=>x.id===id);if(!snapshot)throw Error('Unknown snapshot: '+id);
 const {start,nodes,edges,layout}=structuredClone(snapshot.graph);return {...flow,start,nodes,edges,layout};
}
export function flowContract(flow){
 const start=flow.nodes.find(n=>n.id===flow.start);return {parameters:start.properties.parameters||{},types:start.properties.parameterTypes||{},outputs:flow.nodes.filter(n=>n.type==='output'&&n.properties.outputName).map(n=>n.properties.outputName),configurations:(flow.configurations||[]).map(v=>v.key)};
}
export function checkCall(node,child){
 const contract=flowContract(child),p=node.properties;
 for(const key of p.outputNames||[])if(!contract.outputs.includes(key))throw Error('Unknown subflow output: '+key);
 for(const b of p.configurations||[])if(!contract.configurations.includes(b.name))throw Error('Unknown subflow configuration: '+b.name);
 for(const [key,type] of Object.entries(contract.types))if(type.required&&!Object.hasOwn(contract.parameters,key)&&!(p.inputs||[]).some(b=>b.name===key))throw Error('Missing required subflow input: '+key);
}

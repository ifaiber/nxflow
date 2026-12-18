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

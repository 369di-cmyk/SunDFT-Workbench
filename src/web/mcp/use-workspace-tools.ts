import {useLayoutEffect,useRef,useState} from 'react';
import {createAuxiliaryTools} from './auxiliary-tools';
import {useMcpBridge} from './bridge';
import {frameTools,type FrameAccess} from './frame-tools';
import {gridProcessingTools,type GridToolPresentation} from './grid-processing-tools';
import {inputTools,type InputToolsContext} from './input-tools';
import {modelTools,type ModelToolContext} from './model-tools';
import {resultTools,type ResultToolsContext} from './result-tools';
import {scienceTools,type ScienceToolsContext} from './science-tools';
import {workspaceTools,type CoreToolContext} from './workspace-tools';
import {checkToolArguments} from './tool-arguments';
import {vibrationTools} from './vibration-tools';
import type {McpPresentationOrigin,McTool} from './types';

interface Ports {
  ready:boolean;
  presentationOrigin?:()=>McpPresentationOrigin;
  core:Omit<CoreToolContext,'tools'>;
  frames:FrameAccess;
  input:InputToolsContext;
  model:ModelToolContext;
  results:ResultToolsContext;
  science:ScienceToolsContext;
  auxiliary:Parameters<typeof createAuxiliaryTools>[0];
  gridPresentation:GridToolPresentation;
}

/** A plan or frame handle belongs to the window. Its callbacks use the latest committed workspace. */
export function useWorkspaceTools(ports:Ports){
  const live=useRef(ports);
  useLayoutEffect(()=>{live.current=ports;});
  const [catalog]=useState(()=>{
    function current<K extends Exclude<keyof Ports,'ready'|'presentationOrigin'>>(key:K):Ports[K]{
      return new Proxy({} as Ports[K],{get:(_,field)=>Reflect.get(live.current[key],field)});
    }
    const inputs=inputTools(current('input'));
    const list:McTool[]=[];
    const core=new Proxy({} as CoreToolContext,{get:(_,field)=>field==='tools'?()=>list:Reflect.get(live.current.core,field)});
    list.push(...workspaceTools(core),...frameTools(ports.frames),...modelTools(current('model')),
      ...inputs,...scienceTools(current('science')),...resultTools(current('results'),(ref,call)=>core.show({
        target:{kind:'collection',ref},waitFor:'selected',
      },call)),...vibrationTools(current('results')),...createAuxiliaryTools(current('auxiliary')),
      ...gridProcessingTools(current('gridPresentation')));
    for(let i=0;i<list.length;i++){
      const tool=list[i];
      list[i]={...tool,call:(args,call)=>{checkToolArguments(tool.argumentValidationSchema??tool.inputSchema,args);return tool.call(args,call);}};
    }
    return {list,dispose:inputs.dispose};
  });
  useMcpBridge(catalog.list,ports.ready,ports.presentationOrigin);
  useLayoutEffect(()=>()=>catalog.dispose(),[catalog]);
  return catalog.list;
}

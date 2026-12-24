// muon - Injected only into the application's main frame.
import {installMuonWebViewCapabilityBridge} from "../../android/renderer/webview-rpc.ts";
import {createIosClient} from "./transport.mts";

declare const webkit:{messageHandlers:{muon:{postMessage:(request:unknown)=>Promise<unknown>}}};
declare const __muonSimple:boolean;
const client=createIosClient(message=>webkit.messageHandlers.muon.postMessage(message));
const remove=installMuonWebViewCapabilityBridge(client);
if(__muonSimple){
  const methods=["readTextFile","writeTextFile","readFile","writeFile"];
  const fs=Object.fromEntries(methods.map(name=>[name,(...args:unknown[])=>client.call("","muon.fs."+name,args)]));
  const environments={getRuntimeInfo:async()=>JSON.parse(String(await client.call("","muon.environments.getRuntimeInfo",[])))};
  Object.defineProperty(globalThis,"muon",{value:{fs,environments}});
}
addEventListener("pagehide",event=>{if(!event.persisted){remove();client.dispose();}});

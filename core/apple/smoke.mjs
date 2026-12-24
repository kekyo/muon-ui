// Install the npm artifact in an unrelated project. No paths from the checkout
// are used by the consumer.
import {execFileSync,spawn} from "node:child_process";
import {mkdtempSync,cpSync,readFileSync,writeFileSync,rmSync,existsSync,renameSync} from "node:fs";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {setTimeout as wait} from "node:timers/promises";
import assert from "node:assert/strict";
const [target,file,...plugins]=process.argv.slice(2);
const packages=plugins.map(p=>resolve(p));
const archive=resolve(file);
const root=mkdtempSync(join(tmpdir(),"muon-consumer-"));
cpSync(new URL("sample",import.meta.url),root,{recursive:true});
process.chdir(root);
console.log(root,target);
const run=(command,args)=>execFileSync(command,args,{stdio:"inherit"});
const output=(command,args)=>execFileSync(command,args,{encoding:"utf8",stdio:["ignore","pipe","inherit"]}).trim();
run("npm",["install","--no-fund","--no-audit",archive,"vite@8",...packages]);
if(packages.length){
 const config=JSON.parse(readFileSync("muon.json","utf8"));
 for(const name of ["echo","counter"])config.plugin.plugins.push({name,allow:["muon."+name+".*"],native:{package:"muon-sample-"+name}});
 config.plugin.plugins[0].allow.push("muon.services.*");
 config.services={
   worker:{runtime:"native",artifact:"node_modules/muon-sample-worker/muon-service.json"},
   source:{runtime:"quickjs",entry:"worker.js"},
   compiled:{runtime:"quickjs",entry:"worker.js",bytecode:true}
 };
 writeFileSync("muon.json",JSON.stringify(config));
 writeFileSync(".env","VITE_MUON_PLUGINS=true");
}
const cli="./node_modules/.bin/muon";
const ios=target==="ios";
const id="org.muon.sample";
const device=process.env.MUON_SIMULATOR;
const sim=(cmd,...args)=>output("xcrun",["simctl",cmd,device,...args]);
const app=join(root,"dist-muon",target,"muon-apple-sample.app");
const until=async (condition,seconds)=>{
 for(let i=0;i<seconds;i++){
   if(await condition())return;
   await wait(1000);
 }
 throw Error("Timed out waiting for "+condition);
};
const result=async (version)=>{
 let docs;
 if(ios)await until(()=>{
   try{docs=join(execFileSync("xcrun",["simctl","get_app_container",device,id,"data"],{encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim(),"Documents");return true;}catch{return false}
 },120);
 await until(async()=>{
   if(ios){
     const error=join(docs,"error.txt");
     if(existsSync(error))throw Error(readFileSync(error,"utf8"));
     const marker=join(docs,"result.txt");
     return existsSync(marker)&&readFileSync(marker,"utf8")==="passed "+version;
   }
   try{
     const pages=await (await fetch("http://127.0.0.1:9132/json/list")).json();
     const page=pages.find(p=>p.type==="page");
     if(!page)return false;
     return await new Promise(resolve=>{
       const socket=new WebSocket(page.webSocketDebuggerUrl);
       const timer=setTimeout(()=>{socket.close();resolve(false)},3000);
       socket.onopen=()=>socket.send(JSON.stringify({id:1,method:"Runtime.evaluate",params:{expression:"document.querySelector('output')?.value"}}));
       socket.onerror=()=>resolve(false);
       socket.onmessage=e=>{
         const value=JSON.parse(e.data).result?.result.value;
         console.log(page.url,value);
         clearTimeout(timer);socket.close();resolve(value==="passed "+version);
       };
     });
   }catch{return false}
 },90);
 console.log("Verified renderer",target,version);
 if(ios)rmSync(join(docs,"result.txt"));
};
const prepare=JSON.parse(output(cli,["prepare","--target",target,"--json"]));
assert.equal(prepare.target,target);
run(cli,["build","--target",target]);
if(!ios)run("codesign",["--verify","--deep","--strict",app]);
const relocated=join(root,"Moved Sample.app");
renameSync(app,relocated);
let child;
try{
 if(ios){sim("install",relocated);sim("launch",id);}
 else child=spawn(join(relocated,"Contents/MacOS/muon-apple-sample"),[],{stdio:"inherit"});
 await result(1);
}finally{
 if(ios)sim("terminate",id);
 else child?.kill();
}
if(!ios)run("codesign",["--verify","--deep","--strict",relocated]);
const dev=spawn("npm",["run","dev","--","--","--muon-target="+(ios?"ios":"cef")],{stdio:"inherit",detached:true});
try{
 await result(1);
 writeFileSync("revision.js","export const revision = 2;");
 await result(2);
}finally{
 try{process.kill(-dev.pid,"SIGTERM");}catch{}
 if(ios)sim("terminate",id);
}

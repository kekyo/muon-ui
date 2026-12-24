import {test} from "node:test";
import assert from "node:assert/strict";
import {createIosClient} from "./transport.mts";

test("uses shared WebView RPC for bytes, parallel reads and rejections",async()=>{
 const c=createIosClient(async message=>{
   if(message.functionPath==="denied")throw new Error("denied");
   if(message.functionPath==="echo")return {bytes:message.arguments[0].bytes};
   return message.arguments[0];
 });
 for(const bytes of [new Uint8Array(),new Uint8Array(131072).fill(187)]){
 assert.deepEqual(new Uint8Array(await c.call("key","echo",[bytes])),bytes);
 }
 assert.deepEqual(await Promise.all(["1","日本語"].map(s=>c.call("key","text",[s]))),["1","日本語"]);
 await assert.rejects(c.call("key","denied",[]),/denied/);
 c.dispose();
 await assert.rejects(c.call("key","echo",[]));
});

import {execFileSync} from "node:child_process";
const {devices} = JSON.parse(execFileSync("xcrun", ["simctl", "list", "devices", "available", "--json"], {encoding:"utf8"}));
const phone = Object.entries(devices)
  .filter(([runtime]) => runtime.includes(".iOS-"))
  .sort(([a],[b]) => b.localeCompare(a, "en", {numeric:true}))
  .flatMap(([,list])=>list)
  .find(device=>device.isAvailable && device.name.startsWith("iPhone"));
if (!phone) throw new Error("No available iPhone Simulator");
console.log(phone.udid);

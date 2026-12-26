import test from "node:test";
import assert from "node:assert/strict";
import { network as n } from "../public/network.mjs";
import { DAY, CADENCE, summarize, observation, archiveRows } from "../public/redundancy.mjs";
import { plan } from "../lib/policy.mjs";

const now=1_820_000_000_000, registry="0x"+"e".repeat(40);
const addr=i=>"0x"+(i+10).toString(16).repeat(40);
function check(count=1,time=now,block=200) {
 return {time,chainId:n.chainId,task:n.task,state:count?"Available":"Insufficient",probes:n.providers.map(url=>({
  url,block,at:Math.floor(time/1000),registry,state:count?"Available":"Insufficient",
  fleet:{complete:true,nodes:Array.from({length:count},(_,i)=>({address:addr(i),active:true}))}
 }))};
}
const summary=(samples)=>summarize({samples},now);
test("formula counts checks once, with 0 / 1 / 2+ and gaps",()=>{
 const x=summary([check(0,now-1200000,1),check(1,now-600000,2),check(2)]);
 assert.deepEqual(x.distribution,[1,1,1]);assert.equal(x.total,3);assert.equal(x.percent,100/3);
 assert.equal(x.slots,3);assert.equal(x.status,"Partial coverage");assert.equal(x.hours.at(-1).n,3);
});
test("empty, incomplete and failed samples are not zero",()=>{
 const partial=check(1); partial.probes[1].fleet.complete=false;
 for(const x of [null,partial,{...check(),chainId:undefined},{...check(),probes:[]}]){
   assert.equal(observation(x),null);
 }
 assert.equal(summary([partial]).percent,null); assert.equal(summary([partial]).status,"Collecting data");
 assert.equal(summary([check(0)]).percent,0);
});
test("only independently proven upper bounds complete a truncated eligible set",()=>{
 for(const n of [0,1,2]){
  const s=check(n); for(const p of s.probes){p.fleet.complete=false;p.fleet.insufficientAt=n+1}
  assert.equal(observation(s).count,n);
  s.probes[0].fleet.insufficientAt=n+2; assert.equal(observation(s),null);
 }
});
test("network deployment, distinct RPC and UTC freshness are mandatory",()=>{
 for(const mutate of [s=>s.chainId=1,s=>s.task=addr(3),s=>s.probes[1].at-=121,s=>s.probes[0].at-=61,
 s=>s.probes[0].url=s.probes[1].url,s=>s.probes[0].registry=addr(3),s=>s.probes[0].state="RPC error",
 s=>s.probes[0].fleet.nodes[0].address=addr(3)]) {
  const s=check();mutate(s);assert.equal(observation(s),null);
 }
});
test("distinct normalized addresses within the same check; conflicting records rejected",()=>{
 const s=check();for(const p of s.probes) p.fleet.nodes.push({address:"0x"+"A".repeat(40),active:true});
 assert.equal(observation(s).count,1);s.probes[1].fleet.nodes[1].active=false;assert.equal(observation(s),null);
});
test("no duplicate RPC observations; duplicate block-pair counted once",()=>{
 const a=check(),b=check(1,now-1000);assert.equal(summary([a,b,a]).total,1);
 assert.equal(summary([a,check(2)]).total,0);
});
test("strict rolling open-left window; future and foreign persisted rows excluded",()=>{
 const a=check(1,now-DAY,1),b=check(2,now-DAY+1,2),future=check(1,now+1,3);
 const rows=[observation(a),observation(b),observation(future),{...observation(b),chainId:1}];
 const out=summarize({redundancyV1:rows},now);assert.equal(out.total,1);assert.equal(out.percent,100);
 assert.equal(out.hours[0].multiple,1);
});
test("all ten-minute slots required for complete coverage",()=>{
 const samples=Array.from({length:144},(_,i)=>check(1,now-i*CADENCE,500-i));
 assert.equal(summary(samples).status,"Complete coverage");samples[1]=check(1,now-100,999);
 assert.equal(summary(samples).status,"Partial coverage");assert.equal(summary(samples).slots,143);
});
test("durable monitor preserves valid points independently of bulky 144-sample replay",()=>{
 let h={samples:[]};for(let i=0;i<150;i++) h=plan(h,check(1,now-149000+i*1000,i+1));
 assert.equal(h.samples.length,144);assert.equal(h.redundancyV1.length,150);
 const bad=check(1,now+1000,170);delete bad.probes[0].fleet;
 assert.equal(archiveRows(h,bad).length,150);
});

import { summarize, observation, MAX_AGE } from "./redundancy.mjs";

const pct=n=>new Intl.NumberFormat("en",{maximumFractionDigits:1}).format(n)+"%";
const utc=t=>new Date(t).toISOString().replace("T"," ").replace(/\.\d{3}Z$/," UTC");
export function paintCard(root, {archive, live, error, now=Date.now()}) {
  const set=(id,value)=>{root.querySelector("[data-r='"+id+"']").textContent=value;};
  const current=observation(live);
  set("now", current && current.time <= now && now-current.time < MAX_AGE ? String(current.count) : "Unknown");
  const summary=summarize(archive,now);
  set("metric",summary.percent===null ? "—" : pct(summary.percent));
  set("status",error ? "Archive unavailable" : !archive ? "Loading archive" : summary.status);
  set("valid",archive ? String(summary.total) : "—");
  set("coverage",archive ? summary.slots+" / "+summary.expected+" intervals sampled" : "Waiting for history");
  set("checked",summary.latest ? utc(summary.latest) : "No verified sample");
  set("breakdown",archive ? summary.distribution.map((n,i)=>["0 eligible","1 eligible","2+ eligible"][i]+": "+n).join(" · ") : "No historical breakdown");
  set("explain",error ? "History could not be refreshed. Retry with the dashboard refresh button." :
    !archive ? "Loading scheduled checks…" : !summary.total ? "No complete checks in this window yet. Missing data is not zero redundancy." :
    "Share of valid checks with 2 or more eligible attestors at the same time.");
  const bars=root.querySelector("[data-r='chart']"); bars.replaceChildren();
  const text=[];
  summary.hours.forEach((h,i)=>{
    const bar=document.createElement("span"), value=h.n ? h.multiple/h.n : null;
    const time=utc(now-(24-i)*3600000).slice(0,16)+" UTC";
    const label=time+": "+(h.n ? h.multiple+" of "+h.n+" checks had 2+ eligible" : "no valid checks");
    bar.className=value===null ? "rd-gap" : value===0 ? "rd-none" : "rd-observed";
    bar.style.setProperty("--fill",Math.max(6,(value||0)*100)+"%"); bar.title=label;
    bars.append(bar); text.push(label);
  });
  set("series",text.join("; "));
}

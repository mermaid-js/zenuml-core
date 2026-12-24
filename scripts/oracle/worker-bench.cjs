const assert=require("node:assert/strict"), fs=require("node:fs");
const { file, save } = require("./entries.cjs");
const http=require("node:http"), zlib=require("node:zlib"), crypto=require("node:crypto");
const {chromium}=require("playwright");
const arms = ["baseline", "candidate"];
const compressed = (arm, key) => zlib.gzipSync(fs.readFileSync(file(arm, key)), { level: 9 });
const sizes = Object.fromEntries(["main", "parser", "parserCjs", "worker"].map(key => {
  const [baseline, candidate] = arms.map(arm => compressed(arm, key).length);
  return [key, { baseline, candidate, delta: candidate - baseline }];
}));
const bundles=Object.fromEntries(arms.map(arm=>{
  const raw=fs.readFileSync(file(arm, "worker"));
  return [arm,{bytes:zlib.gzipSync(raw,{level:9}),sha256:crypto.createHash("sha256").update(raw).digest("hex")}];
}));
const profiles={
  constrained:{rtt:100,bytesPerSecond:187500},
  slow:{rtt:160,bytesPerSecond:50000}
};
const docs=[
  ["valid","title Checkout\nBrowser\nAPI\nDB\nBrowser->API.submit() {\n order = DB.save() { return 42 }\n}\n"],
  ["editing","title Checkout\nBrowser\nAPI\nDB\nBrowser->API.submit() {\n order = DB.save() {\n return 42"]
];

(async()=>{
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,"http://local");
 if(u.pathname==="/"){res.setHeader("Content-Type","text/html");return res.end("<!doctype html>");}
 const [,arm,key]=u.pathname.split("/");
 const profile=profiles[key], bundle=bundles[arm];
 if(!profile||!bundle){res.statusCode=404;return res.end();}
 res.setHeader("Content-Type","text/javascript");
 res.setHeader("Content-Encoding","gzip");
 res.setHeader("Content-Length",bundle.bytes.length);
 res.setHeader("Cache-Control","no-store");
 if(!profile.bytesPerSecond)return res.end(bundle.bytes);
 // Same deterministic latency/rate budget for the actual response in each arm.
 const start=process.hrtime.bigint();let sent=0;
 const timer=setInterval(()=>{
   const elapsed=Number(process.hrtime.bigint()-start)/1e6-profile.rtt;
   const budget=Math.floor(elapsed*profile.bytesPerSecond/1000);
   if(budget<=sent)return;
   const end=Math.min(budget,bundle.bytes.length);
   res.write(bundle.bytes.subarray(sent,end));sent=end;
   if(sent===bundle.bytes.length){clearInterval(timer);res.end();}
 },8);
 res.on("close",()=>clearInterval(timer));
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const browser=await chromium.launch();
try{
 const samples=[];
 for(const profile of Object.keys(profiles)){
  const n=profile==="slow"?6:12;
  for(let i=0;i<n;i++){
   const [kind,source]=docs[i%2];
   for(const arm of (i%2===0?arms:[...arms].reverse())){
    const context=await browser.newContext();
    const page=await context.newPage();
    await page.goto("http://127.0.0.1:"+server.address().port);
    const result=await page.evaluate(({path,source})=>new Promise((resolve,reject)=>{
     const start=performance.now();
     const w=new Worker(path,{type:"module"});
     const timer=setTimeout(()=>{w.terminate();reject(new Error("timeout"));},20000);
     w.onerror=e=>{clearTimeout(timer);w.terminate();reject(new Error(e.message));};
     const send=(method,params,id)=>w.postMessage({jsonrpc:"2.0",method,params,id});
     const uri="file:///checkout.zenuml",textDocument={uri};
     let initialize,diagnostics,completion,diagnosticCount,completionItems,asked=false;
     w.onmessage=({data})=>{
      if(data.method&&data.id!==undefined){w.postMessage({jsonrpc:"2.0",id:data.id,result:null});return;}
      if(data.id===1){
       initialize=performance.now()-start;
       send("initialized",{});
       send("textDocument/didOpen",{textDocument:{...textDocument,version:1,languageId:"zenuml",text:source}});
      }
      if(data.method==="textDocument/publishDiagnostics"&&!asked){
       diagnostics=performance.now()-start;
       diagnosticCount=data.params.diagnostics.length;
       asked=true;
       const lines=source.split("\n");
       send("textDocument/completion",{textDocument,position:{line:lines.length-1,character:lines.at(-1).length}},2);
      }
      if(data.id===2){
       completion=performance.now()-start;
       completionItems=(data.result?.items??[]).filter(x=>x.detail==="participant").map(x=>x.label);
       w.terminate();clearTimeout(timer);resolve({initialize,diagnostics,completion,diagnosticCount,completionItems});
      }
     };
     send("initialize",{rootUri:null,processId:null,capabilities:{textDocument:{completion:{completionItem:{snippetSupport:false}}}}},1);
    }),{path:"/"+arm+"/"+profile+"/"+i+".js?doc="+kind,source});
    assert(result.completionItems.includes("API"));
    samples.push({profile,arm,kind,i,...result});
    await context.close();
   }
  }
  console.log(profile,"done");
 }
 const median = xs => {
   const ordered = [...xs].sort((a, b) => a - b);
   return (ordered[Math.floor((ordered.length - 1) / 2)] + ordered[Math.floor(ordered.length / 2)]) / 2;
 };
 const timing = [];
 for (const profile of Object.keys(profiles)) for (const metric of ["initialize","diagnostics","completion"]) {
   const before = samples.filter(row => row.profile === profile && row.arm === "baseline");
   const after = samples.filter(row => row.profile === profile && row.arm === "candidate");
   const pairedDelta = before.map((row, i) => after[i][metric] - row[metric]);
   const baseline = median(before.map(row => row[metric]));
   const medianDelta = median(pairedDelta);
   // Wall-clock readings are not deterministic. Flag a material shift in
   // either direction and retain every raw pair for review.
   const noiseBandMs = Math.max(50, baseline * 0.05);
   timing.push({ profile, metric, baseline, candidate: median(after.map(row => row[metric])),
     medianDelta, baselineP95: Math.max(...before.map(row => row[metric])),
     candidateP95: Math.max(...after.map(row => row[metric])),
     noiseBandMs, different: Math.abs(medianDelta) > noiseBandMs });
 }
 save("size", { browser: browser.version(), profiles, docs, sizes, timing, samples });
 assert(!Object.values(sizes).some(row => row.delta) && !timing.some(row => row.different),
   "Gzip bytes or cold-start timing differ (see size.json)");

}finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

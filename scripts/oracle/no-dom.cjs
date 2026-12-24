const assert=require("node:assert/strict");
for(const k of ["window","document","HTMLElement","DOMParser"])assert.equal(globalThis[k],undefined,k);
process.on("exit",()=>{for(const k of ["window","document","HTMLElement","DOMParser"])assert.equal(globalThis[k],undefined,k);});

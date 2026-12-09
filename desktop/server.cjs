// The backend stays outside the renderer and uses Electron's bundled Node runtime.
const {pathToFileURL}=require('node:url');
const {join}=require('node:path');
(async()=>{
  const {server}=await import(pathToFileURL(join(__dirname,'../src/server.mjs')).href);
  const listen=port=>new Promise((resolve,reject)=>{const fail=error=>{server.off('listening',ready);reject(error);};const ready=()=>{server.off('error',fail);resolve();};server.once('error',fail);server.once('listening',ready);server.listen(port,'127.0.0.1');});
  try{await listen(Number(process.env.LIUCANG_PORT||49731));}catch(error){if(error.code!=='EADDRINUSE')throw error;await listen(0);}
  process.parentPort.postMessage({url:`http://127.0.0.1:${server.address().port}`});
})().catch(error=>{console.error(error);process.parentPort.postMessage({error:error.message});process.exitCode=1;});

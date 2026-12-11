import sdk from '/node_modules/@mediapipe/tasks-vision/vision_bundle.mjs?url';

// Vite emits the matching runtime binaries alongside this lazy-loaded module.
const assets = import.meta.glob('/node_modules/@mediapipe/tasks-vision/wasm/*', {
  eager:true, query:'?url', import:'default',
});

const absolute = url => new URL(url,document.baseURI).href;
function runtime(prefix) {
  const path='/node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_'+prefix+'internal';
  return {wasmLoaderPath:absolute(assets[path+'.js']),wasmBinaryPath:absolute(assets[path+'.wasm'])};
}

export function createHandDetector(signal,onResult,onError) {
  signal.throwIfAborted();
  const base=import.meta.env.BASE_URL+'assets/vision/';
  // MediaPipe uses importScripts for its WASM loader, which needs a classic worker.
  const worker=new Worker(absolute(base+'hand-worker.js'));
  return new Promise((resolve,reject)=>{
    let ready=false, busy=false, generation=0, stopped=false;
    function stop() {
      stopped=true;
      worker.terminate();
      signal.removeEventListener('abort',abort);
    }
    function abort() { stop(); reject(signal.reason); }
    function fail(error) {
      if (stopped) return;
      stop();
      if (ready) onError(error);
      else reject(error);
    }
    async function submit(video,time) {
      if (busy || stopped) return;
      busy=true;
      const id=generation;
      let frame;
      try {
        frame=typeof VideoFrame==='function' ? new VideoFrame(video,{timestamp:Math.round(time*1000)}) :
          await createImageBitmap(video);
        if (stopped || id!==generation) { frame.close(); busy=false; return; }
        worker.postMessage({type:'frame',frame,time,id},[frame]);
      } catch(error) { frame?.close(); fail(error); }
    }
    signal.addEventListener('abort',abort,{once:true});
    worker.onerror=event=>fail(new Error(event.message || '跟踪线程无法运行'));
    worker.onmessageerror=()=>fail(new Error('无法读取跟踪结果'));
    worker.onmessage=({data})=>{
      if (stopped) return;
      if (data.type==='error') { fail(new Error(data.message)); return; }
      if (data.type==='ready') {
        ready=true;
        resolve({submit,discard(){generation++;}});
      } else if (data.type==='result') {
        busy=false;
        if (data.id===generation) onResult(data);
      }
    };
    try {
      worker.postMessage({type:'init',sdk:absolute(sdk),model:absolute(base+'hand_landmarker.task'),
        simd:runtime(''),scalar:runtime('nosimd_')});
    } catch (error) { fail(error); }
  });
}

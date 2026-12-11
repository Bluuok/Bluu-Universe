// A dedicated classic worker owns one VIDEO graph for the camera session.
let detector;
self.onmessage=async ({data})=>{
  try {
    if (data.type==='init') {
      const {FilesetResolver,HandLandmarker}=await import(data.sdk);
      const files=await FilesetResolver.isSimdSupported()?data.simd:data.scalar;
      detector=await HandLandmarker.createFromOptions(files,{
        canvas:new OffscreenCanvas(1,1),
        baseOptions:{modelAssetPath:data.model},runningMode:'VIDEO',numHands:1,
      });
      self.postMessage({type:'ready'});
    } else if (data.type==='frame') {
      const {frame,time,id}=data;
      try {
        const aspect=(frame.displayWidth ?? frame.width)/(frame.displayHeight ?? frame.height);
        const result=detector.detectForVideo(frame,time);
        self.postMessage({type:'result',time,id,aspect,hands:result.landmarks.length,
          hand:result.landmarks[0],world:result.worldLandmarks?.[0]});
      } finally { frame.close(); }
    }
  } catch(error) { self.postMessage({type:'error',message:String(error.message || error)}); }
};

import assert from 'node:assert/strict';
import {mock} from 'node:test';
import {watchCameraFrames} from '../src/vision/CameraFrames.js';

for (const presented of [true,false]) {
  let now=0, next, watchdog, gaps=0, failures=0;
  const frames=[], active=new AbortController(), track={readyState:'live',muted:false};
  const schedule=fn=>{ next=fn; return 1; };
  const cancel=()=>{ next=null; };
  mock.method(performance,'now',()=>now);
  mock.method(globalThis,'setInterval',fn=>{ watchdog=fn; return 2; });
  mock.method(globalThis,'clearInterval',()=>{watchdog=null;});
  globalThis.requestAnimationFrame=schedule;
  globalThis.cancelAnimationFrame=cancel;
  const video={readyState:2,paused:false,videoWidth:0,videoHeight:0};
  if (presented) Object.assign(video,{requestVideoFrameCallback:schedule,cancelVideoFrameCallback:cancel});
  function frame(time,mediaTime) {
    now=time;
    video.currentTime=mediaTime;
    next(now,presented ? {mediaTime} : undefined);
  }
  function timer(time) { now=time; watchdog(); }
  watchCameraFrames(video,track,active.signal,time=>frames.push(time),()=>gaps++,()=>{
    failures++;
    active.abort();
  });
  frame(40,.04);
  frame(80,.08);
  video.videoWidth=640; video.videoHeight=480;
  frame(120,.12);
  frame(160,.12);
  assert.deepEqual(frames,[]);
  frame(200,.20);
  frame(240,.24);
  track.muted=true;
  frame(280,.28);
  timer(540);
  timer(790);
  assert.equal(gaps,1);
  track.muted=false;
  frame(800,.80);
  timer(5800);
  assert.deepEqual(frames,[200,240,800]);
  assert.equal(failures,1);
  assert.equal(next,null);
  assert.equal(watchdog,null);
  const coldStart=new AbortController();
  now=0;
  video.videoWidth=0;
  watchCameraFrames(video,track,coldStart.signal,()=>assert.fail('Zero-width frame reached inference'),
    ()=>assert.fail('No moving preview yet'),()=>{ failures++; coldStart.abort(); });
  frame(40,0);
  timer(5000);
  assert.equal(failures,2);
  assert.equal(next,null);
  assert.equal(watchdog,null);
  mock.restoreAll();
  delete globalThis.requestAnimationFrame;
  delete globalThis.cancelAnimationFrame;
}
console.log('Presented-frame and fallback loops reject invalid/still frames, lift on interruption, retry on timeout, and cancel cleanly.');

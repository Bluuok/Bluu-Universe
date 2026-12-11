import {AirPen} from './AirPen.js';
import {watchCameraFrames} from './CameraFrames.js';
import './letter.css';

export function openLetter(onClose) {
  const board = document.createElement('dialog');
  board.className = 'star-letter';
  board.setAttribute('aria-labelledby','letter-question');
  board.innerHTML = `
    <button class="letter-close" aria-label="收起信笺">×</button>
    <h2 id="letter-question">我喜欢你，<br>你愿意当我的女朋友吗？</h2>
    <p class="letter-help">你可以写「我愿意」，也可以写自己的回答。蓝点跟随指尖，变成金色就会留下笔迹。</p>
    <div class="letter-paper">
      <video muted playsinline aria-label="实时镜像摄像头预览"></video>
      <svg viewBox="0 0 900 675" aria-label="手写回答"><g class="letter-ink"></g><circle r="8" visibility="hidden"/></svg>
    </div>
    <p class="letter-status" role="status">开启后，摄像头画面仅在本机处理。</p>
    <div class="letter-actions"><button data-action="camera">开启摄像头</button><button data-action="undo" disabled>撤销一笔</button><button data-action="send" disabled>确认心意</button></div>
    <details class="letter-diagnostics"><summary>识别详情</summary><output></output></details>`;
  document.body.append(board);
  const find = selector => board.querySelector(selector);
  const status = find('.letter-status'), ink = find('g'), cursor = find('circle');
  const camera = find('[data-action=camera]'), undo = find('[data-action=undo]'), send = find('[data-action=send]');
  const pen = new AirPen();
  const preview = find('video');
  const details = find('details'), readout = find('output');
  let session, stream, tracker, detector, line, complete = false, waitForLift = false;
  let stats, lastReadout;
  const strokes = [];
  function diagnostics(now, force=false) {
    if (!details.open || !stats || (!force && now-lastReadout<400)) return;
    lastReadout=now;
    readout.textContent=[
      '镜像 '+preview.videoWidth+'×'+preview.videoHeight+' · '+stats.previewHz+' 帧/秒',
      '指尖识别 '+stats.trackingHz+' 帧/秒 · 手 '+stats.hands+' 只',
      '镜像就绪至首个光点 '+(stats.firstTipMs===null?'等待中':stats.firstTipMs+' ms'),
      '笔尖 '+stats.pen, '最近故障 '+stats.error,
    ].join(' ｜ ');
  }
  details.ontoggle=()=>diagnostics(performance.now(),true);
  function buttons() {
    undo.disabled = !strokes.length;
    send.disabled = !strokes.length;
  }
  function lift() {
    cursor.setAttribute('visibility','hidden');
    line=null;
    pen.reset();
    waitForLift=false;
    if (stats) stats.pen='不可见';
  }
  function stopTracking() {
    tracker?.abort();
    tracker=null;
    detector=null;
    lift();
  }
  function stop() {
    session?.abort();
    session = null;
    stopTracking();
    stream?.getTracks().forEach(track=>track.stop());
    stream = null;
    preview.pause();
    preview.srcObject=null;
  }
  function sample(hand,time,aspect,world) {
    const point = pen.sample(hand,time,aspect,world);
    if (!point?.down || point.start) waitForLift=false;
    const writing=point?.down && !waitForLift;
    const message = !hand ? '请把整只手举进镜像，找到食指上的蓝点。' : !point ? '已看到手，请把食指尖移回画面。' :
      waitForLift ? '已撤销，收回食指后可以重新落笔。' :
      point.down ? '金点正在书写，收回食指即可换笔。' : '已找到指尖，只伸食指、其余手指自然握拢即可落笔。';
    if (status.textContent!==message) status.textContent=message;
    cursor.setAttribute('visibility',point?'visible':'hidden');
    stats.pen=point ? (writing?'落笔':'悬停 · '+(pen.reason || '等待重新落笔')) : '不可见';
    if (point && stats.firstTipMs===null) stats.firstTipMs=Math.round(performance.now()-stats.liveAt);
    if (!point) { line=null; return; }
    const x=point.x*900, y=point.y*675;
    cursor.classList.toggle('writing',writing);
    cursor.setAttribute('cx',x);
    cursor.setAttribute('cy',y);
    if (!writing) { line=null; return; }
    if (point.start || !line) {
      line=document.createElementNS(ink.namespaceURI,'polyline');
      ink.append(line);
      strokes.push(line);
      buttons();
      // A round cap makes even a single tapped dot visible.
      line.setAttribute('points',x+','+y+' '+(x+.01)+','+y);
    } else {
      const vertex = find('svg').createSVGPoint();
      vertex.x=x; vertex.y=y;
      line.points.appendItem(vertex);
    }
  }
  function failed(error,stage,keepPreview=false) {
    const detail=String(error.message || error.name || 'Error').slice(0,180);
    stats.error=stage+'（'+detail+'）';
    if (keepPreview) stopTracking();
    else stop();
    camera.disabled=false;
    camera.textContent=keepPreview?'重试指尖识别':'重新开启摄像头';
    status.textContent=stage==='打开摄像头' && error.name==='NotAllowedError' ? '摄像头权限未开启。允许访问后可以重试。' :
      error.name==='NotFoundError' ? '没有找到摄像头，请连接后重试。' :
      error.name==='NotReadableError' ? '摄像头可能正被占用，请关闭占用它的应用后重试。' :
      stage==='摄像头画面中断' ? '摄像头画面没有更新，请检查设备后重新开启。' :
      stage+'失败，请'+(keepPreview?'重试指尖识别。':'重新开启摄像头。');
    diagnostics(performance.now(),true);
  }
  async function prepareTracker() {
    const active=new AbortController();
    tracker=active;
    camera.disabled=true;
    status.textContent='镜像已接通，正在加载指尖识别。';
    try {
      const {createHandDetector}=await import('./HandCamera.js');
      const ready=await createHandDetector(active.signal,data=>{
        if (active.signal.aborted) return;
        stats.inferences++;
        stats.hands=data.hands;
        try { sample(data.hand,data.time,data.aspect,data.world); }
        catch (error) { failed(error,'绘制指尖和笔迹',true); }
      },error=>failed(error,'推理手部关键点',true));
      if (active.signal.aborted) return;
      detector=ready;
      camera.textContent='摄像头已开启';
      status.textContent='请把整只手举进镜像。';
    } catch (error) {
      if (!active.signal.aborted) failed(error,'加载手部模型',true);
    }
  }
  camera.onclick=async()=>{
    if (stream) { await prepareTracker(); return; }
    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent='请使用支持摄像头的浏览器，通过 HTTPS 或本机地址打开。';
      return;
    }
    camera.disabled=true;
    const active=new AbortController();
    session=active;
    stats={frames:0,inferences:0,hands:0,liveAt:0,firstTipMs:null,pen:'不可见',error:'无',
      previewHz:0,trackingHz:0};
    lastReadout=-Infinity;
    status.textContent='等待摄像头授权…';
    let stage='打开摄像头';
    try {
      const input=await navigator.mediaDevices.getUserMedia({audio:false,video:{
        facingMode:'user',width:{ideal:640},height:{ideal:480},frameRate:{ideal:30},
      }});
      if (active.signal.aborted) {input.getTracks().forEach(track=>track.stop());return;}
      stream=input;
      const track=input.getVideoTracks()[0];
      if (track?.readyState!=='live') throw new DOMException('No live video track','NotFoundError');
      const interrupted=()=>failed(new Error(),'摄像头画面中断');
      track.addEventListener('ended',interrupted,{signal:active.signal});
      stage='播放摄像头画面';
      status.textContent='正在等待摄像头传来实时画面…';
      preview.srcObject=input;
      let rateTime=performance.now(), lastFrames=0, lastResults=0;
      watchCameraFrames(preview,track,active.signal,time=>{
        stats.frames++;
        if (stats.frames===1) {
          stats.liveAt=performance.now();
          void prepareTracker();
        } else {
          detector?.submit(preview,time);
        }
        const windowMs=time-rateTime;
        if (windowMs>=1000) {
          stats.previewHz=Math.round((stats.frames-lastFrames)*1000/windowMs);
          stats.trackingHz=Math.round((stats.inferences-lastResults)*1000/windowMs);
          rateTime=time; lastFrames=stats.frames; lastResults=stats.inferences;
        }
        diagnostics(time);
      },()=>{
        detector?.discard();
        lift();
        if (detector) status.textContent='正在等待下一帧摄像头画面…';
      },interrupted);
      await preview.play();
    } catch(error) { if (!active.signal.aborted) failed(error,stage); }
  };
  undo.onclick=()=>{
    strokes.pop()?.remove();
    if (line) waitForLift=true;
    line=null;
    buttons();
  };
  send.onclick=()=>{
    if (send.disabled) return;
    complete=true;
    stop();
    board.classList.add('letter-sealed');
    find('h2').textContent='从今天起，一起看星星。';
    find('.letter-help').hidden=true;
    find('.letter-actions').hidden=true;
    details.hidden=true;
    status.textContent='你的心意，已写在这片星海里。';
    find('.letter-close').focus();
  };
  find('.letter-close').onclick=()=>board.close();
  function visibility() {
    if (document.hidden && !complete && session) {
      stop(); camera.disabled=false; camera.textContent='继续书写';
      status.textContent='摄像头已关闭，笔迹已保留。';
    }
  }
  const leave=()=>{stop();board.close();};
  window.addEventListener('pagehide',leave);
  document.addEventListener('visibilitychange',visibility);
  board.addEventListener('keydown',event=>event.stopPropagation());
  board.addEventListener('close',()=>{
    stop();
    document.removeEventListener('visibilitychange',visibility);
    window.removeEventListener('pagehide',leave);
    board.remove();
    onClose();
  },{once:true});
  board.showModal();
}

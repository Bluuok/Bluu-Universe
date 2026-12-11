// Only report a live preview after two different, drawable video frames.
export function watchCameraFrames(video, track, signal, onFrame, onGap, onFailure) {
  const presented = typeof video.requestVideoFrameCallback === 'function';
  let frame, lastMediaTime, lastFrameAt = performance.now(), moving = false;
  function schedule() {
    if (signal.aborted) return;
    frame = presented ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
  }
  function tick(now, metadata) {
    if (signal.aborted) return;
    const mediaTime = metadata?.mediaTime ?? video.currentTime;
    if (track.readyState === 'live' && !track.muted && !video.paused &&
        video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0 &&
        Number.isFinite(mediaTime) && mediaTime !== lastMediaTime) {
      if (lastMediaTime !== undefined && mediaTime > lastMediaTime) {
        moving = true;
        lastFrameAt = now;
        onFrame(now);
      }
      lastMediaTime = mediaTime;
    }
    schedule();
  }
  const watchdog = setInterval(() => {
    const delay = performance.now() - lastFrameAt;
    if (track.readyState !== 'live' || delay >= 5000) {
      onFailure();
    } else if (moving && delay > 250) {
      moving = false;
      onGap();
    }
  }, 250);
  signal.addEventListener('abort', () => {
    clearInterval(watchdog);
    if (presented) video.cancelVideoFrameCallback(frame);
    else cancelAnimationFrame(frame);
  }, {once:true});
  schedule();
}

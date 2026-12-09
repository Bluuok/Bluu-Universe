import './style.css';

// Bind the recovery UI before loading Three or constructing a WebGL context.
const loading = document.getElementById('loading');
const retry = document.getElementById('loading-retry');
retry.addEventListener('click', () => {
  retry.disabled = true;
  window.location.reload();
});

import('./main.js').then(app => app.startup).catch(error => {
  console.error(error);
  loading.dataset.state = 'error';
  loading.setAttribute('role', 'alert');
  loading.querySelector('p').textContent = '星港暂时未能加载';
  loading.querySelector('small').textContent = /WebGL context/i.test(error?.message)
    ? '当前设备无法开启 3D 画面，可以直接浏览作品。'
    : '请检查网络连接，然后重新尝试。';
  retry.hidden = false;
  retry.focus({preventScroll:true});
});

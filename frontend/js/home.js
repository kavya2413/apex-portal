/* Home page: tilt + spotlight + ripple + button actions */
document.querySelectorAll('.tile').forEach((tile) => {
  const canTilt = window.matchMedia('(hover: hover)').matches && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (canTilt) {
    tile.addEventListener('mousemove', (e) => {
      const r = tile.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      tile.style.setProperty('--ry', ((px - .5) * 14).toFixed(2) + 'deg');
      tile.style.setProperty('--rx', ((.5 - py) * 14).toFixed(2) + 'deg');
      tile.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
      tile.style.setProperty('--my', (py * 100).toFixed(1) + '%');
    });
    tile.addEventListener('mouseleave', () => {
      tile.style.setProperty('--rx', '0deg');
      tile.style.setProperty('--ry', '0deg');
    });
  }

  tile.addEventListener('click', (e) => {
    // ripple
    const r = tile.getBoundingClientRect();
    const size = Math.max(r.width, r.height) / 2;
    const dot = document.createElement('span');
    dot.className = 'ripple';
    dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
    tile.appendChild(dot);
    setTimeout(() => dot.remove(), 700);

    if (tile.dataset.action === 'login') {
      // already logged in? go straight to the dashboard
      const target = Auth.token && Auth.user ? 'dashboard.html' : 'login.html';
      document.body.classList.add('leaving');
      setTimeout(() => { location.href = target; }, 420);
    } else {
      toast(`“${tile.dataset.name}” is not set up yet.`);
    }
  });
});

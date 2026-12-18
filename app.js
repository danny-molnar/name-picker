'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const canvas = $('wheel');
  const ctx = canvas.getContext('2d');
  const STORAGE_KEY = 'name-picker:v1';
  const light = '#ffffff', dark = '#08203a';
  // Wheel slices ({ bg, ink }) and confetti per theme. The page colours live in style.css.
  const THEMES = {
    default: {
      slices: ['#a3283d', '#1f7a57', '#2a4390', '#b07410', '#14707a', '#7a2f6e'].map(bg => ({ bg, ink: light })),
      confetti: ['#ffc857', '#ffd67e', '#ffffff', '#e0475c', '#2fa377', '#6f8cff', '#b07410']
    },
    argentina: {
      slices: [{ bg: '#74acdf', ink: dark }, { bg: '#ffffff', ink: dark }, { bg: '#f6b40e', ink: '#2a1a00' }],
      confetti: ['#74acdf', '#9cc6ec', '#ffffff', '#f6b40e', '#ffd36a']
    },
    portugal: {
      slices: [{ bg: '#d62839', ink: light }, { bg: '#0b7a3e', ink: light }, { bg: '#f4c430', ink: '#2a1a00' }],
      confetti: ['#d62839', '#ff5d6c', '#0b7a3e', '#2fb36b', '#f4c430', '#ffffff']
    },
    hungary: {
      slices: [{ bg: '#ce2939', ink: light }, { bg: '#ffffff', ink: '#14301f' }, { bg: '#477050', ink: light }],
      confetti: ['#ce2939', '#ff7b87', '#ffffff', '#477050', '#6fb487']
    }
  };
  let theme = 'default';
  const palette = () => THEMES[theme];
  const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  // Cycle the palette, but never let the last slice match the first one (odd counts would wrap into the same colour).
  function sliceStyle(i, total) {
    const list = palette().slices;
    let k = i % list.length;
    if (i === total - 1 && i > 0 && k === 0 && list.length > 2) {
      k = [...list.keys()].find(n => n !== (i - 1) % list.length && n !== 0);
    }
    return list[k];
  }
  let names = [], absent = new Set(), history = [], rotation = 0, busy = false;
  let stats = {}; // picks per name; kept in memory, saved only when "Remember my list" is on
  let animation;
  let restAngle = 0; // where the wheel will stop (radians); labels are oriented for that resting position
  const available = () => names.filter(name => !absent.has(name) && (!$('no-repeat').checked || !history.includes(name)));

  function parse(value) {
    const all = value.split(/\r?\n/).map(name => name.trim()).filter(Boolean);
    const unique = [...new Set(all)];
    return { names: unique.slice(0, 100), duplicates: all.length - unique.length, overflow: unique.length > 100 };
  }

  function applyTheme(next) {
    theme = THEMES[next] ? next : 'default';
    if (theme === 'default') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.dataset.theme = theme;
    document.querySelectorAll('.theme-btn').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.theme === theme)));
  }

  function persist() {
    try {
      if ($('remember').checked) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ names, absent: [...absent], noRepeat: $('no-repeat').checked, stats, theme }));
      } else localStorage.removeItem(STORAGE_KEY);
      $('storage-note').textContent = '';
    } catch {
      $('storage-note').textContent = 'Browser storage is unavailable. Your list works for this visit; saved data could not be updated or removed.';
    }
  }

  function draw() {
    const entries = available();
    const total = entries.length || 8;
    const step = Math.PI * 2 / total;
    ctx.clearRect(0, 0, 1000, 1000);
    const lineColor = cssVar('--bg'), emptyColor = cssVar('--surface-2');
    for (let i = 0; i < total; i++) {
      const slice = sliceStyle(i, total);
      const start = -Math.PI / 2 + step * i;
      ctx.beginPath(); ctx.moveTo(500, 500); ctx.arc(500, 500, 500, start, start + step); ctx.closePath();
      ctx.fillStyle = entries.length ? slice.bg : emptyColor; ctx.fill();
      ctx.strokeStyle = lineColor; ctx.lineWidth = 4; ctx.stroke();
      if (entries.length) {
        // The pointer sits on the left. Slices that end up in the left half are flipped 180 degrees so no label rests upside down.
        const mid = start + step / 2, flip = Math.cos(mid + restAngle) < -1e-9;
        ctx.save(); ctx.translate(500, 500); ctx.rotate(flip ? mid + Math.PI : mid);
        ctx.textAlign = flip ? 'left' : 'right'; ctx.textBaseline = 'middle'; ctx.fillStyle = slice.ink;
        ctx.font = `700 ${total > 30 ? 30 : total > 16 ? 42 : total > 8 ? 56 : 66}px system-ui, sans-serif`;
        let label = entries[i];
        while (ctx.measureText(label).width > 340 && label.length > 1) label = label.slice(0, -1);
        if (label !== entries[i]) label = label.slice(0, -1) + '…';
        ctx.fillText(label, flip ? -465 : 465, 0); ctx.restore();
      }
    }
  }

  function render() {
    const entries = available();
    const active = names.filter(name => !absent.has(name));
    $('count').textContent = `${names.length} ${names.length === 1 ? 'person' : 'people'}`;
    $('pick').disabled = busy || !entries.length;
    $('pick').firstChild.textContent = busy ? 'Picking… ' : 'Pick someone ';
    $('remaining').textContent = !names.length ? 'Add at least one name to get rolling.' : !active.length ? 'Everyone’s away. Check a name to include them.' : !entries.length ? 'Everyone’s had a turn. Start fresh for another round.' : $('no-repeat').checked ? `${entries.length} of ${active.length} people left this round` : `${active.length} ${active.length === 1 ? 'person' : 'people'} in the mix · repeats allowed`;
    $('people').replaceChildren(...names.map(name => {
      const label = document.createElement('label');
      label.className = `person${absent.has(name) ? ' absent' : ''}${history.includes(name) ? ' picked' : ''}`;
      const input = document.createElement('input'); input.type = 'checkbox'; input.checked = !absent.has(name); input.disabled = busy;
      input.setAttribute('aria-label', `Include ${name}`);
      input.addEventListener('change', () => {
        if (input.checked) absent.delete(name); else absent.add(name);
        persist(); render();
      });
      label.append(input, document.createTextNode(name)); return label;
    }));
    $('history').replaceChildren(...history.map((name, i) => {
      const li = document.createElement('li'); const number = document.createElement('span'); number.textContent = `${i + 1}.`;
      li.append(number, document.createTextNode(name)); return li;
    }));
    $('empty-history').hidden = !!history.length;
    renderRig(); renderStats();
    ['names', 'no-repeat', 'example', 'clear', 'reset', 'rig', 'rig-who'].forEach(id => { $(id).disabled = busy; });
    draw();
  }

  function renderRig() {
    const select = $('rig-who'), previous = select.value;
    select.replaceChildren(...names.map(name => new Option(name, name)));
    if (names.includes(previous)) select.value = previous;
    $('rig-row').hidden = !$('rig').checked;
  }

  function renderStats() {
    const total = names.reduce((sum, name) => sum + (stats[name] || 0), 0);
    $('stats-summary').textContent = total ? `${total} ${total === 1 ? 'pick' : 'picks'} so far` : 'No picks yet.';
    const fair = names.length ? 100 / names.length : 0;
    $('stats').replaceChildren(...names.map(name => {
      const count = stats[name] || 0, share = total ? count / total * 100 : 0;
      const row = document.createElement('div'); row.className = 'stat-row';
      const label = document.createElement('span'); label.className = 'stat-name'; label.textContent = name;
      const bar = document.createElement('span'); bar.className = 'stat-bar';
      const fill = document.createElement('span'); fill.className = 'stat-fill'; fill.style.width = `${share}%`;
      const tick = document.createElement('span'); tick.className = 'stat-tick'; tick.style.left = `${fair}%`;
      bar.append(fill, tick);
      const value = document.createElement('span'); value.className = 'stat-value';
      value.textContent = `${count} · ${Math.round(share)}% (fair ${Math.round(fair)}%)`;
      row.append(label, bar, value); return row;
    }));
  }

  // Rejection sampling avoids favouring any index when the range does not divide 2^32.
  function randomIndex(length) {
    const range = 0x100000000;
    const limit = range - range % length;
    const value = new Uint32Array(1);
    do { crypto.getRandomValues(value); } while (value[0] >= limit);
    return value[0] % length;
  }

  // Silent celebration: a short confetti burst on a full-screen canvas.
  const confettiCanvas = $('confetti');
  const confettiCtx = confettiCanvas.getContext('2d');
  let confettiFrame;

  function stopConfetti() {
    cancelAnimationFrame(confettiFrame);
    confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
  }

  function launchConfetti() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const dpr = window.devicePixelRatio || 1;
    const w = window.innerWidth, h = window.innerHeight;
    confettiCanvas.width = w * dpr; confettiCanvas.height = h * dpr;
    confettiCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const confettiColors = palette().confetti;
    const rand = (min, max) => min + Math.random() * (max - min);
    const burst = (x, y, count, spread) => Array.from({ length: count }, () => {
      const angle = -Math.PI / 2 + rand(-spread, spread);
      const speed = rand(9, 22);
      return { x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, size: rand(6, 12), rot: rand(0, 6.28), vr: rand(-.3, .3), color: confettiColors[Math.floor(rand(0, confettiColors.length))], round: Math.random() < .3, wobble: rand(0, 6.28) };
    });
    const pieces = [...burst(w / 2, h * .55, 110, 1.1), ...burst(w * .15, h * .9, 40, .5), ...burst(w * .85, h * .9, 40, .5)];
    const start = performance.now(), life = 3000;
    const tick = now => {
      const t = now - start;
      confettiCtx.clearRect(0, 0, w, h);
      for (const p of pieces) {
        p.vy += .35; p.vx *= .985; p.vy *= .985; p.x += p.vx + Math.sin(p.wobble += .08) * .8; p.y += p.vy; p.rot += p.vr;
        confettiCtx.save(); confettiCtx.globalAlpha = Math.max(0, Math.min(1, (life - t) / 700));
        confettiCtx.translate(p.x, p.y); confettiCtx.rotate(p.rot); confettiCtx.fillStyle = p.color;
        if (p.round) { confettiCtx.beginPath(); confettiCtx.arc(0, 0, p.size / 2, 0, 6.28); confettiCtx.fill(); }
        else confettiCtx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        confettiCtx.restore();
      }
      if (t < life) confettiFrame = requestAnimationFrame(tick); else stopConfetti();
    };
    confettiFrame = requestAnimationFrame(tick);
  }

  function wobblePointer() {
    const pointer = document.querySelector('.pointer');
    pointer.classList.remove('tick'); void pointer.offsetWidth; pointer.classList.add('tick');
  }

  function finish(name) {
    history.push(name);
    stats[name] = (stats[name] || 0) + 1;
    persist();
    // Limit session history when repeats are enabled.
    if (history.length > 200) history.shift();
    busy = false;
    // Prepare the next pool after the winner popup closes.
    restAngle = 0; render();
    rotation = 0; canvas.style.transform = 'rotate(0deg)';
  }

  $('pick').addEventListener('click', () => {
    const entries = available(); if (busy || !entries.length) return;
    // Joke mode: the first pick of a round goes to the chosen person (if they are in the pool).
    const rigIndex = $('rig').checked && !history.length ? entries.indexOf($('rig-who').value) : -1;
    const rigged = rigIndex !== -1;
    const index = rigged ? rigIndex : randomIndex(entries.length);
    const name = entries[index];
    // The pointer is on the left (270 degrees clockwise from the top), so the winning slice's centre must end up at 9 o'clock.
    const target = 360 * 5 + (270 - (index + .5) * 360 / entries.length);
    restAngle = target * Math.PI / 180;
    busy = true; render();
    $('result-label').textContent = 'A LITTLE SUSPENSE…'; $('result').textContent = 'Round and round';
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    animation = canvas.animate([{ transform: `rotate(${rotation}deg)` }, { transform: `rotate(${target}deg)` }], { duration: reduceMotion ? 0 : 3600, easing: 'cubic-bezier(.12,.65,.12,1)', fill: 'forwards' });
    animation.onfinish = () => {
      canvas.style.transform = `rotate(${target}deg)`;
      animation.cancel();
      $('result-label').textContent = rigged ? 'THE FLOOR IS YOURS, (RIGGED 😈)' : 'THE FLOOR IS YOURS,'; $('result').textContent = name;
      $('winner-name').textContent = name;
      $('winner-caption').textContent = rigged ? 'Totally random. Honest. 😈' : 'Your turn to shine.';
      $('winner-popup').hidden = false;
      wobblePointer(); launchConfetti();
      setTimeout(() => {
        stopConfetti();
        $('winner-popup').hidden = true;
        finish(name);
      }, 3200);
    };
  });

  function updateNames() {
    const parsed = parse($('names').value);
    names = parsed.names;
    absent = new Set([...absent].filter(name => names.includes(name)));
    history = history.filter(name => names.includes(name));
    stats = Object.fromEntries(Object.entries(stats).filter(([name]) => names.includes(name)));
    $('input-note').textContent = [parsed.duplicates ? 'Duplicate names count once. Use an initial for people with the same name.' : '', parsed.overflow ? 'The first 100 unique names are included.' : ''].filter(Boolean).join(' ');
    $('result-label').textContent = 'READY WHEN YOU ARE';
    $('result').textContent = names.length ? 'Give it a spin' : 'Add your people';
    persist(); render();
  }
  document.querySelectorAll('.theme-btn').forEach(btn => btn.addEventListener('click', () => {
    // Clicking the active flag again goes back to the default colours.
    applyTheme(theme === btn.dataset.theme ? 'default' : btn.dataset.theme);
    persist(); draw();
  }));
  $('names').addEventListener('input', updateNames);
  $('no-repeat').addEventListener('change', () => { persist(); render(); });
  $('rig').addEventListener('change', render);
  $('reset-stats').addEventListener('click', () => { stats = {}; persist(); render(); });
  $('remember').addEventListener('change', persist);
  $('example').addEventListener('click', () => { $('names').value = 'Alex\nJamie\nMorgan\nSam\nTaylor\nRobin'; absent.clear(); history = []; stats = {}; updateNames(); });
  $('clear').addEventListener('click', () => { $('names').value = ''; absent.clear(); history = []; stats = {}; updateNames(); });
  $('reset').addEventListener('click', () => { history = []; $('result-label').textContent = 'A BRAND NEW ROUND'; $('result').textContent = names.length ? 'Who’s next?' : 'Add your people'; render(); });

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.names)) {
      names = parse(saved.names.filter(name => typeof name === 'string').join('\n')).names;
      absent = new Set(Array.isArray(saved.absent) ? saved.absent.filter(name => names.includes(name)) : []);
      const savedStats = saved.stats && typeof saved.stats === 'object' ? saved.stats : {};
      stats = Object.fromEntries(names.filter(name => Number.isInteger(savedStats[name]) && savedStats[name] > 0).map(name => [name, savedStats[name]]));
      applyTheme(typeof saved.theme === 'string' && Object.hasOwn(THEMES, saved.theme) ? saved.theme : 'default');
      $('names').value = names.join('\n'); $('remember').checked = true; $('no-repeat').checked = saved.noRepeat !== false;
      $('result-label').textContent = 'WELCOME BACK'; $('result').textContent = names.length ? 'Give it a spin' : 'Add your people';
    }
  } catch { /* Storage is optional; the picker still works without it. */ }
  render();
})();

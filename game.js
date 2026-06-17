/* ===========================================================
   네온 스카이 — 고전 종스크롤 슈팅 (이모지 그래픽, 모바일 최적화)
   순수 JS / 의존성 0 / 단일 캔버스
   =========================================================== */
(() => {
  'use strict';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  // ---- 화면/리사이즈 (세로형 9:16 기준, 폰 화면에 꽉 차게) ----
  let W = 0, H = 0, DPR = 1;
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    // 세로 비율 유지하면서 화면 안에 최대로
    const maxW = window.innerWidth;
    const maxH = window.innerHeight;
    const targetRatio = 9 / 16;
    let cw = maxW, ch = maxW / targetRatio;
    if (ch > maxH) { ch = maxH; cw = maxH * targetRatio; }
    W = Math.round(cw); H = Math.round(ch);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));
  resize();

  // ---- 상태 ----
  const State = { START: 0, PLAY: 1, OVER: 2 };
  let state = State.START;

  // ---- 게임 변수 ----
  let player, bullets, enemies, eBullets, particles, stars;
  let score, lives, bombs, frame, spawnTimer, spawnInterval, difficulty;
  let bombFlash = 0;

  const BEST_KEY = 'neonsky_best';
  let best = parseInt(localStorage.getItem(BEST_KEY) || '0', 10);

  // ---- 입력 (터치/마우스 드래그 + 폭탄 버튼) ----
  const input = { active: false, x: 0, y: 0, bombHit: false };
  const BOMB_BTN = { r: 34, mx: 26, my: 30 }; // 우측 하단 폭탄 버튼

  function bombBtnPos() {
    return { x: W - BOMB_BTN.mx - BOMB_BTN.r, y: H - BOMB_BTN.my - BOMB_BTN.r };
  }
  function pointInBomb(px, py) {
    const b = bombBtnPos();
    return Math.hypot(px - b.x, py - b.y) <= BOMB_BTN.r + 8;
  }
  function canvasPoint(e) {
    const rect = canvas.getBoundingClientRect();
    const t = e.touches ? e.touches[0] : e;
    return { x: t.clientX - rect.left, y: t.clientY - rect.top };
  }
  function onDown(e) {
    if (state !== State.PLAY) return;
    e.preventDefault();
    const p = canvasPoint(e);
    if (pointInBomb(p.x, p.y)) { useBomb(); return; }
    input.active = true; input.x = p.x; input.y = p.y;
  }
  function onMove(e) {
    if (state !== State.PLAY || !input.active) return;
    e.preventDefault();
    const p = canvasPoint(e);
    input.x = p.x; input.y = p.y;
  }
  function onUp(e) { input.active = false; }

  canvas.addEventListener('touchstart', onDown, { passive: false });
  canvas.addEventListener('touchmove', onMove, { passive: false });
  canvas.addEventListener('touchend', onUp);
  canvas.addEventListener('mousedown', onDown);
  canvas.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);

  // ---- 별 배경 ----
  function initStars() {
    stars = [];
    for (let i = 0; i < 60; i++) {
      stars.push({ x: Math.random() * W, y: Math.random() * H, s: Math.random() * 1.8 + 0.4, v: Math.random() * 1.5 + 0.5 });
    }
  }

  // ---- 게임 시작/초기화 ----
  function startGame() {
    player = { x: W / 2, y: H - 110, r: 18, cooldown: 0, inv: 60 };
    bullets = []; enemies = []; eBullets = []; particles = [];
    score = 0; lives = 3; bombs = 2; frame = 0;
    spawnTimer = 0; spawnInterval = 60; difficulty = 1;
    bombFlash = 0;
    initStars();
    state = State.PLAY;
    document.getElementById('startScreen').classList.add('hidden');
    document.getElementById('overScreen').classList.add('hidden');
  }

  function gameOver() {
    state = State.OVER;
    const newRec = score > best;
    if (newRec) { best = score; localStorage.setItem(BEST_KEY, String(best)); }
    document.getElementById('finalScore').textContent = score.toLocaleString();
    document.getElementById('bestScore').textContent = '최고 점수: ' + best.toLocaleString();
    document.getElementById('newRecord').classList.toggle('hidden', !newRec);
    document.getElementById('overScreen').classList.remove('hidden');
  }

  // ---- 폭탄: 화면 내 모든 적 제거 ----
  function useBomb() {
    if (bombs <= 0) return;
    bombs--;
    bombFlash = 12;
    for (const en of enemies) { explode(en.x, en.y, en.color); score += en.scoreVal; }
    enemies = [];
    eBullets = [];
  }

  // ---- 발사 ----
  function shoot() {
    bullets.push({ x: player.x, y: player.y - player.r, vy: -9, r: 5 });
  }

  // ---- 적 스폰 ----
  const ENEMY_TYPES = [
    { emoji: '👾', hp: 1, vy: 2.2, score: 10, color: '#b388ff', move: 'straight', shoot: false },
    { emoji: '🛸', hp: 2, vy: 1.4, score: 20, color: '#69f0ae', move: 'sine',     shoot: true  },
    { emoji: '😈', hp: 1, vy: 3.6, score: 15, color: '#ff5252', move: 'dive',     shoot: false },
  ];
  function spawnEnemy() {
    const t = ENEMY_TYPES[Math.floor(Math.random() * ENEMY_TYPES.length)];
    const x = 30 + Math.random() * (W - 60);
    enemies.push({
      x, y: -30, baseX: x, r: 20,
      hp: t.hp + Math.floor(difficulty / 4),
      vy: t.vy + difficulty * 0.18,
      emoji: t.emoji, color: t.color, scoreVal: t.score,
      move: t.move, canShoot: t.shoot,
      phase: Math.random() * Math.PI * 2, shootTimer: 40 + Math.random() * 60,
    });
  }

  // ---- 파티클 (폭발) ----
  function explode(x, y, color) {
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n + Math.random();
      const sp = Math.random() * 4 + 1.5;
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 28, color });
    }
  }

  function circleHit(a, b, pad = 0) {
    return Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r - pad;
  }

  // ---- 업데이트 ----
  function update() {
    frame++;

    // 별
    for (const s of stars) { s.y += s.v; if (s.y > H) { s.y = -2; s.x = Math.random() * W; } }

    // 플레이어 이동 (손가락 위치로 부드럽게, 손가락 약간 위에 위치)
    if (input.active) {
      const tx = input.x, ty = input.y - 36;
      player.x += (tx - player.x) * 0.35;
      player.y += (ty - player.y) * 0.35;
      player.x = Math.max(player.r, Math.min(W - player.r, player.x));
      player.y = Math.max(player.r, Math.min(H - player.r, player.y));
    }
    if (player.inv > 0) player.inv--;

    // 자동 발사
    player.cooldown--;
    if (player.cooldown <= 0) { shoot(); player.cooldown = 12; }

    // 총알
    for (const b of bullets) b.y += b.vy;
    bullets = bullets.filter(b => b.y > -20);

    // 적 스폰 (난이도 점진 상승)
    difficulty = 1 + frame / 1800;
    spawnInterval = Math.max(22, 60 - difficulty * 4);
    if (++spawnTimer >= spawnInterval) { spawnTimer = 0; spawnEnemy(); }

    // 적 이동/공격
    for (const en of enemies) {
      en.y += en.vy;
      if (en.move === 'sine') { en.phase += 0.05; en.x = en.baseX + Math.sin(en.phase) * 70; }
      else if (en.move === 'dive') { en.x += Math.sin(en.y * 0.03) * 1.5; }
      if (en.canShoot && en.y > 0 && en.y < H * 0.7) {
        if (--en.shootTimer <= 0) {
          en.shootTimer = 90 + Math.random() * 60;
          const dx = player.x - en.x, dy = player.y - en.y;
          const d = Math.hypot(dx, dy) || 1;
          eBullets.push({ x: en.x, y: en.y + en.r, vx: dx / d * 3.5, vy: dy / d * 3.5, r: 6 });
        }
      }
    }

    // 적 총알
    for (const b of eBullets) { b.x += b.vx; b.y += b.vy; }
    eBullets = eBullets.filter(b => b.y < H + 20 && b.y > -20 && b.x > -20 && b.x < W + 20);

    // 충돌: 내 총알 vs 적
    for (const b of bullets) {
      for (const en of enemies) {
        if (en.dead) continue;
        if (circleHit(b, en, 4)) {
          b.dead = true; en.hp--;
          if (en.hp <= 0) { en.dead = true; score += en.scoreVal; explode(en.x, en.y, en.color); }
          else explode(b.x, b.y, '#ffffff');
          break;
        }
      }
    }
    bullets = bullets.filter(b => !b.dead);

    // 적이 화면 아래로 통과 (놓침) → 제거
    for (const en of enemies) if (en.y > H + 30) en.dead = true;

    // 충돌: 적 vs 플레이어
    if (player.inv <= 0) {
      for (const en of enemies) {
        if (!en.dead && circleHit(en, player, 6)) { en.dead = true; explode(en.x, en.y, en.color); hitPlayer(); break; }
      }
      for (const b of eBullets) {
        if (circleHit(b, player, 4)) { b.dead = true; hitPlayer(); break; }
      }
      eBullets = eBullets.filter(b => !b.dead);
    }

    enemies = enemies.filter(en => !en.dead);

    // 파티클
    for (const p of particles) { p.x += p.vx; p.y += p.vy; p.vx *= 0.94; p.vy *= 0.94; p.life--; }
    particles = particles.filter(p => p.life > 0);

    if (bombFlash > 0) bombFlash--;
  }

  function hitPlayer() {
    lives--;
    explode(player.x, player.y, '#00e5ff');
    player.inv = 90;
    player.x = W / 2; player.y = H - 110;
    if (lives <= 0) gameOver();
  }

  // ---- 렌더 ----
  function drawEmoji(emoji, x, y, size) {
    ctx.font = size + 'px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, x, y);
  }

  function render() {
    ctx.clearRect(0, 0, W, H);

    // 별
    ctx.fillStyle = '#ffffff';
    for (const s of stars) { ctx.globalAlpha = 0.5; ctx.fillRect(s.x, s.y, s.s, s.s); }
    ctx.globalAlpha = 1;

    // 파티클
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / 28);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 내 총알 (네온)
    for (const b of bullets) {
      ctx.fillStyle = '#00e5ff';
      ctx.shadowColor = '#00e5ff'; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.shadowBlur = 0;

    // 적 총알
    for (const b of eBullets) {
      ctx.fillStyle = '#ff5252';
      ctx.shadowColor = '#ff5252'; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.shadowBlur = 0;

    // 적
    for (const en of enemies) drawEmoji(en.emoji, en.x, en.y, 36);

    // 플레이어 (무적 시 깜빡임)
    if (state === State.PLAY && !(player.inv > 0 && Math.floor(frame / 5) % 2)) {
      drawEmoji('🚀', player.x, player.y, 40);
    }

    // 폭탄 플래시
    if (bombFlash > 0) {
      ctx.fillStyle = 'rgba(255,255,255,' + (bombFlash / 12 * 0.5) + ')';
      ctx.fillRect(0, 0, W, H);
    }

    if (state === State.PLAY) drawHUD();
  }

  function drawHUD() {
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    // 점수
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 22px -apple-system, sans-serif';
    ctx.fillText(score.toLocaleString(), 16, 14);
    ctx.fillStyle = '#8fd4ff';
    ctx.font = '600 12px -apple-system, sans-serif';
    ctx.fillText('BEST ' + best.toLocaleString(), 16, 42);

    // 목숨 (하트)
    ctx.textAlign = 'right';
    ctx.font = '20px serif';
    ctx.fillText('❤️'.repeat(Math.max(0, lives)), W - 14, 14);

    // 폭탄 버튼
    const b = bombBtnPos();
    ctx.beginPath(); ctx.arc(b.x, b.y, BOMB_BTN.r, 0, Math.PI * 2);
    ctx.fillStyle = bombs > 0 ? 'rgba(255,179,0,0.22)' : 'rgba(120,120,140,0.18)';
    ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = bombs > 0 ? '#ffb300' : '#667';
    ctx.stroke();
    ctx.globalAlpha = bombs > 0 ? 1 : 0.4;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    drawEmoji('💣', b.x, b.y - 4, 26);
    ctx.font = '700 11px -apple-system, sans-serif';
    ctx.fillStyle = '#ffd';
    ctx.fillText('x' + bombs, b.x, b.y + 18);
    ctx.globalAlpha = 1;
  }

  // ---- 루프 ----
  function loop() {
    if (state === State.PLAY) update();
    render();
    requestAnimationFrame(loop);
  }

  // ---- 버튼 ----
  document.getElementById('startBtn').addEventListener('click', startGame);
  document.getElementById('retryBtn').addEventListener('click', startGame);

  // 루프 시작 전 기본 초기화 (START 화면에서도 render가 안전하게 동작하도록)
  bullets = []; enemies = []; eBullets = []; particles = [];
  frame = 0;
  initStars();

  loop();
})();

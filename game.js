console.log('===== Flappy Bird 完整版 =====');

try {
  var canvas = wx.createCanvas();
  var ctx = canvas.getContext('2d');
  var sys = wx.getSystemInfoSync();
  canvas.width = sys.windowWidth;
  canvas.height = sys.windowHeight;
  console.log('[OK] Canvas:', canvas.width, canvas.height);

  var STATE = { READY: 'ready', PLAYING: 'playing', GAME_OVER: 'gameover', LEADERBOARD: 'leaderboard', SHOP: 'shop' };

  var savedBest = 0;
  try { savedBest = wx.getStorageSync('flappy_best') || 0; } catch (e) {}

  var state = STATE.READY;
  var score = 0;
  var bestScore = savedBest;
  var isNewRecord = false;
  var stateAnim = 0;
  var frameCount = 0;
  var uiButtons = [];
  var soundEnabled = true;

  var items = [];
  var shieldCount = 0;
  var doubleScoreTime = 0;
  var ITEM_RADIUS = 16;

  var SKINS = [
    { id: 'default', name: '经典黄', unlockScore: 0,
      body: ['#FFF176', '#FFD54F', '#F57F17'], belly: '#FFF8E1',
      wing: ['#FF8F00', '#FFB300', '#FF6F00'], beak: '#E64A19', tail: '#FF6F00', leg: '#BF360C' },
    { id: 'gold', name: '黄金鸟', unlockScore: 10,
      body: ['#FFFDE7', '#FFD700', '#FF6F00'], belly: '#FFFFFF',
      wing: ['#FFC107', '#FFD700', '#FF9800'], beak: '#FF5722', tail: '#FFC107', leg: '#D84315' },
    { id: 'ice', name: '寒冰鸟', unlockScore: 25,
      body: ['#E1F5FE', '#4FC3F7', '#0277BD'], belly: '#FFFFFF',
      wing: ['#81D4FA', '#4FC3F7', '#0288D1'], beak: '#0288D1', tail: '#4FC3F7', leg: '#01579B' },
    { id: 'pink', name: '粉萌鸟', unlockScore: 50,
      body: ['#FCE4EC', '#F48FB1', '#C2185B'], belly: '#FFFFFF',
      wing: ['#F8BBD9', '#F48FB1', '#D81B60'], beak: '#AD1457', tail: '#F48FB1', leg: '#880E4F' },
    { id: 'purple', name: '紫焰鸟', unlockScore: 100,
      body: ['#F3E5F5', '#BA68C8', '#4A148C'], belly: '#FFFFFF',
      wing: ['#CE93D8', '#BA68C8', '#6A1B9A'], beak: '#6A1B9A', tail: '#BA68C8', leg: '#4A148C' },
    { id: 'green', name: '翡翠鸟', unlockScore: 200,
      body: ['#E8F5E9', '#66BB6A', '#1B5E20'], belly: '#FFFFFF',
      wing: ['#A5D6A7', '#66BB6A', '#2E7D32'], beak: '#2E7D32', tail: '#66BB6A', leg: '#1B5E20' }
  ];
  var currentSkin = 0;
  try {
    var savedSkin = parseInt(wx.getStorageSync('flappy_skin'), 10);
    if (!isNaN(savedSkin) && savedSkin >= 0 && savedSkin < SKINS.length) currentSkin = savedSkin;
  } catch (e) {}

  // ==================== 音频 ====================
  var audioCtx = null;
  var masterGain = null;
  try {
    if (wx.createWebAudioContext) {
      audioCtx = wx.createWebAudioContext();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = 0.3;
      masterGain.connect(audioCtx.destination);
      console.log('[OK] Audio init');
    }
  } catch (e) { console.log('[WARN] Audio fail:', e.message); }

  function audioPlay(freqs, type, vol) {
    if (!soundEnabled || !audioCtx || !masterGain) return;
    freqs.forEach(function(f, i) {
      setTimeout(function() {
        try {
          var osc = audioCtx.createOscillator();
          var g = audioCtx.createGain();
          osc.type = type || 'sine';
          osc.frequency.setValueAtTime(f, audioCtx.currentTime);
          var now = audioCtx.currentTime;
          g.gain.setValueAtTime(0, now);
          g.gain.linearRampToValueAtTime(vol || 0.6, now + 0.005);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
          osc.connect(g); g.connect(masterGain);
          osc.start(now); osc.stop(now + 0.25);
        } catch (e) {}
      }, i * 80);
    });
  }
  function audioFlap() {
    if (!soundEnabled || !audioCtx) return;
    try {
      var osc = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(520, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(380, audioCtx.currentTime + 0.08);
      var now = audioCtx.currentTime;
      g.gain.setValueAtTime(0, now);
      g.gain.linearRampToValueAtTime(0.5, now + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(g); g.connect(masterGain);
      osc.start(now); osc.stop(now + 0.15);
    } catch (e) {}
  }

  var bgmPlaying = false;
  var bgmTimer = null;
  var bgmChordIdx = 0;
  var bgmGain = null;
  var BGM_CHORDS = [
    { root: 130.81, third: 164.81, fifth: 196.00, bass: 65.41 },
    { root: 220.00, third: 261.63, fifth: 329.63, bass: 110.00 },
    { root: 174.61, third: 220.00, fifth: 261.63, bass: 87.31 },
    { root: 196.00, third: 246.94, fifth: 293.66, bass: 98.00 },
    { root: 130.81, third: 164.81, fifth: 196.00, bass: 65.41 }
  ];
  function bgmPlayChord() {
    if (!bgmPlaying || !audioCtx || !bgmGain) return;
    var chord = BGM_CHORDS[bgmChordIdx % BGM_CHORDS.length];
    var now = audioCtx.currentTime;
    function playTone(freq, type, delay, dur, vol) {
      var o = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, now + delay);
      g.gain.setValueAtTime(0, now + delay);
      g.gain.linearRampToValueAtTime(vol, now + delay + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
      o.connect(g); g.connect(bgmGain);
      o.start(now + delay); o.stop(now + delay + dur + 0.05);
    }
    playTone(chord.bass, 'triangle', 0, 1.4, 0.4);
    playTone(chord.root, 'sine', 0, 1.4, 0.35);
    playTone(chord.third, 'sine', 0.15, 1.2, 0.3);
    playTone(chord.fifth, 'sine', 0.3, 1.1, 0.28);
    var melody = [chord.root * 2, chord.third * 2, chord.fifth * 2, chord.root * 2];
    for (var m = 0; m < melody.length; m++) {
      playTone(melody[m], 'sine', 0.05 + m * 0.18, 0.25, 0.18);
    }
    bgmChordIdx++;
  }
  function bgmStart() {
    if (bgmPlaying || !audioCtx) return;
    try {
      bgmGain = audioCtx.createGain();
      bgmGain.gain.value = soundEnabled ? 0.35 : 0;
      bgmGain.connect(audioCtx.destination);
    } catch (e) { return; }
    bgmPlaying = true;
    bgmChordIdx = 0;
    bgmPlayChord();
    bgmTimer = setInterval(bgmPlayChord, 1500);
  }
  function bgmStop() {
    bgmPlaying = false;
    if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
    try { if (bgmGain) { bgmGain.disconnect(); bgmGain = null; } } catch (e) {}
  }

  // ==================== 小鸟 ====================
  var bird = {
    x: canvas.width * 0.25,
    y: canvas.height * 0.4,
    r: 20,
    vy: 0,
    gravity: 0.5,
    flapV: -8,
    rot: 0,
    rotSpeed: 0.08,
    maxFall: 10,
    wingPhase: 0,
    wingSpeed: 0.25,
    reset: function() {
      this.y = canvas.height * 0.4;
      this.vy = 0; this.rot = 0; this.wingPhase = 0;
    },
    flap: function() { this.vy = this.flapV; this.wingPhase = 0; },
    update: function() {
      this.vy += this.gravity;
      if (this.vy > this.maxFall) this.vy = this.maxFall;
      this.y += this.vy;
      if (this.vy < 0) this.rot = -0.5;
      else this.rot = Math.min(this.rot + this.rotSpeed, 1.5);
      this.wingPhase += this.wingSpeed;
    },
    offScreen: function() {
      return this.y + this.r > canvas.height - 80 || this.y - this.r < 0;
    },
    draw: function(c) {
      var sk = SKINS[currentSkin] || SKINS[0];
      if (!sk) return;
      c.save();
      c.translate(this.x, this.y);
      c.rotate(this.rot);
      var r = this.r;
      var wingFlap = Math.sin(this.wingPhase) * 8;
      var legSwing = Math.sin(this.wingPhase * 1.5) * 3;

      c.strokeStyle = sk.leg; c.lineWidth = 3; c.lineCap = 'round';
      c.beginPath(); c.moveTo(-4, r * 0.7); c.lineTo(-7 + legSwing, r * 1.8); c.stroke();
      c.beginPath(); c.moveTo(4, r * 0.7); c.lineTo(7 - legSwing, r * 1.8); c.stroke();
      c.strokeStyle = sk.beak; c.lineWidth = 2.5;
      var toeY = r * 1.8;
      [[-7 + legSwing, -3], [7 - legSwing, 3]].forEach(function(p) {
        c.beginPath();
        c.moveTo(p[0], toeY); c.lineTo(p[0] - 3, toeY + 5);
        c.moveTo(p[0], toeY); c.lineTo(p[0], toeY + 6);
        c.moveTo(p[0], toeY); c.lineTo(p[0] + 3, toeY + 5);
        c.stroke();
      });

      c.fillStyle = sk.tail;
      c.beginPath();
      c.moveTo(-r, 2); c.lineTo(-r * 1.7, -8); c.lineTo(-r * 1.7, 12);
      c.closePath(); c.fill();
      c.strokeStyle = sk.beak; c.lineWidth = 1.5; c.stroke();

      var wingY = -wingFlap;
      var wingGrad = c.createLinearGradient(-10, wingY - 16, 10, wingY + 16);
      wingGrad.addColorStop(0, sk.wing[0]); wingGrad.addColorStop(0.5, sk.wing[1]); wingGrad.addColorStop(1, sk.wing[2]);
      c.fillStyle = wingGrad;
      c.save(); c.translate(-2, wingY); c.rotate(-0.35); c.scale(1.35, 0.7);
      c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
      c.restore();
      c.strokeStyle = sk.leg; c.lineWidth = 1.5;
      c.save(); c.translate(-2, wingY); c.rotate(-0.35); c.scale(1.35, 0.7);
      c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke();
      c.restore();

      var bodyGrad = c.createRadialGradient(-4, -4, 2, 0, 0, r * 1.2);
      bodyGrad.addColorStop(0, sk.body[0]); bodyGrad.addColorStop(0.4, sk.body[1]); bodyGrad.addColorStop(1, sk.body[2]);
      c.fillStyle = bodyGrad;
      c.beginPath(); c.ellipse ? c.ellipse(0, 0, r * 1.15, r, 0, 0, Math.PI * 2) : c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = sk.body[2]; c.lineWidth = 2;
      c.beginPath(); c.ellipse ? c.ellipse(0, 0, r * 1.15, r, 0, 0, Math.PI * 2) : c.arc(0, 0, r, 0, Math.PI * 2);
      c.stroke();

      c.fillStyle = sk.belly;
      c.beginPath(); c.ellipse ? c.ellipse(3, 7, r * 0.75, r * 0.6, 0, 0, Math.PI * 2) : c.arc(3, 7, r * 0.6, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = '#FFFFFF';
      c.beginPath(); c.arc(7, -6, 7, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#E0E0E0'; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = '#212121';
      c.beginPath(); c.arc(9, -6, 3.5, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#FFFFFF';
      c.beginPath(); c.arc(10, -7, 1.3, 0, Math.PI * 2); c.fill();

      var beakGrad = c.createLinearGradient(14, -2, 14, 6);
      beakGrad.addColorStop(0, sk.beak); beakGrad.addColorStop(1, sk.beak);
      c.fillStyle = beakGrad;
      c.beginPath();
      c.moveTo(14, -1); c.lineTo(r * 1.5, -3); c.lineTo(r * 1.5 + 2, 0);
      c.lineTo(r * 1.5, 4); c.lineTo(14, 3); c.closePath(); c.fill();
      c.strokeStyle = sk.beak; c.lineWidth = 1; c.stroke();

      c.restore();
    }
  };
  console.log('[OK] Bird init');

  // ==================== 分享 ====================
  try {
    if (wx.showShareMenu) wx.showShareMenu({ withShareTicket: true });
  } catch (e) {}
  try {
    wx.onShareAppMessage(function() {
      var title = score > 0 ? '我在Flappy Bird得了' + score + '分！来挑战吧！' : 'Flappy Bird - 经典飞行挑战';
      return { title: title, imageUrl: '' };
    });
  } catch (e) { console.log('[WARN] share init fail:', e.message); }

  // ==================== 管道 ====================
  var pipes = [];
  var PW = 60;
  var PGAP = 280;
  var PSPEED = 2.5;
  var PINT = 1800;
  var lastPipe = 0;
  var GROUND_H = 80;
  var groundOffset = 0;

  function resetPipes() {
    pipes = []; lastPipe = 0; groundOffset = 0;
    addPipe(true);
  }
  function addPipe(isFirst) {
    var safeGap = Math.min(PGAP, canvas.height - GROUND_H - 160);
    if (safeGap < 140) safeGap = 140;
    var gap = safeGap;
    var maxH = canvas.height - GROUND_H - gap - 80 * 2;
    if (maxH < 20) maxH = 20;
    var topH;
    if (isFirst) topH = canvas.height * 0.3;
    else topH = 80 + Math.random() * maxH;
    var bottomY = topH + gap;
    if (bottomY > canvas.height - GROUND_H - 40) { bottomY = canvas.height - GROUND_H - 40; topH = bottomY - gap; }
    if (topH < 40) { topH = 40; bottomY = topH + gap; }
    pipes.push({ x: canvas.width, topHeight: topH, bottomY: bottomY, passed: false });
    if (!isFirst && Math.random() < 0.5) {
      var type = Math.random() < 0.5 ? 'shield' : 'double';
      items.push({
        x: canvas.width + PW / 2,
        y: (topH + bottomY) / 2,
        type: type,
        r: ITEM_RADIUS,
        phase: Math.random() * Math.PI * 2
      });
    }
  }
  function updatePipes(now) {
    if (now - lastPipe > PINT) { addPipe(false); lastPipe = now; }
    groundOffset = (groundOffset + PSPEED) % 40;
    for (var i = pipes.length - 1; i >= 0; i--) {
      var p = pipes[i];
      p.x -= PSPEED;
      if (!p.passed && p.x + PW < bird.x) {
        p.passed = true;
        var addScore = doubleScoreTime > 0 ? 2 : 1;
        score += addScore;
        audioPlay([660, 880], 'triangle', 0.5);
        if (doubleScoreTime > 0) spawnScorePop(bird.x, bird.y - 30);
      }
      if (p.x + PW < 0) pipes.splice(i, 1);
    }
    for (var j = items.length - 1; j >= 0; j--) {
      items[j].x -= PSPEED;
      items[j].phase += 0.15;
      if (items[j].x + ITEM_RADIUS < 0) items.splice(j, 1);
    }
    if (doubleScoreTime > 0) doubleScoreTime--;
  }
  function checkCollision() {
    for (var i = 0; i < pipes.length; i++) {
      var p = pipes[i];
      if (bird.x + bird.r > p.x && bird.x - bird.r < p.x + PW) {
        var topCap = p.topHeight - 20;
        var bottomCap = p.bottomY + 20;
        if (bird.y - bird.r < topCap || bird.y + bird.r > bottomCap) return true;
      }
    }
    return false;
  }
  function checkItemPickup() {
    for (var i = items.length - 1; i >= 0; i--) {
      var it = items[i];
      var dx = bird.x - it.x;
      var dy = bird.y - it.y;
      if (dx * dx + dy * dy < (bird.r + it.r) * (bird.r + it.r)) {
        items.splice(i, 1);
        if (it.type === 'shield') {
          shieldCount++;
          audioPlay([523, 659, 784], 'sine', 0.6);
          spawnFeathers(bird.x, bird.y);
        } else {
          doubleScoreTime = 600;
          audioPlay([660, 880, 990], 'triangle', 0.6);
          spawnFeathers(bird.x, bird.y);
        }
      }
    }
  }
  function drawPipes(c) {
    for (var i = 0; i < pipes.length; i++) {
      var p = pipes[i];
      drawPipeBody(c, p.x, 0, p.topHeight);
      drawPipeCap(c, p.x - 4, p.topHeight - 20, PW + 8, 20);
      var bottomH = canvas.height - p.bottomY - GROUND_H;
      if (bottomH > 0) drawPipeBody(c, p.x, p.bottomY, bottomH);
      drawPipeCap(c, p.x - 4, p.bottomY, PW + 8, 20);
    }
  }
  function drawItems(c) {
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var bob = Math.sin(it.phase) * 4;
      var y = it.y + bob;
      var pulse = 0.9 + Math.sin(it.phase * 2) * 0.1;
      c.save();
      c.translate(it.x, y);
      c.scale(pulse, pulse);
      if (it.type === 'shield') {
        var g = c.createRadialGradient(0, 0, 2, 0, 0, it.r + 2);
        g.addColorStop(0, '#81D4FA'); g.addColorStop(1, '#0277BD');
        c.fillStyle = g;
        c.beginPath(); c.arc(0, 0, it.r, 0, Math.PI * 2); c.fill();
        c.strokeStyle = '#01579B'; c.lineWidth = 2;
        c.beginPath(); c.arc(0, 0, it.r, 0, Math.PI * 2); c.stroke();
        c.fillStyle = '#FFF';
        c.font = 'bold 14px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('🛡', 0, 1);
      } else {
        var g2 = c.createRadialGradient(0, 0, 2, 0, 0, it.r + 2);
        g2.addColorStop(0, '#FFF59D'); g2.addColorStop(1, '#FFA000');
        c.fillStyle = g2;
        c.beginPath(); c.arc(0, 0, it.r, 0, Math.PI * 2); c.fill();
        c.strokeStyle = '#E65100'; c.lineWidth = 2;
        c.beginPath(); c.arc(0, 0, it.r, 0, Math.PI * 2); c.stroke();
        c.fillStyle = '#FFF';
        c.font = 'bold 14px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('×2', 0, 1);
      }
      c.restore();
    }
    if (shieldCount > 0 || doubleScoreTime > 0) {
      var y = 120;
      if (shieldCount > 0) {
        c.fillStyle = 'rgba(2,119,189,0.85)';
        roundRect(c, 10, y, 70, 32, 8); c.fill();
        c.fillStyle = '#FFF'; c.font = 'bold 14px sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillText('🛡 ×' + shieldCount, 18, y + 16);
      }
      if (doubleScoreTime > 0) {
        var remain = Math.ceil(doubleScoreTime / 60);
        var dx = shieldCount > 0 ? 90 : 10;
        c.fillStyle = 'rgba(255,160,0,0.85)';
        roundRect(c, dx, y, 90, 32, 8); c.fill();
        c.fillStyle = '#FFF'; c.font = 'bold 14px sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillText('×2 ' + remain + 's', dx + 8, y + 16);
      }
    }
  }
  function drawPipeBody(c, x, y, h) {
    if (h <= 0) return;
    var g = c.createLinearGradient(x, 0, x + PW, 0);
    g.addColorStop(0, '#2E7D32'); g.addColorStop(0.4, '#A5D6A7'); g.addColorStop(1, '#1B5E20');
    c.fillStyle = g; c.fillRect(x, y, PW, h);
    c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(x + PW * 0.25, y, 3, h);
    c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(x + PW - 5, y, 4, h);
    c.strokeStyle = '#1B5E20'; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, PW - 1, h - 1);
  }
  function drawPipeCap(c, x, y, w, h) {
    c.fillStyle = '#2E7D32'; c.fillRect(x, y, w, h);
    var g = c.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, '#1B5E20'); g.addColorStop(0.5, '#81C784'); g.addColorStop(1, '#1B5E20');
    c.fillStyle = g; c.fillRect(x + 2, y + 2, w - 4, h - 4);
    c.strokeStyle = '#1B5E20'; c.lineWidth = 2; c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }
  function drawGround(c) {
    var gh = GROUND_H;
    c.fillStyle = '#4CAF50';
    c.fillRect(0, canvas.height - gh, canvas.width, 14);
    c.fillStyle = '#388E3C';
    for (var i = -groundOffset; i < canvas.width; i += 8) {
      var h = 4 + ((i * 7) % 5);
      c.fillRect(i, canvas.height - gh + 14 - h, 3, h);
    }
    c.fillStyle = '#6D4C41';
    c.fillRect(0, canvas.height - gh + 14, canvas.width, gh - 14);
    c.fillStyle = '#5D4037';
    for (var j = -groundOffset; j < canvas.width; j += 40) {
      c.fillRect(j, canvas.height - gh + 20, 22, 4);
      c.fillRect(j + 10, canvas.height - gh + 32, 18, 3);
      c.fillRect(j + 5, canvas.height - gh + 46, 20, 4);
    }
  }
  console.log('[OK] Pipes init');

  // ==================== 粒子 ====================
  var particles = [];
  function spawnFeathers(x, y) {
    var colors = ['#FFD54F', '#FF8F00', '#FF6F00', '#FFF176', '#FFB300'];
    for (var i = 0; i < 20; i++) {
      var angle = Math.random() * Math.PI * 2;
      var speed = 2 + Math.random() * 4;
      particles.push({
        x: x, y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2,
        life: 60 + Math.random() * 30,
        maxLife: 90,
        color: colors[Math.floor(Math.random() * colors.length)],
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.3
      });
    }
  }
  function spawnScorePop(x, y) {
    particles.push({ x: x, y: y, vx: 0, vy: -1.5, life: 50, maxLife: 50, isScore: true });
  }
  function updateParticles() {
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.x += p.vx; p.y += p.vy;
      if (!p.isScore) { p.vy += 0.15; p.vx *= 0.99; p.rot += p.rotSpeed; }
      p.life--;
      if (p.life <= 0) particles.splice(i, 1);
    }
  }
  function drawParticles(c) {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      c.globalAlpha = Math.max(0, p.life / p.maxLife);
      if (p.isScore) {
        c.fillStyle = '#FFC107';
        c.font = 'bold 24px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.strokeStyle = '#FFF'; c.lineWidth = 3;
        c.strokeText('+1', p.x, p.y);
        c.fillText('+1', p.x, p.y);
      } else {
        c.save();
        c.translate(p.x, p.y); c.rotate(p.rot);
        c.fillStyle = p.color;
        c.fillRect(-1, -8, 2, 16);
        c.restore();
      }
      c.globalAlpha = 1;
    }
  }
  console.log('[OK] Particles init');

  // ==================== 排行榜 ====================
  var leaderboard = [];
  function loadLocalRank() {
    try {
      var list = wx.getStorageSync('flappy_leaderboard') || [];
      leaderboard = list.map(function(item, idx) {
        return { rank: idx + 1, score: item.score, nickName: item.nickName || '本地玩家' };
      });
    } catch (e) { leaderboard = []; }
  }
  function saveScore(score) {
    if (!score || score <= 0) return;
    try {
      var list = wx.getStorageSync('flappy_leaderboard') || [];
      list.push({ score: score, nickName: '本地玩家', timestamp: Date.now() });
      list.sort(function(a, b) { return b.score - a.score; });
      if (list.length > 10) list = list.slice(0, 10);
      wx.setStorageSync('flappy_leaderboard', list);
    } catch (e) {}
  }

  // ==================== 绘制辅助 ====================
  function roundRect(c, x, y, w, h, r) {
    if (r > w / 2) r = w / 2; if (r > h / 2) r = h / 2;
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y);
    c.lineTo(x + w, y + r); c.lineTo(x + w, y + h - r);
    c.lineTo(x + w - r, y + h); c.lineTo(x + r, y + h);
    c.lineTo(x, y + h - r); c.lineTo(x, y + r);
    c.closePath();
  }
  function drawBtn(c, r, color, text, subColor) {
    var g = c.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    g.addColorStop(0, color); g.addColorStop(1, subColor || color);
    c.fillStyle = g;
    roundRect(c, r.x, r.y, r.w, r.h, 10); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 1;
    roundRect(c, r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1, 10); c.stroke();
    c.fillStyle = '#FFF'; c.font = 'bold 16px sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, r.x + r.w / 2, r.y + r.h / 2);
  }

  // ==================== 主循环 ====================
  console.log('[OK] 所有模块初始化完成, 开始主循环');

  function drawBackground(c) {
    // 天空
    var g = c.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0, '#29B6F6'); g.addColorStop(0.4, '#4FC3F7'); g.addColorStop(1, '#B3E5FC');
    c.fillStyle = g; c.fillRect(0, 0, canvas.width, canvas.height);

    // 太阳
    var sunX = canvas.width - 80, sunY = 90;
    c.fillStyle = 'rgba(255,241,118,0.3)';
    c.beginPath(); c.arc(sunX, sunY, 60, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#FFF176';
    c.beginPath(); c.arc(sunX, sunY, 28, 0, Math.PI * 2); c.fill();

    // 远山
    c.fillStyle = 'rgba(74, 124, 74, 0.45)';
    var mtnBase = canvas.height - GROUND_H - 30;
    c.beginPath(); c.moveTo(0, mtnBase);
    for (var mx = 0; mx <= canvas.width + 100; mx += 80) {
      var peak = mtnBase - 40 - Math.sin(mx * 0.015) * 30 - ((mx * 13) % 25);
      c.lineTo(mx, peak);
    }
    c.lineTo(canvas.width, mtnBase); c.closePath(); c.fill();

    // 云
    var t = Date.now() / 1000;
    var clouds = [
      { x: (t * 12 + 100) % (canvas.width + 200) - 100, y: 60, w: 90, a: 0.55 },
      { x: (t * 18 + 300) % (canvas.width + 200) - 100, y: 130, w: 70, a: 0.7 },
      { x: (t * 10 + 500) % (canvas.width + 200) - 100, y: 200, w: 110, a: 0.45 },
      { x: (t * 22 + 800) % (canvas.width + 200) - 100, y: 80, w: 60, a: 0.8 },
      { x: (t * 14 + 200) % (canvas.width + 200) - 100, y: 260, w: 80, a: 0.5 }
    ];
    for (var i = 0; i < clouds.length; i++) {
      var cc = clouds[i];
      c.fillStyle = 'rgba(255,255,255,' + cc.a + ')';
      c.beginPath();
      c.arc(cc.x, cc.y, cc.w * 0.3, 0, Math.PI * 2);
      c.arc(cc.x + cc.w * 0.25, cc.y - cc.w * 0.12, cc.w * 0.32, 0, Math.PI * 2);
      c.arc(cc.x + cc.w * 0.5, cc.y - cc.w * 0.05, cc.w * 0.35, 0, Math.PI * 2);
      c.arc(cc.x + cc.w * 0.7, cc.y + cc.w * 0.02, cc.w * 0.28, 0, Math.PI * 2);
      c.fill();
    }
  }

  function drawUI() {
    uiButtons = [];
    var c = ctx;

    if (state === STATE.READY) {
      drawBackground(c);
      drawPipes(c);
      drawGround(c);
      drawItems(c);
      drawParticles(c);
      bird.draw(c);

      var bob = Math.sin(frameCount * 0.1) * 6;
      c.fillStyle = '#FFF'; c.font = 'bold 38px sans-serif'; c.textAlign = 'center';
      c.strokeStyle = '#000'; c.lineWidth = 5;
      c.strokeText('Flappy Bird', canvas.width / 2, canvas.height * 0.22);
      c.fillText('Flappy Bird', canvas.width / 2, canvas.height * 0.22);
      c.fillStyle = '#212121'; c.font = 'bold 18px sans-serif';
      c.fillText('点击屏幕开始', canvas.width / 2, canvas.height * 0.35 + bob);
      c.font = '15px sans-serif'; c.fillStyle = '#5D4037';
      c.fillText('最高分: ' + bestScore, canvas.width / 2, canvas.height * 0.4);

      // 皮肤按钮
      var skx = 16, sky = 16;
      c.fillStyle = 'rgba(0,0,0,0.35)';
      roundRect(c, skx, sky, 44, 44, 12); c.fill();
      c.fillStyle = '#FFF'; c.font = '11px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('皮肤', skx + 22, sky + 14);
      c.font = 'bold 11px sans-serif';
      c.fillText(SKINS[currentSkin].name, skx + 22, sky + 30);
      uiButtons.push({ x: skx, y: sky, w: 44, h: 44, action: 'shop' });

      // 音效按钮（皮肤下方）
      var sx = 16, sy = sky + 44 + 8;
      c.fillStyle = 'rgba(0,0,0,0.35)';
      roundRect(c, sx, sy, 44, 44, 12); c.fill();
      c.fillStyle = '#FFF'; c.font = '22px sans-serif'; c.textBaseline = 'middle';
      c.fillText(soundEnabled ? '🔊' : '🔇', sx + 22, sy + 22);
      uiButtons.push({ x: sx, y: sy, w: 44, h: 44, action: 'sound' });

    } else if (state === STATE.PLAYING) {
      drawBackground(c);
      drawPipes(c);
      drawGround(c);
      drawItems(c);
      drawParticles(c);
      bird.draw(c);

      if (score > 0) {
        c.fillStyle = '#FFF'; c.font = 'bold 48px sans-serif'; c.textAlign = 'center';
        c.strokeStyle = '#000'; c.lineWidth = 5;
        c.strokeText(score, canvas.width / 2, 80);
        c.fillText(score, canvas.width / 2, 80);
      }
      var sx2 = canvas.width - 60, sy2 = 16;
      c.fillStyle = 'rgba(0,0,0,0.35)';
      roundRect(c, sx2, sy2, 44, 44, 12); c.fill();
      c.fillStyle = '#FFF'; c.font = '22px sans-serif'; c.textBaseline = 'middle';
      c.fillText(soundEnabled ? '🔊' : '🔇', sx2 + 22, sy2 + 22);
      uiButtons.push({ x: sx2, y: sy2, w: 44, h: 44, action: 'sound' });

    } else if (state === STATE.GAME_OVER) {
      drawBackground(c);
      drawPipes(c);
      drawGround(c);
      drawItems(c);
      drawParticles(c);
      drawParticles(c);
      bird.draw(c);

      stateAnim = Math.min(1, stateAnim + 0.05);
      var a = stateAnim;
      c.fillStyle = 'rgba(0,0,0,' + (0.55 * a) + ')';
      c.fillRect(0, 0, canvas.width, canvas.height);

      var scl = 0.6 + a * 0.4;
      var tx = canvas.width / 2;
      var ph = 500;
      var ty = canvas.height * 0.2 + ph * scl / 2;
      var pw = canvas.width * 0.8;
      var bw = pw - 60, bh = 44;

      c.save();
      c.translate(tx, ty);
      c.scale(scl, scl);
      c.fillStyle = '#FFF';
      roundRect(c, -pw / 2, -ph / 2, pw, ph, 18); c.fill();

      c.fillStyle = '#E53935'; c.font = 'bold 28px sans-serif'; c.textAlign = 'center';
      c.fillText('游戏结束', 0, -ph / 2 + 48);
      c.font = 'bold 22px sans-serif'; c.fillStyle = '#2196F3';
      c.fillText('得分: ' + score, 0, -ph / 2 + 108);
      c.font = 'bold 18px sans-serif'; c.fillStyle = '#757575';
      c.fillText('最高分: ' + bestScore, 0, -ph / 2 + 140);
      if (isNewRecord) {
        c.fillStyle = '#FFD700'; c.font = 'bold 22px sans-serif';
        c.fillText('新纪录！', 0, -ph / 2 + 175);
      }

      var rewLocal = { x: -bw / 2, y: ph / 2 - 230, w: bw, h: bh };
      drawBtn(c, rewLocal, '#FF6F00', '看广告复活', '#E65100');
      var rbLocal = { x: -bw / 2, y: ph / 2 - 170, w: bw, h: bh };
      drawBtn(c, rbLocal, '#4CAF50', '重新开始', '#2E7D32');
      var rankLocal = { x: -bw / 2, y: ph / 2 - 110, w: bw, h: bh };
      drawBtn(c, rankLocal, '#FF9800', '排行榜', '#F57C00');
      var shareLocal = { x: -bw / 2, y: ph / 2 - 50, w: bw, h: bh };
      drawBtn(c, shareLocal, '#2196F3', '分享给好友', '#1565C0');

      c.restore();

      uiButtons.push({ x: tx + rewLocal.x * scl, y: ty + rewLocal.y * scl, w: rewLocal.w * scl, h: rewLocal.h * scl, action: 'rewarded' });
      uiButtons.push({ x: tx + rbLocal.x * scl, y: ty + rbLocal.y * scl, w: rbLocal.w * scl, h: rbLocal.h * scl, action: 'restart' });
      uiButtons.push({ x: tx + rankLocal.x * scl, y: ty + rankLocal.y * scl, w: rankLocal.w * scl, h: rankLocal.h * scl, action: 'rank' });
      uiButtons.push({ x: tx + shareLocal.x * scl, y: ty + shareLocal.y * scl, w: shareLocal.w * scl, h: shareLocal.h * scl, action: 'share' });

    } else if (state === STATE.LEADERBOARD) {
      drawBackground(c);
      drawPipes(c);
      drawGround(c);
      drawItems(c);
      bird.draw(c);

      c.fillStyle = 'rgba(0,0,0,0.7)'; c.fillRect(0, 0, canvas.width, canvas.height);
      var pw2 = canvas.width * 0.88, ph2 = canvas.height * 0.72;
      var px2 = (canvas.width - pw2) / 2, py2 = (canvas.height - ph2) / 2;
      c.fillStyle = '#FFF';
      roundRect(c, px2, py2, pw2, ph2, 16); c.fill();

      c.fillStyle = '#FF9800'; c.font = 'bold 26px sans-serif'; c.textAlign = 'center';
      c.fillText('排行榜', canvas.width / 2, py2 + 40);
      c.strokeStyle = '#EEEEEE'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(px2 + 20, py2 + 58); c.lineTo(px2 + pw2 - 20, py2 + 58); c.stroke();

      var top = py2 + 76, rh = 42;
      if (leaderboard.length === 0) {
        c.fillStyle = '#9E9E9E'; c.font = '16px sans-serif';
        c.fillText('暂无记录，快去挑战吧！', canvas.width / 2, py2 + ph2 / 2);
      } else {
        for (var i = 0; i < leaderboard.length; i++) {
          var item = leaderboard[i];
          var ry = top + i * rh;
          var medal = i === 0 ? '1' : i === 1 ? '2' : i === 2 ? '3' : '';
          var bg = i === 0 ? '#FFF8E1' : i === 1 ? '#F5F5F5' : i === 2 ? '#FBE9E7' : '#FAFAFA';
          c.fillStyle = bg;
          roundRect(c, px2 + 14, ry - 18, pw2 - 28, rh - 4, 8); c.fill();
          var color = i === 0 ? '#FFD700' : i === 1 ? '#9E9E9E' : i === 2 ? '#CD7F32' : '#757575';
          c.font = 'bold 18px sans-serif'; c.fillStyle = color; c.textAlign = 'left';
          c.fillText(medal || ('#' + item.rank), px2 + 28, ry + 6);
          c.font = '15px sans-serif'; c.fillStyle = '#333';
          c.fillText((item.nickName || '匿名').slice(0, 12), px2 + 80, ry + 6);
          c.font = 'bold 16px sans-serif'; c.fillStyle = '#2196F3'; c.textAlign = 'right';
          c.fillText('' + item.score, px2 + pw2 - 28, ry + 6);
        }
      }
      var bw2 = pw2 / 2 - 28, bh2 = 44;
      var close = { x: px2 + 20, y: py2 + ph2 - 60, w: bw2, h: bh2, action: 'close' };
      drawBtn(c, close, '#9E9E9E', '返回', '#616161'); uiButtons.push(close);
      var refresh = { x: px2 + pw2 / 2 + 8, y: py2 + ph2 - 60, w: bw2, h: bh2, action: 'refresh' };
      drawBtn(c, refresh, '#4CAF50', '刷新', '#2E7D32'); uiButtons.push(refresh);

    } else if (state === STATE.SHOP) {
      drawBackground(c);
      drawPipes(c);
      drawGround(c);
      bird.draw(c);

      c.fillStyle = 'rgba(0,0,0,0.7)'; c.fillRect(0, 0, canvas.width, canvas.height);
      var pw3 = canvas.width * 0.92, ph3 = canvas.height * 0.82;
      var px3 = (canvas.width - pw3) / 2, py3 = (canvas.height - ph3) / 2;
      c.fillStyle = '#FFF';
      roundRect(c, px3, py3, pw3, ph3, 16); c.fill();

      c.fillStyle = '#FF9800'; c.font = 'bold 26px sans-serif'; c.textAlign = 'center';
      c.fillText('皮肤商店', canvas.width / 2, py3 + 40);
      c.strokeStyle = '#EEEEEE'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(px3 + 20, py3 + 58); c.lineTo(px3 + pw3 - 20, py3 + 58); c.stroke();

      c.font = '13px sans-serif'; c.fillStyle = '#757575';
      c.fillText('最高分解锁：' + bestScore + ' 分', canvas.width / 2, py3 + 80);

      var cols = 2;
      var cardW = (pw3 - 40 - 20) / cols;
      var cardH = 80;
      var startY = py3 + 100;

      for (var i = 0; i < SKINS.length; i++) {
        var sk = SKINS[i];
        var col = i % cols;
        var row = Math.floor(i / cols);
        var cx = px3 + 20 + col * (cardW + 20);
        var cy = startY + row * (cardH + 14);
        var unlocked = bestScore >= sk.unlockScore;
        var selected = currentSkin === i;

        c.fillStyle = selected ? '#E3F2FD' : unlocked ? '#FAFAFA' : '#F5F5F5';
        roundRect(c, cx, cy, cardW, cardH, 10); c.fill();
        c.strokeStyle = selected ? '#2196F3' : '#E0E0E0'; c.lineWidth = selected ? 3 : 1;
        roundRect(c, cx + 0.5, cy + 0.5, cardW - 1, cardH - 1, 10); c.stroke();

        var px = cx + 20, py = cy + cardH / 2;
        c.save(); c.translate(px, py); c.scale(1.4, 1.4);
        c.fillStyle = sk.body[0];
        c.beginPath(); c.arc(0, 0, 12, 0, Math.PI * 2); c.fill();
        c.fillStyle = sk.body[1];
        c.beginPath(); c.arc(-3, -3, 9, 0, Math.PI * 2); c.fill();
        c.fillStyle = sk.wing[1];
        c.beginPath(); c.arc(-2, 0, 7, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#FFF';
        c.beginPath(); c.arc(4, -3, 4, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#222';
        c.beginPath(); c.arc(5, -3, 2, 0, Math.PI * 2); c.fill();
        c.fillStyle = sk.beak;
        c.fillRect(10, -2, 6, 3);
        c.restore();

        c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillStyle = '#212121'; c.font = 'bold 14px sans-serif';
        c.fillText(sk.name, cx + 48, cy + 25);
        if (unlocked) {
          c.fillStyle = selected ? '#1976D2' : '#4CAF50'; c.font = '11px sans-serif';
          c.fillText(selected ? '✓ 使用中' : '点击使用', cx + 48, cy + 50);
        } else {
          c.fillStyle = '#9E9E9E'; c.font = '11px sans-serif';
          c.fillText('🔒 ' + sk.unlockScore + '分解锁', cx + 48, cy + 50);
        }

        var cardAction = { x: cx, y: cy, w: cardW, h: cardH, action: 'skin_' + i };
        uiButtons.push(cardAction);
      }

      var bbw = pw3 - 40, bbh = 44;
      var close2 = { x: px3 + 20, y: py3 + ph3 - bbh - 18, w: bbw, h: bbh, action: 'close' };
      drawBtn(c, close2, '#9E9E9E', '返回游戏', '#616161'); uiButtons.push(close2);
    }
  }

  function loop() {
    frameCount++;
    try {
      if (state === STATE.PLAYING) {
        bird.update();
        updatePipes(Date.now());
        checkItemPickup();
        if (checkCollision() || bird.offScreen()) {
          if (shieldCount > 0 && !bird.offScreen()) {
            shieldCount--;
            bird.vy = bird.flapV;
            audioPlay([880, 659, 523], 'sine', 0.7);
            spawnFeathers(bird.x, bird.y);
          } else {
            state = STATE.GAME_OVER;
            stateAnim = 0;
            audioPlay([200, 120, 60], 'sawtooth', 0.7);
            audioPlay([400, 300, 200, 120], 'triangle', 0.7);
            if (score > bestScore) {
              var oldBest = bestScore;
              bestScore = score;
              try { wx.setStorageSync('flappy_best', bestScore); } catch (e) {}
              isNewRecord = true;
              setTimeout(function() { audioPlay([523, 659, 784, 1047], 'sine', 0.8); }, 400);
              for (var ti = 0; ti < SKINS.length; ti++) {
                if (SKINS[ti].unlockScore > oldBest && SKINS[ti].unlockScore <= bestScore) {
                  setTimeout(function() {
                    try { wx.showToast({ title: '🎉 解锁新皮肤！', icon: 'none' }); } catch (e2) {}
                  }, 800);
                }
              }
            }
            saveScore(score);
            spawnFeathers(bird.x, bird.y);
          }
        }
      } else if (state === STATE.READY) {
        bird.y = canvas.height * 0.4 + Math.sin(frameCount * 0.05) * 8;
      } else if (state === STATE.GAME_OVER) {
        if (!bird.offScreen()) { bird.vy += 0.5; bird.y += bird.vy; }
      }
      updateParticles();
      drawUI();
    } catch (e) {
      console.error('[loop 错误]', e.message, e.stack);
    }
    requestAnimationFrame(loop);
  }

  // ==================== 触摸 ====================
  wx.onTouchStart(function(e) {
    try {
      if (audioCtx && audioCtx.state === 'suspended') { audioCtx.resume(); }
      bgmStart();
    } catch (e2) {}

    var touch = e && e.touches && e.touches[0];
    var x = touch ? touch.clientX : canvas.width / 2;
    var y = touch ? touch.clientY : canvas.height / 2;

    if (state === STATE.LEADERBOARD) {
      for (var i = 0; i < uiButtons.length; i++) {
        var r = uiButtons[i];
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
          if (r.action === 'close') { state = STATE.GAME_OVER; audioPlay([800], 'sine', 0.4); }
          else if (r.action === 'refresh') { loadLocalRank(); audioPlay([800], 'sine', 0.4); }
          return;
        }
      }
      return;
    }

    if (state === STATE.SHOP) {
      for (var si = 0; si < uiButtons.length; si++) {
        var sr = uiButtons[si];
        if (x >= sr.x && x <= sr.x + sr.w && y >= sr.y && y <= sr.y + sr.h) {
          if (sr.action === 'close') { state = STATE.READY; audioPlay([800], 'sine', 0.4); }
          else if (sr.action.indexOf('skin_') === 0) {
            var skIdx = parseInt(sr.action.split('_')[1], 10);
            if (bestScore >= SKINS[skIdx].unlockScore) {
              currentSkin = skIdx;
              try { wx.setStorageSync('flappy_skin', currentSkin); } catch (e) {}
              audioPlay([880, 1047], 'sine', 0.5);
            } else {
              try { wx.showToast({ title: '需要' + SKINS[skIdx].unlockScore + '分解锁', icon: 'none' }); } catch (e2) {}
              audioPlay([300, 200], 'square', 0.4);
            }
          }
          return;
        }
      }
      return;
    }

    if (state === STATE.READY) {
      for (var j = 0; j < uiButtons.length; j++) {
        var r2 = uiButtons[j];
        if (x >= r2.x && x <= r2.x + r2.w && y >= r2.y && y <= r2.y + r2.h && r2.action === 'shop') {
          state = STATE.SHOP; audioPlay([800], 'sine', 0.4); return;
        }
        if (x >= r2.x && x <= r2.x + r2.w && y >= r2.y && y <= r2.y + r2.h && r2.action === 'sound') {
          soundEnabled = !soundEnabled;
          if (masterGain) masterGain.gain.value = soundEnabled ? 0.3 : 0;
          if (bgmGain) bgmGain.gain.value = soundEnabled ? 0.35 : 0;
          if (soundEnabled) bgmStart(); else bgmStop();
          return;
        }
      }
      state = STATE.PLAYING;
      score = 0;
      bird.reset();
      resetPipes();
      particles = []; items = [];
      shieldCount = 0; doubleScoreTime = 0;
      audioFlap();
      loadLocalRank();
    } else if (state === STATE.PLAYING) {
      bird.flap();
      audioFlap();
    } else if (state === STATE.GAME_OVER) {
      for (var k = 0; k < uiButtons.length; k++) {
        var r3 = uiButtons[k];
        if (x >= r3.x && x <= r3.x + r3.w && y >= r3.y && y <= r3.y + r3.h) {
          if (r3.action === 'restart') {
            state = STATE.READY; score = 0; isNewRecord = false; stateAnim = 0;
            bird.reset(); pipes = []; particles = []; items = [];
            shieldCount = 0; doubleScoreTime = 0;
            audioPlay([800], 'sine', 0.4);
          } else if (r3.action === 'rank') {
            state = STATE.LEADERBOARD;
            loadLocalRank();
            audioPlay([800], 'sine', 0.4);
          } else if (r3.action === 'rewarded') {
            state = STATE.PLAYING;
            bird.y = canvas.height * 0.35;
            bird.vy = bird.flapV;
            pipes = []; particles = []; items = [];
            doubleScoreTime = 0;
            audioFlap();
          } else if (r3.action === 'share') {
            try {
              wx.shareAppMessage({
                title: score > 0 ? '我在Flappy Bird得了' + score + '分！来挑战吧！' : 'Flappy Bird - 经典飞行挑战',
                imageUrl: ''
              });
            } catch (e) {
              try { wx.showToast({ title: '点击右上角····分享', icon: 'none' }); } catch (e2) {}
            }
          }
          return;
        }
      }
    }
  });

  loop();
  console.log('[OK] 主循环启动成功！游戏运行中');

} catch (mainErr) {
  console.error('===== 游戏启动失败 =====');
  console.error(mainErr.name + ': ' + mainErr.message);
  console.error(mainErr.stack);
  try {
    ctx.fillStyle = '#FF0000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#FFF'; ctx.font = '16px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('启动错误: ' + mainErr.message, canvas.width / 2, canvas.height / 2);
  } catch (e) {}
}

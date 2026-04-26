// Core DOM references and drawing surface.
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const overlay = document.getElementById("overlay");
const screenEyebrow = document.getElementById("screenEyebrow");
const screenTitle = document.getElementById("screenTitle");
const screenText = document.getElementById("screenText");
const actionButton = document.getElementById("actionButton");

const hpFill = document.getElementById("hpFill");
const hpText = document.getElementById("hpText");
const scoreValue = document.getElementById("scoreValue");
const multiplierValue = document.getElementById("multiplierValue");
const levelValue = document.getElementById("levelValue");

const WIDTH = canvas.width;
const HEIGHT = canvas.height;

const keys = {
  left: false,
  right: false,
  fire: false,
};

// Five-stage campaign configuration.
const levelConfigs = [
  {
    name: "Level 1",
    subtitle: "Training Run",
    background: ["#13254b", "#08111f"],
    multiplier: 1,
    targetKills: 10,
    spawnRate: 1.2,
    difficultyRamp: 0.04,
    enemyTypes: [{ type: "basic", weight: 1 }],
    obstacles: [],
  },
  {
    name: "Level 2",
    subtitle: "Rapid Swarm",
    background: ["#182850", "#08111f"],
    multiplier: 1.5,
    targetKills: 16,
    spawnRate: 1.45,
    difficultyRamp: 0.06,
    enemyTypes: [{ type: "basic", weight: 0.75 }, { type: "drifter", weight: 0.25 }],
    obstacles: [],
  },
  {
    name: "Level 3",
    subtitle: "Return Fire",
    background: ["#1d234b", "#090b18"],
    multiplier: 2,
    targetKills: 22,
    spawnRate: 1.5,
    difficultyRamp: 0.08,
    enemyTypes: [
      { type: "basic", weight: 0.45 },
      { type: "fast", weight: 0.35 },
      { type: "tank", weight: 0.2 },
    ],
    obstacles: [],
  },
  {
    name: "Level 4",
    subtitle: "Hazard Circuit",
    background: ["#1b3a4b", "#08111f"],
    multiplier: 2.5,
    targetKills: 24,
    spawnRate: 1.65,
    difficultyRamp: 0.11,
    enemyTypes: [
      { type: "fast", weight: 0.4 },
      { type: "tank", weight: 0.25 },
      { type: "zigzag", weight: 0.35 },
    ],
    obstacles: [
      { x: 180, y: 210, w: 150, h: 18, axis: "x", range: 90, speed: 1.3 },
      { x: 610, y: 330, w: 170, h: 18, axis: "x", range: 110, speed: 1.5 },
    ],
  },
  {
    name: "Level 5",
    subtitle: "Boss Core",
    background: ["#3f1537", "#090b18"],
    multiplier: 3,
    targetKills: 1,
    spawnRate: 0,
    difficultyRamp: 0,
    enemyTypes: [],
    obstacles: [],
    boss: true,
  },
];

// Central mutable game state.
const game = {
  state: "menu",
  levelIndex: 0,
  score: 0,
  player: null,
  bullets: [],
  enemyBullets: [],
  enemies: [],
  particles: [],
  obstacles: [],
  backgroundStars: [],
  levelTime: 0,
  levelKills: 0,
  spawnTimer: 0,
  spawnInterval: 0.9,
  bossSpawned: false,
  lastTime: 0,
  shake: 0,
};

let audioContext;

function createPlayer() {
  return {
    x: WIDTH / 2,
    y: HEIGHT - 68,
    width: 42,
    height: 46,
    speed: 360,
    hp: 100,
    maxHp: 100,
    cooldown: 0,
    fireRate: 0.22,
    invulnerability: 0,
  };
}

function resetGame() {
  initAudio();
  game.state = "playing";
  game.levelIndex = 0;
  game.score = 0;
  game.player = createPlayer();
  game.bullets = [];
  game.enemyBullets = [];
  game.enemies = [];
  game.particles = [];
  game.levelTime = 0;
  game.levelKills = 0;
  game.spawnTimer = 0;
  game.spawnInterval = levelConfigs[0].spawnRate;
  game.bossSpawned = false;
  game.shake = 0;
  createBackgroundStars();
  setupLevel(0, true);
  hideOverlay();
}

function initAudio() {
  if (!audioContext) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioContext = new AudioContextClass();
    }
  }

  if (audioContext && audioContext.state === "suspended") {
    audioContext.resume();
  }
}

function playSound(type) {
  if (!audioContext) {
    return;
  }

  const settings = {
    shoot: { frequency: 620, duration: 0.05, gain: 0.018, sweep: 120 },
    hit: { frequency: 180, duration: 0.08, gain: 0.03, sweep: -40 },
    explosion: { frequency: 90, duration: 0.18, gain: 0.045, sweep: -55 },
    damage: { frequency: 140, duration: 0.12, gain: 0.04, sweep: -60 },
  }[type];

  if (!settings) {
    return;
  }

  const now = audioContext.currentTime;
  const oscillator = audioContext.createOscillator();
  const gainNode = audioContext.createGain();

  oscillator.type = type === "shoot" ? "square" : "sawtooth";
  oscillator.frequency.setValueAtTime(settings.frequency, now);
  oscillator.frequency.linearRampToValueAtTime(settings.frequency + settings.sweep, now + settings.duration);

  gainNode.gain.setValueAtTime(settings.gain, now);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, now + settings.duration);

  oscillator.connect(gainNode);
  gainNode.connect(audioContext.destination);
  oscillator.start(now);
  oscillator.stop(now + settings.duration);
}

// Reset every runtime collection and begin from level 1.
function setupLevel(levelIndex, silent = false) {
  const level = levelConfigs[levelIndex];
  game.levelIndex = levelIndex;
  game.levelTime = 0;
  game.levelKills = 0;
  game.spawnTimer = 0;
  game.spawnInterval = level.spawnRate || 999;
  game.enemies = [];
  game.bullets = [];
  game.enemyBullets = [];
  game.particles = [];
  game.bossSpawned = false;
  game.obstacles = (level.obstacles || []).map((obstacle) => ({
    ...obstacle,
    baseX: obstacle.x,
    baseY: obstacle.y,
    phase: Math.random() * Math.PI * 2,
  }));

  if (level.boss) {
    spawnBoss();
  }

  updateHud();

  if (!silent) {
    showOverlay(
      "STAGE CLEAR",
      `${level.name}: ${level.subtitle}`,
      "Take a breath. The next stage begins when you press continue.",
      "Continue",
      () => {
        game.state = "playing";
        hideOverlay();
      }
    );
    game.state = "paused";
  }
}

function spawnBoss() {
  game.bossSpawned = true;
  game.enemies.push({
    kind: "boss",
    x: WIDTH / 2 - 100,
    y: 75,
    width: 200,
    height: 110,
    vx: 130,
    vy: 0,
    hp: 420,
    maxHp: 420,
    fireCooldown: 1.3,
    burstCooldown: 2.6,
    pulse: 0,
    phase: 0,
  });
}

function createBackgroundStars() {
  game.backgroundStars = Array.from({ length: 80 }, () => ({
    x: Math.random() * WIDTH,
    y: Math.random() * HEIGHT,
    size: Math.random() * 2 + 1,
    speed: Math.random() * 24 + 18,
    alpha: Math.random() * 0.6 + 0.2,
  }));
}

function showOverlay(eyebrow, title, text, buttonLabel, onClick) {
  overlay.classList.add("visible");
  screenEyebrow.textContent = eyebrow;
  screenTitle.textContent = title;
  screenText.textContent = text;
  actionButton.textContent = buttonLabel;
  actionButton.onclick = onClick;
}

function hideOverlay() {
  overlay.classList.remove("visible");
}

function updateHud() {
  const player = game.player;
  hpFill.style.width = `${(player.hp / player.maxHp) * 100}%`;
  hpText.textContent = `${Math.max(0, Math.ceil(player.hp))} / ${player.maxHp}`;
  scoreValue.textContent = Math.floor(game.score);
  multiplierValue.textContent = `x${levelConfigs[game.levelIndex].multiplier}`;
  levelValue.textContent = `${game.levelIndex + 1}`;
}

function chooseEnemyType() {
  const entries = levelConfigs[game.levelIndex].enemyTypes;
  const total = entries.reduce((sum, item) => sum + item.weight, 0);
  let roll = Math.random() * total;
  for (const entry of entries) {
    roll -= entry.weight;
    if (roll <= 0) {
      return entry.type;
    }
  }
  return entries[0].type;
}

function spawnEnemy() {
  const type = chooseEnemyType();
  const x = 50 + Math.random() * (WIDTH - 100);
  const base = {
    x,
    y: -60,
    width: 40,
    height: 34,
    fireCooldown: 1.8 + Math.random() * 1.2,
    time: 0,
  };

  const levelScale = 1 + game.levelTime * levelConfigs[game.levelIndex].difficultyRamp;

  if (type === "fast") {
    game.enemies.push({ ...base, kind: "fast", hp: 22, speed: 170 * levelScale, vx: 0, points: 140 });
  } else if (type === "tank") {
    game.enemies.push({ ...base, kind: "tank", width: 52, height: 40, hp: 60, speed: 92 * levelScale, vx: 0, points: 260 });
  } else if (type === "drifter") {
    game.enemies.push({
      ...base,
      kind: "drifter",
      hp: 20,
      speed: 120 * levelScale,
      drift: Math.random() * 1.7 + 0.8,
      points: 110,
    });
  } else if (type === "zigzag") {
    game.enemies.push({
      ...base,
      kind: "zigzag",
      hp: 34,
      speed: 125 * levelScale,
      drift: Math.random() * 2.6 + 1.4,
      points: 165,
    });
  } else {
    game.enemies.push({ ...base, kind: "basic", hp: 18, speed: 100 * levelScale, vx: 0, points: 100 });
  }
}

// Bullets are stored in separate friendly/enemy lists for simpler collision rules.
function spawnBullet(x, y, speed, friendly, damage = 10, size = 5) {
  const bullet = { x, y, speed, friendly, damage, size };
  if (friendly) {
    game.bullets.push(bullet);
    playSound("shoot");
  } else {
    game.enemyBullets.push(bullet);
  }
}

function createExplosion(x, y, color = "#ffb347", amount = 16) {
  for (let i = 0; i < amount; i += 1) {
    game.particles.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 220,
      vy: (Math.random() - 0.5) * 220,
      life: 0.55 + Math.random() * 0.4,
      maxLife: 0.55 + Math.random() * 0.4,
      size: Math.random() * 5 + 2,
      color,
    });
  }
}

function damagePlayer(amount) {
  if (game.player.invulnerability > 0 || game.state !== "playing") {
    return;
  }

  game.player.hp -= amount;
  game.player.invulnerability = 0.55;
  game.shake = Math.max(game.shake, 10);
  createExplosion(game.player.x, game.player.y, "#ff5f7d", 12);
  playSound("damage");
  updateHud();

  if (game.player.hp <= 0) {
    game.player.hp = 0;
    game.state = "gameover";
    showOverlay(
      "SYSTEM FAILURE",
      "Game Over",
      `Final score: ${Math.floor(game.score)}. Press restart and dive back in.`,
      "Restart",
      resetGame
    );
  }
}

function awardPoints(points) {
  game.score += points * levelConfigs[game.levelIndex].multiplier;
  updateHud();
}

function updatePlayer(dt) {
  const player = game.player;
  const move = (keys.left ? -1 : 0) + (keys.right ? 1 : 0);
  player.x += move * player.speed * dt;
  player.x = Math.max(player.width / 2, Math.min(WIDTH - player.width / 2, player.x));
  player.cooldown -= dt;
  player.invulnerability -= dt;

  if (keys.fire && player.cooldown <= 0) {
    spawnBullet(player.x, player.y - 30, -540, true, 12, 5);
    player.cooldown = player.fireRate;
  }
}

function updateBullets(dt) {
  game.bullets.forEach((bullet) => {
    bullet.y += bullet.speed * dt;
  });
  game.enemyBullets.forEach((bullet) => {
    bullet.y += bullet.speed * dt;
    bullet.x += (bullet.drift || 0) * dt;
  });

  game.bullets = game.bullets.filter((bullet) => bullet.y > -40);
  game.enemyBullets = game.enemyBullets.filter((bullet) => bullet.y < HEIGHT + 40);
}

function updateEnemies(dt) {
  const level = levelConfigs[game.levelIndex];
  game.spawnTimer += dt;
  game.levelTime += dt;

  if (!level.boss && game.levelKills < level.targetKills && game.spawnTimer >= game.spawnInterval) {
    game.spawnTimer = 0;
    game.spawnInterval = Math.max(0.42, level.spawnRate - game.levelTime * 0.025);
    spawnEnemy();
  }

  for (const enemy of game.enemies) {
    enemy.time += dt;

    if (enemy.kind === "boss") {
      enemy.x += enemy.vx * dt;
      if (enemy.x < 60 || enemy.x + enemy.width > WIDTH - 60) {
        enemy.vx *= -1;
      }

      enemy.fireCooldown -= dt;
      enemy.burstCooldown -= dt;
      enemy.pulse += dt * 3;

      if (enemy.fireCooldown <= 0) {
        const center = enemy.x + enemy.width / 2;
        spawnBullet(center - 50, enemy.y + enemy.height, 240, false, 10, 6);
        spawnBullet(center, enemy.y + enemy.height, 290, false, 12, 7);
        spawnBullet(center + 50, enemy.y + enemy.height, 240, false, 10, 6);
        enemy.fireCooldown = 1.1;
      }

      if (enemy.burstCooldown <= 0) {
        const center = enemy.x + enemy.width / 2;
        for (let i = -2; i <= 2; i += 1) {
          game.enemyBullets.push({
            x: center + i * 24,
            y: enemy.y + enemy.height,
            speed: 230 + Math.abs(i) * 25,
            drift: i * 65,
            damage: 8,
            size: 5,
          });
        }
        enemy.burstCooldown = 2.4;
      }
      continue;
    }

    if (enemy.kind === "drifter") {
      enemy.y += enemy.speed * dt;
      enemy.x += Math.sin(enemy.time * enemy.drift * 3) * 70 * dt;
    } else if (enemy.kind === "zigzag") {
      enemy.y += enemy.speed * dt;
      enemy.x += Math.sin(enemy.time * enemy.drift * 5) * 140 * dt;
    } else {
      enemy.y += enemy.speed * dt;
    }

    const canShoot = game.levelIndex >= 2;
    enemy.fireCooldown -= dt;
    if (canShoot && enemy.fireCooldown <= 0) {
      spawnBullet(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, 260, false, enemy.kind === "tank" ? 14 : 9, enemy.kind === "tank" ? 6 : 5);
      enemy.fireCooldown = enemy.kind === "fast" ? 1.7 : 2.3 + Math.random() * 1.4;
    }
  }

  game.enemies = game.enemies.filter((enemy) => enemy.y < HEIGHT + 120 && enemy.hp > 0);
  checkLevelProgress();
}

function updateObstacles(dt) {
  for (const obstacle of game.obstacles) {
    obstacle.phase += dt * obstacle.speed;
    if (obstacle.axis === "x") {
      obstacle.x = obstacle.baseX + Math.sin(obstacle.phase) * obstacle.range;
    } else {
      obstacle.y = obstacle.baseY + Math.sin(obstacle.phase) * obstacle.range;
    }
  }
}

function updateParticles(dt) {
  for (const particle of game.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.life -= dt;
  }
  game.particles = game.particles.filter((particle) => particle.life > 0);
}

function updateBackground(dt) {
  for (const star of game.backgroundStars) {
    star.y += star.speed * dt;
    if (star.y > HEIGHT) {
      star.y = -5;
      star.x = Math.random() * WIDTH;
    }
  }
}

function rectsOverlap(a, b) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

function bulletHitsRect(bullet, rect) {
  return (
    bullet.x > rect.x &&
    bullet.x < rect.x + rect.width &&
    bullet.y > rect.y &&
    bullet.y < rect.y + rect.height
  );
}

function handleCollisions() {
  const playerRect = {
    x: game.player.x - game.player.width / 2,
    y: game.player.y - game.player.height / 2,
    width: game.player.width,
    height: game.player.height,
  };

  for (const obstacle of game.obstacles) {
    const block = { x: obstacle.x, y: obstacle.y, width: obstacle.w, height: obstacle.h };

    game.bullets = game.bullets.filter((bullet) => !bulletHitsRect(bullet, block));
    game.enemyBullets = game.enemyBullets.filter((bullet) => !bulletHitsRect(bullet, block));

    if (rectsOverlap(playerRect, block)) {
      damagePlayer(18);
    }
  }

  game.bullets = game.bullets.filter((bullet) => {
    const enemy = game.enemies.find((current) =>
      bulletHitsRect(bullet, {
        x: current.x,
        y: current.y,
        width: current.width,
        height: current.height,
      })
    );

    if (!enemy) {
      return true;
    }

    enemy.hp -= bullet.damage;
    const destroyed = enemy.hp <= 0;
    createExplosion(bullet.x, bullet.y, "#5ef2ff", 7);
    playSound(destroyed ? "explosion" : "hit");

    if (destroyed) {
      createExplosion(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, enemy.kind === "boss" ? "#ff5f7d" : "#ffb347", enemy.kind === "boss" ? 42 : 18);
      if (enemy.kind === "boss") {
        awardPoints(5000);
        winGame();
      } else {
        awardPoints(enemy.points);
        game.levelKills += 1;
        checkLevelProgress();
      }
    }

    return false;
  });

  game.enemyBullets = game.enemyBullets.filter((bullet) => {
    if (bulletHitsRect(bullet, playerRect)) {
      damagePlayer(bullet.damage || 10);
      return false;
    }
    return true;
  });

  for (const enemy of game.enemies) {
    const enemyRect = { x: enemy.x, y: enemy.y, width: enemy.width, height: enemy.height };
    if (rectsOverlap(playerRect, enemyRect)) {
      damagePlayer(enemy.kind === "boss" ? 40 : 24);
      enemy.hp = 0;
      createExplosion(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, "#ff5f7d", 22);
    }
  }

  game.enemies = game.enemies.filter((enemy) => enemy.hp > 0);
}

function checkLevelProgress() {
  const level = levelConfigs[game.levelIndex];
  if (level.boss) {
    return;
  }

  if (game.levelKills >= level.targetKills && game.enemies.length === 0) {
    const nextLevel = game.levelIndex + 1;
    if (nextLevel >= levelConfigs.length) {
      winGame();
      return;
    }
    setupLevel(nextLevel);
  }
}

function winGame() {
  game.state = "win";
  showOverlay(
    "MISSION COMPLETE",
    "You Defeated the Boss",
    `Final score: ${Math.floor(game.score)}. Press restart to play the campaign again.`,
    "Restart",
    resetGame
  );
}

function renderBackground() {
  const level = levelConfigs[game.levelIndex];
  const gradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  gradient.addColorStop(0, level.background[0]);
  gradient.addColorStop(1, level.background[1]);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  for (const star of game.backgroundStars) {
    ctx.fillStyle = `rgba(255,255,255,${star.alpha})`;
    ctx.fillRect(star.x, star.y, star.size, star.size * 1.8);
  }
}

function renderPlayer() {
  const player = game.player;
  ctx.save();
  ctx.translate(player.x, player.y);
  if (player.invulnerability > 0 && Math.floor(player.invulnerability * 18) % 2 === 0) {
    ctx.globalAlpha = 0.45;
  }

  ctx.fillStyle = "#5ef2ff";
  ctx.beginPath();
  ctx.moveTo(0, -26);
  ctx.lineTo(18, 18);
  ctx.lineTo(6, 12);
  ctx.lineTo(0, 22);
  ctx.lineTo(-6, 12);
  ctx.lineTo(-18, 18);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#eafaff";
  ctx.fillRect(-4, -10, 8, 18);
  ctx.restore();
}

function renderEnemies() {
  for (const enemy of game.enemies) {
    ctx.save();
    ctx.translate(enemy.x, enemy.y);

    if (enemy.kind === "boss") {
      ctx.fillStyle = "#ff5f7d";
      ctx.fillRect(0, 16, enemy.width, enemy.height - 16);
      ctx.fillStyle = "#ffd166";
      ctx.fillRect(18, 0, enemy.width - 36, 34);
      ctx.fillStyle = "#090b18";
      ctx.fillRect(42, 44, enemy.width - 84, 24);
      ctx.fillStyle = "#fff7db";
      ctx.fillRect(38, 20, 20, 10);
      ctx.fillRect(enemy.width - 58, 20, 20, 10);

      const hpRatio = enemy.hp / enemy.maxHp;
      ctx.fillStyle = "rgba(255,255,255,0.15)";
      ctx.fillRect(20, -20, enemy.width - 40, 8);
      ctx.fillStyle = "#7eff8d";
      ctx.fillRect(20, -20, (enemy.width - 40) * hpRatio, 8);
      ctx.restore();
      continue;
    }

    ctx.fillStyle =
      enemy.kind === "tank" ? "#ffd166" :
      enemy.kind === "fast" ? "#ff8fab" :
      enemy.kind === "zigzag" ? "#7eff8d" :
      "#f4a261";
    ctx.beginPath();
    ctx.moveTo(enemy.width / 2, 0);
    ctx.lineTo(enemy.width, enemy.height);
    ctx.lineTo(0, enemy.height);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function renderBullets() {
  for (const bullet of game.bullets) {
    ctx.fillStyle = "#5ef2ff";
    ctx.fillRect(bullet.x - 2, bullet.y - 12, 4, 12);
  }

  for (const bullet of game.enemyBullets) {
    ctx.fillStyle = "#ff5f7d";
    ctx.beginPath();
    ctx.arc(bullet.x, bullet.y, bullet.size || 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function renderObstacles() {
  for (const obstacle of game.obstacles) {
    ctx.fillStyle = "#7b8cff";
    ctx.fillRect(obstacle.x, obstacle.y, obstacle.w, obstacle.h);
    ctx.fillStyle = "rgba(255,255,255,0.2)";
    ctx.fillRect(obstacle.x, obstacle.y, obstacle.w, 4);
  }
}

function renderParticles() {
  for (const particle of game.particles) {
    ctx.globalAlpha = particle.life / particle.maxLife;
    ctx.fillStyle = particle.color;
    ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
  }
  ctx.globalAlpha = 1;
}

function renderLevelText() {
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.font = '700 20px "Orbitron", sans-serif';
  ctx.fillText(levelConfigs[game.levelIndex].subtitle, 26, 38);
}

function render() {
  ctx.save();
  if (game.shake > 0) {
    ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
  }

  renderBackground();
  renderLevelText();
  renderObstacles();
  renderBullets();
  renderEnemies();
  renderPlayer();
  renderParticles();
  ctx.restore();
}

function loop(timestamp) {
  const dt = Math.min((timestamp - game.lastTime) / 1000 || 0, 0.033);
  game.lastTime = timestamp;

  if (game.state === "playing") {
    updateBackground(dt);
    updatePlayer(dt);
    updateBullets(dt);
    updateEnemies(dt);
    updateObstacles(dt);
    updateParticles(dt);
    handleCollisions();
    game.shake = Math.max(0, game.shake - 28 * dt);
    updateHud();
  } else {
    updateBackground(dt);
    updateParticles(dt);
  }

  render();
  requestAnimationFrame(loop);
}

function setKeyState(event, pressed) {
  if (event.code === "ArrowLeft" || event.code === "KeyA") {
    keys.left = pressed;
  }
  if (event.code === "ArrowRight" || event.code === "KeyD") {
    keys.right = pressed;
  }
  if (event.code === "Space") {
    keys.fire = pressed;
    event.preventDefault();
  }
}

window.addEventListener("keydown", (event) => setKeyState(event, true));
window.addEventListener("keyup", (event) => setKeyState(event, false));

showOverlay(
  "ARCADE SHOOTER",
  "Arc Blaster",
  "Fight through five escalating stages, dodge enemy fire, and destroy the boss core.",
  "Start Game",
  resetGame
);

createBackgroundStars();
game.player = createPlayer();
updateHud();
requestAnimationFrame(loop);

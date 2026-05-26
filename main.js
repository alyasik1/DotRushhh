const GRAVITY = 900;
const BASE_FORWARD_SPEED = 220;
const BASE_WATER_DRAG = 1.8;
const MIN_SCALE = 0.25;
const MAX_SCALE = 1;
const INFLATE_RATE = 1.65;
const DEFLATE_RATE = 2.1;

class PufferGame {
  constructor() {
    this.canvas = document.getElementById("gameCanvas");
    this.ctx = this.canvas.getContext("2d");

    this.hud = document.getElementById("hud");
    this.menuScreen = document.getElementById("menu");
    this.resultScreen = document.getElementById("results");
    this.leaderboardScreen = document.getElementById("leaderboard");

    this.scoreDisplay = document.getElementById("scoreDisplay");
    this.timeDisplay = document.getElementById("timeDisplay");
    this.bestDisplay = document.getElementById("bestDisplay");
    this.finalScore = document.getElementById("finalScore");
    this.finalBest = document.getElementById("finalBest");

    this.playBtn = document.getElementById("playBtn");
    this.restartBtn = document.getElementById("restartBtn");
    this.toMenuBtn = document.getElementById("toMenuBtn");
    this.rewardBtn = document.getElementById("rewardBtn");
    this.rewardInfoBtn = document.getElementById("rewardInfoBtn");
    this.loginBtn = document.getElementById("loginBtn");
    this.leaderboardBtn = document.getElementById("leaderboardBtn");
    this.resultsLeaderboardBtn = document.getElementById("resultsLeaderboardBtn");
    this.closeLeaderboardBtn = document.getElementById("closeLeaderboard");
    this.leaderboardStatus = document.getElementById("leaderboardStatus");
    this.leaderboardList = document.getElementById("leaderboardList");

    this.state = "menu";
    this.best = Number(localStorage.getItem("dotrush_puffer_best")) || 0;
    this.bestDisplay.textContent = this.best;
    this.isHolding = false;

    this.initEvents();
    this.resize();
    this.resetRun();
    requestAnimationFrame((t) => this.loop(t));
  }

  initEvents() {
    window.addEventListener("resize", () => this.resize());
    this.playBtn.addEventListener("click", () => this.startGame());
    this.restartBtn.addEventListener("click", () => this.startGame());
    this.toMenuBtn.addEventListener("click", () => this.showMenu());

    const holdStart = (e) => {
      e.preventDefault();
      this.isHolding = true;
    };
    const holdEnd = () => (this.isHolding = false);
    this.canvas.addEventListener("pointerdown", holdStart);
    window.addEventListener("pointerup", holdEnd);
    window.addEventListener("pointercancel", holdEnd);
    window.addEventListener("blur", holdEnd);

    this.rewardBtn.style.display = "none";
    this.rewardInfoBtn.style.display = "none";
    this.loginBtn.style.display = "none";

    this.leaderboardBtn.addEventListener("click", () => this.showLeaderboard());
    this.resultsLeaderboardBtn.addEventListener("click", () => this.showLeaderboard());
    this.closeLeaderboardBtn.addEventListener("click", () => this.hideLeaderboard());
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.canvas.width = rect.width;
    this.canvas.height = rect.height;
  }

  resetRun() {
    const h = this.canvas.height || 720;
    this.fish = {
      x: 140,
      y: h * 0.48,
      vy: 0,
      scale: 0.45,
      baseRadius: 28,
    };
    this.score = 0;
    this.distance = 0;
    this.time = 0;
    this.obstacles = [];
    this.nextObstacleIn = 280;
  }

  startGame() {
    this.resetRun();
    this.state = "playing";
    this.hud.classList.remove("hidden");
    this.menuScreen.classList.add("hidden");
    this.resultScreen.classList.add("hidden");
    this.lastTime = performance.now();
  }

  showMenu() {
    this.state = "menu";
    this.hud.classList.add("hidden");
    this.menuScreen.classList.remove("hidden");
    this.resultScreen.classList.add("hidden");
  }

  endGame() {
    this.state = "result";
    this.hud.classList.add("hidden");
    this.resultScreen.classList.remove("hidden");
    this.finalScore.textContent = this.score;
    if (this.score > this.best) {
      this.best = this.score;
      localStorage.setItem("dotrush_puffer_best", String(this.best));
      this.bestDisplay.textContent = this.best;
    }
    this.finalBest.textContent = this.best;
  }

  update(dt) {
    this.time += dt;
    const hold = this.isHolding ? 1 : 0;
    const rate = hold ? INFLATE_RATE : -DEFLATE_RATE;
    this.fish.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, this.fish.scale + rate * dt * (1 - this.fish.scale * 0.5)));

    const size01 = (this.fish.scale - MIN_SCALE) / (MAX_SCALE - MIN_SCALE);
    const buoyancy = 320 + size01 * 870;
    const drag = BASE_WATER_DRAG + size01 * 2.7;
    const inertia = 1 + size01 * 1.4;

    const ay = (GRAVITY - buoyancy) / inertia - this.fish.vy * drag;
    this.fish.vy += ay * dt;
    this.fish.y += this.fish.vy * dt;

    const r = this.fish.baseRadius * (0.7 + this.fish.scale * 1.2);
    if (this.fish.y < r || this.fish.y > this.canvas.height - r) this.endGame();

    this.spawnAndMoveObstacles(dt, size01);
    this.checkCollision(r);

    this.distance += BASE_FORWARD_SPEED * dt;
    this.score = Math.floor(this.distance / 42);
    this.scoreDisplay.textContent = String(this.score);
    this.timeDisplay.textContent = `${this.fish.scale.toFixed(2)}x`;
  }

  spawnAndMoveObstacles(dt, size01) {
    this.nextObstacleIn -= BASE_FORWARD_SPEED * dt;
    if (this.nextObstacleIn <= 0) {
      const h = this.canvas.height;
      const baseGap = 180;
      const minGap = 108;
      const gap = Math.max(minGap, baseGap - this.score * 0.7);
      const gapY = 90 + Math.random() * (h - 180);
      const kind = Math.random() < 0.35 ? "current" : "coral";
      this.obstacles.push({ x: this.canvas.width + 60, gapY, gap, w: kind === "current" ? 86 : 74, kind, passed: false });
      this.nextObstacleIn = 210 + Math.random() * 130;
    }

    const currentStrength = Math.sin(this.time * 1.7) * 80;
    for (const obs of this.obstacles) {
      obs.x -= BASE_FORWARD_SPEED * dt;
      if (obs.kind === "current") {
        const dist = Math.abs(obs.x - this.fish.x);
        if (dist < 120) {
          this.fish.vy += (currentStrength * (1 - size01)) * dt;
        }
      }
      if (!obs.passed && obs.x + obs.w < this.fish.x) obs.passed = true;
    }
    this.obstacles = this.obstacles.filter((o) => o.x + o.w > -40);
  }

  checkCollision(r) {
    for (const obs of this.obstacles) {
      const insideX = this.fish.x + r > obs.x && this.fish.x - r < obs.x + obs.w;
      if (!insideX) continue;
      const gapTop = obs.gapY - obs.gap * 0.5;
      const gapBottom = obs.gapY + obs.gap * 0.5;
      if (this.fish.y - r < gapTop || this.fish.y + r > gapBottom) {
        this.endGame();
        return;
      }
    }
  }

  draw() {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#06152a");
    bg.addColorStop(1, "#02070f");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    for (const obs of this.obstacles) {
      const gapTop = obs.gapY - obs.gap * 0.5;
      const gapBottom = obs.gapY + obs.gap * 0.5;
      ctx.fillStyle = obs.kind === "current" ? "rgba(92, 198, 255, 0.4)" : "#ff5578";
      ctx.fillRect(obs.x, 0, obs.w, gapTop);
      ctx.fillRect(obs.x, gapBottom, obs.w, h - gapBottom);
    }

    const r = this.fish.baseRadius * (0.7 + this.fish.scale * 1.2);
    ctx.save();
    ctx.translate(this.fish.x, this.fish.y);
    const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.2, 0, 0, r);
    grad.addColorStop(0, "#ffe08a");
    grad.addColorStop(1, "#ffbf47");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1b1b1b";
    ctx.beginPath();
    ctx.arc(r * 0.28, -r * 0.25, Math.max(3, r * 0.1), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  loop(t) {
    const dt = Math.min(0.033, ((this.lastTime || t) - t) * -0.001);
    this.lastTime = t;
    if (this.state === "playing") this.update(dt);
    this.draw();
    requestAnimationFrame((x) => this.loop(x));
  }

  showLeaderboard() {
    this.leaderboardScreen.classList.remove("hidden");
    this.leaderboardStatus.textContent = "Локальный режим: лидерборд отключен в этом концепте.";
    this.leaderboardList.innerHTML = "";
  }

  hideLeaderboard() {
    this.leaderboardScreen.classList.add("hidden");
  }
}

window.addEventListener("load", () => new PufferGame());

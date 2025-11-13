const BASE_TIME = 30;
const INITIAL_RADIUS = 90;
const MIN_RADIUS = 28;
const RADIUS_SHRINK_MIN = 0.03;
const RADIUS_SHRINK_MAX = 0.05;
const LEADERBOARD_ID = "dotrush_best";

class SoundBoard {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureContext() {
    if (!this.ctx && typeof window !== "undefined") {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
  }

  play(freq, duration = 0.12, type = "sine", gainValue = 0.15) {
    if (this.muted) return;
    this.ensureContext();
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.value = gainValue;
    osc.connect(gain).connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + duration);
  }

  hit() {
    this.play(900, 0.08, "triangle", 0.2);
  }

  miss() {
    this.play(180, 0.2, "sawtooth", 0.12);
  }

  end() {
    this.play(420, 0.4, "square", 0.08);
  }
}

class StorageManager {
  constructor() {
    this.best = Number(localStorage.getItem("dotrush_best")) || 0;
  }

  updateBest(score) {
    if (score > this.best) {
      this.best = score;
      localStorage.setItem("dotrush_best", String(score));
    }
  }
}

class YaIntegration {
  constructor(storage) {
    this.storage = storage;
    this.sdk = null;
    this.player = null;
    this.isAuthorized = false;
    this.cachedEntries = [];
  }

  async init(game) {
    if (typeof YaGames === "undefined") return;
    try {
      this.sdk = await YaGames.init();
      this.attachGameApiListeners(game);
      await this.fetchPlayer();
    } catch (err) {
      console.warn("YaGames init failed", err);
    }
  }

  attachGameApiListeners(game) {
    if (!this.sdk || !this.sdk.events) return;
    this.sdk.events.on("game_api_pause", () => game.setPaused(true));
    this.sdk.events.on("game_api_resume", () => game.setPaused(false));
  }

    async fetchPlayer() {
      if (!this.sdk) return;
      try {
        this.player = await this.sdk.getPlayer({ scopes: false });
        const mode = this.player && typeof this.player.getMode === "function" ? this.player.getMode() : "lite";
        this.isAuthorized = mode !== "lite";
        const data = await this.player.getData(["best"], { shared: true });
        if (data && typeof data.best === "number") {
          if (data.best > this.storage.best) {
            this.storage.updateBest(data.best);
          } else if (data.best < this.storage.best) {
          await this.player.setData({ best: this.storage.best }, true);
        }
      }
    } catch (err) {
      console.warn("Player init failed", err);
    }
  }

    async auth() {
      if (!this.sdk) return false;
      try {
        this.player = await this.sdk.auth.openAuthDialog();
        await this.fetchPlayer();
        this.isAuthorized = true;
      return true;
    } catch (err) {
      console.warn("Auth failed", err);
      return false;
    }
  }

  async submitScore(score) {
    if (!this.sdk || !this.isAuthorized) return;
    try {
      await this.sdk.leaderboards.setScore(LEADERBOARD_ID, score);
    } catch (err) {
      console.warn("Leaderboard submit error", err);
    }
  }

  async fetchLeaderboard() {
    if (!this.sdk) return [];
    try {
      const { entries } = await this.sdk.leaderboards.getEntries(LEADERBOARD_ID, {
        quantityTop: 10,
        quantityAround: 0,
      });
      this.cachedEntries = entries || [];
      return this.cachedEntries;
    } catch (err) {
      console.warn("Leaderboard fetch error", err);
      return [];
    }
  }

  async showFullscreen() {
    if (!this.sdk || !this.sdk.adv) return;
    try {
      await this.sdk.adv.showFullscreenAdv({
        callbacks: {
          onError: (err) => console.warn("Fullscreen adv error", err),
        },
      });
    } catch (err) {
      console.warn("Fullscreen adv failed", err);
    }
  }

  async showRewarded(onReward) {
    if (!this.sdk || !this.sdk.adv) {
      onReward();
      return;
    }
    try {
      await this.sdk.adv.showRewardedVideo({
        callbacks: {
          onRewarded: () => onReward(),
          onError: (err) => console.warn("Rewarded error", err),
        },
      });
    } catch (err) {
      console.warn("Rewarded failed", err);
      onReward();
    }
  }

  async syncBest(best) {
    this.storage.updateBest(best);
    if (this.player) {
      try {
        await this.player.setData({ best }, true);
      } catch (err) {
        console.warn("Failed to sync best", err);
      }
    }
  }
}

class DotRushGame {
  constructor() {
    this.canvas = document.getElementById("gameCanvas");
    this.ctx = this.canvas.getContext("2d");
    this.hud = document.getElementById("hud");
    this.flashEl = document.getElementById("flash");
    this.menuScreen = document.getElementById("menu");
    this.resultScreen = document.getElementById("results");
    this.leaderboardScreen = document.getElementById("leaderboard");
    this.leaderboardList = document.getElementById("leaderboardList");
    this.leaderboardStatus = document.getElementById("leaderboardStatus");

    this.scoreDisplay = document.getElementById("scoreDisplay");
    this.timeDisplay = document.getElementById("timeDisplay");
    this.bestDisplay = document.getElementById("bestDisplay");
    this.finalScore = document.getElementById("finalScore");
    this.finalBest = document.getElementById("finalBest");

    this.playBtn = document.getElementById("playBtn");
    this.restartBtn = document.getElementById("restartBtn");
    this.rewardBtn = document.getElementById("rewardBtn");
    this.rewardInfoBtn = document.getElementById("rewardInfoBtn");
    this.loginBtn = document.getElementById("loginBtn");
    this.leaderboardBtn = document.getElementById("leaderboardBtn");
    this.resultsLeaderboardBtn = document.getElementById("resultsLeaderboardBtn");
    this.closeLeaderboardBtn = document.getElementById("closeLeaderboard");
    this.toMenuBtn = document.getElementById("toMenuBtn");

    this.circle = { x: 0, y: 0, radius: INITIAL_RADIUS };
    this.score = 0;
    this.remainingTime = BASE_TIME;
    this.best = 0;
    this.state = "menu";
    this.paused = false;
    this.rewardUsed = false;
    this.hitPulse = 0;
    this.targetPulseTime = 0;

    this.storage = new StorageManager();
    this.best = this.storage.best;
    this.bestDisplay.textContent = this.best;
    this.sound = new SoundBoard();
    this.ya = new YaIntegration(this.storage);
    this.ya.init(this).then(() => {
      this.best = this.storage.best;
      this.bestDisplay.textContent = this.best;
      this.updateAuthState();
    });

    this.initEvents();
    this.updateScoreTime();
    this.resize();
    window.addEventListener("resize", () => this.resize());
    requestAnimationFrame((time) => this.loop(time));
  }

  initEvents() {
    this.playBtn.addEventListener("click", () => this.startGame());
    this.restartBtn.addEventListener("click", () => this.startGame());
    this.rewardBtn.addEventListener("click", () => this.handleReward());
    this.rewardInfoBtn.addEventListener("click", () =>
      alert("Во время раунда нажми кнопку '+10 сек', посмотри рекламу и получи дополнительное время.")
    );
    this.loginBtn.addEventListener("click", async () => {
      const authed = await this.ya.auth();
      if (authed) {
        this.updateAuthState();
      }
    });
    this.leaderboardBtn.addEventListener("click", () => this.showLeaderboard());
    this.resultsLeaderboardBtn.addEventListener("click", () => this.showLeaderboard());
    this.closeLeaderboardBtn.addEventListener("click", () => this.hideLeaderboard());
    this.toMenuBtn.addEventListener("click", () => this.showMenu());
    this.canvas.addEventListener("pointerdown", (e) => this.handlePointer(e));
  }

  setPaused(paused) {
    this.paused = paused;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.canvas.width = rect.width;
    this.canvas.height = rect.height;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.viewWidth = rect.width;
    this.viewHeight = rect.height;
    this.circle.x = Math.min(Math.max(this.circle.radius, this.circle.x), this.viewWidth - this.circle.radius);
    this.circle.y = Math.min(Math.max(this.circle.radius, this.circle.y), this.viewHeight - this.circle.radius);
  }

  startGame() {
    this.state = "playing";
    this.score = 0;
    this.remainingTime = BASE_TIME;
    this.circle.radius = INITIAL_RADIUS;
    this.rewardUsed = false;
    this.updateRewardState();
    this.hitPulse = 0;
    this.targetPulseTime = 0;
    this.spawnCircle();
    this.showHud(true);
    this.toggleScreen(this.menuScreen, false);
    this.toggleScreen(this.resultScreen, false);
    this.flashEl.classList.add("hidden");
    this.lastTimestamp = performance.now();
  }

  endGame() {
    if (this.state !== "playing") return;
    this.state = "result";
    this.showHud(false);
    this.toggleScreen(this.menuScreen, false);
    this.finalScore.textContent = this.score;
    if (this.score > this.best) {
      this.best = this.score;
      this.bestDisplay.textContent = this.best;
      this.storage.updateBest(this.best);
      this.ya.syncBest(this.best);
      this.ya.submitScore(this.best);
    }
    this.finalBest.textContent = this.best;
    this.toggleScreen(this.resultScreen, true);
    this.sound.end();
    this.ya.showFullscreen();
  }

  showHud(show) {
    this.hud.classList.toggle("hidden", !show);
  }

  toggleScreen(screen, show) {
    screen.classList.toggle("hidden", !show);
    screen.classList.toggle("screen--active", show);
    if (screen === this.menuScreen && show) {
      this.state = "menu";
    }
  }

  showMenu() {
    this.toggleScreen(this.menuScreen, true);
    this.toggleScreen(this.resultScreen, false);
    this.showHud(false);
  }

  spawnCircle() {
    const padding = this.circle.radius + 40;
    const width = this.viewWidth || this.canvas.width;
    const height = this.viewHeight || this.canvas.height;
    const x = padding + Math.random() * (width - padding * 2);
    const y = padding + Math.random() * (height - padding * 2);
    this.circle.x = x;
    this.circle.y = y;
  }

  handlePointer(event) {
    if (this.state !== "playing" || this.paused) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const dx = x - this.circle.x;
    const dy = y - this.circle.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist <= this.circle.radius) {
      this.onHit();
    } else {
      this.onMiss();
    }
  }

  onHit() {
    this.score += 1;
    const shrinkFactor = 1 - (RADIUS_SHRINK_MIN + Math.random() * (RADIUS_SHRINK_MAX - RADIUS_SHRINK_MIN));
    this.circle.radius = Math.max(MIN_RADIUS, this.circle.radius * shrinkFactor);
    this.hitPulse = 1;
    this.targetPulseTime = 0;
    this.spawnCircle();
    this.sound.hit();
    this.updateScoreTime();
  }

  onMiss() {
    this.remainingTime = Math.max(0, this.remainingTime - 1);
    this.flash();
    this.sound.miss();
    this.updateScoreTime();
    if (this.remainingTime <= 0) {
      this.endGame();
    }
  }

  flash() {
    this.flashEl.classList.remove("hidden");
    this.flashEl.classList.add("visible");
    clearTimeout(this.flashTimeout);
    this.flashTimeout = setTimeout(() => {
      this.flashEl.classList.remove("visible");
      this.flashEl.classList.add("hidden");
    }, 120);
  }

  handleReward() {
    if (this.state !== "playing" || this.rewardUsed) return;
    this.rewardBtn.disabled = true;
    this.ya.showRewarded(() => {
      this.remainingTime += 10;
      this.rewardUsed = true;
      this.updateScoreTime();
      this.updateRewardState();
    });
  }

  updateRewardState() {
    this.rewardBtn.disabled = this.rewardUsed || this.state !== "playing";
    this.rewardBtn.textContent = this.rewardUsed ? "Использовано" : "+10 сек";
  }

  updateScoreTime() {
    this.scoreDisplay.textContent = this.score;
    this.timeDisplay.textContent = this.remainingTime.toFixed(1);
  }

  loop(timestamp) {
    const delta = this.lastTimestamp ? (timestamp - this.lastTimestamp) / 1000 : 0;
    this.lastTimestamp = timestamp;

    if (this.state === "playing" && !this.paused) {
      this.remainingTime = Math.max(0, this.remainingTime - delta);
      if (this.remainingTime <= 0) {
        this.endGame();
      }
      this.updateScoreTime();
      this.targetPulseTime += delta;
      if (this.hitPulse > 0) {
        this.hitPulse = Math.max(0, this.hitPulse - delta * 3);
      }
    }

    this.draw();
    requestAnimationFrame((time) => this.loop(time));
  }

  draw() {
    const ctx = this.ctx;
    const width = this.canvas.width;
    const height = this.canvas.height;
    ctx.clearRect(0, 0, width, height);
    if (this.state === "playing" || this.state === "result") {
      const pulse = 1 + Math.sin(this.targetPulseTime * 4) * 0.03 + this.hitPulse * 0.12;
      const radius = this.circle.radius * pulse;
      ctx.save();
      ctx.translate(this.circle.x, this.circle.y);
      const gradient = ctx.createRadialGradient(0, 0, radius * 0.2, 0, 0, radius);
      gradient.addColorStop(0, "rgba(72, 209, 255, 0.8)");
      gradient.addColorStop(1, "rgba(43, 140, 255, 0.2)");
      ctx.fillStyle = gradient;
      ctx.shadowColor = "rgba(72, 209, 255, 0.8)";
      ctx.shadowBlur = 20;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(72, 209, 255, 0.9)";
      ctx.stroke();
      ctx.restore();
    }
  }

  async showLeaderboard() {
    this.leaderboardScreen.classList.remove("hidden");
    this.leaderboardStatus.textContent = "Загрузка...";
    this.leaderboardList.innerHTML = "";
    const entries = await this.ya.fetchLeaderboard();
    if (!entries.length) {
      this.leaderboardStatus.textContent = "Нет данных или требуется авторизация.";
      return;
    }
    this.leaderboardStatus.textContent = "";
      entries.forEach((entry, index) => {
        const li = document.createElement("li");
        const position = entry.rank || index + 1;
        const playerName = entry.player && entry.player.publicName ? entry.player.publicName : "Гость";
        li.textContent = `#${position} ${playerName}`;
        const span = document.createElement("span");
        span.textContent = entry.score;
        li.appendChild(span);
        if (
          entry.player &&
          this.ya.player &&
          typeof this.ya.player.getUniqueID === "function" &&
          entry.player.uniqueID === this.ya.player.getUniqueID()
        ) {
          li.classList.add("is-me");
        }
        this.leaderboardList.appendChild(li);
      });
  }

  hideLeaderboard() {
    this.leaderboardScreen.classList.add("hidden");
  }

  updateAuthState() {
    if (this.ya.isAuthorized) {
      this.loginBtn.textContent = "Авторизован";
      this.loginBtn.disabled = true;
    }
  }
}

window.addEventListener("load", () => {
  const game = new DotRushGame();
  window.dotRushGame = game;
});

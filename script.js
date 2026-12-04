"use strict";

// ===================================
// PINGU ADVENTURE - KPS 3 LEVELS EDITION
// ===================================

const $ = id => document.getElementById(id);

const pingu = $("pingu");
const world = $("game-world");
const freezeBtn = $("freeze-btn");
const domProgress = $("dom-progress");

const startScreen = $("start-screen");
const playBtn = $("play-btn");
const diffButtons = [...document.querySelectorAll(".diff-btn")];

const scoreDisplay = $("score");
const livesDisplay = $("lives");
const starsDisplay = $("stars-count");
const levelDisplay = $("level-display");

const gameMessage = $("game-message");
const messageTitle = $("message-title");
const messageText = $("message-text");
const nextLevelButton = $("next-level-btn");
const restartButton = $("restart-btn");
const menuButton = $("menu-btn");

const allStars = [...document.querySelectorAll(".star")];
const enemyGroundEl = document.querySelector(".enemy-ground");
const enemySkyEl = document.querySelector(".enemy-sky");
const enemyBossEl = document.querySelector(".enemy-boss");
const allEnemyElements = [enemyGroundEl, enemySkyEl, enemyBossEl];

const LEVEL_ORDER = ["easy", "medium", "hard"];

const LEVELS = {
    easy: {
        label: "EASY 🟢",
        themeClass: "level-easy",
        lives: 5,
        starCount: 5,
        platformWidth: 145,
        platformsMove: false,
        platformSpeedMult: 0,
        enemyCount: 1,
        enemySpeedMult: 0.7,
        freezeDuration: 5500
    },
    medium: {
        label: "MEDIUM 🟡",
        themeClass: "level-medium",
        lives: 3,
        starCount: 6,
        platformWidth: 120,
        platformsMove: true,
        platformSpeedMult: 1.0,
        enemyCount: 2,
        enemySpeedMult: 1.0,
        freezeDuration: 4000
    },
    hard: {
        label: "HARD 🔴",
        themeClass: "level-hard",
        lives: 2,
        starCount: 7,
        platformWidth: 92,
        platformsMove: true,
        platformSpeedMult: 1.5,
        enemyCount: 3,
        enemySpeedMult: 1.45,
        freezeDuration: 2500
    }
};

let currentLevel = "easy";
let activeStarsCount = 5;
const keys = { left: false, right: false };

let x, y, velocityY;
let score, lives, collected;
let isJumping, gameOver, gameStarted;
let lastTime, invulnerableUntil, bugsFrozenUntil;
let animationId = null;
let enemies = [];
let movingPlatforms = [];

// ===================================
// SONS SYNTHÉTISÉS (Web Audio API)
// ===================================

let audioCtx = null;

function playSound(freq, duration, type = "sine") {
    try {
        if (!audioCtx) {
            audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        }
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + duration);
    } catch (e) {
        // Ignore si l'audio est bloqué
    }
}

// ===================================
// SÉLECTION DU NIVEAU & BOUTON PLAY
// ===================================

function syncMenuSelection() {
    diffButtons.forEach(b => {
        b.classList.toggle("selected", b.dataset.level === currentLevel);
    });
}

diffButtons.forEach(btn => {
    btn.addEventListener("click", () => {
        currentLevel = btn.dataset.level;
        syncMenuSelection();

        const cfg = LEVELS[currentLevel];
        levelDisplay.textContent = cfg.label;
        livesDisplay.textContent = cfg.lives;
        starsDisplay.textContent = "0/" + cfg.starCount;
        domProgress.max = cfg.starCount;
        playSound(520, 0.1, "sine");
    });
});

playBtn.addEventListener("click", () => {
    playBtn.blur();
    startScreen.classList.add("hidden");
    gameStarted = true;
    playSound(660, 0.2, "triangle");
    resetGame();
});

nextLevelButton.addEventListener("click", () => {
    const idx = LEVEL_ORDER.indexOf(currentLevel);
    if (idx !== -1 && idx < LEVEL_ORDER.length - 1) {
        currentLevel = LEVEL_ORDER[idx + 1];
        syncMenuSelection();
        gameStarted = true;
        playSound(750, 0.2, "triangle");
        resetGame();
    }
});

menuButton.addEventListener("click", () => {
    if (animationId) {
        cancelAnimationFrame(animationId);
    }
    gameOver = true;
    gameStarted = false;
    syncMenuSelection();
    gameMessage.classList.add("hidden");
    startScreen.classList.remove("hidden");
});

// ===================================
// HELPERS
// ===================================

function overlap(a, b) {
    return (
        a.left < b.right &&
        a.right > b.left &&
        a.top < b.bottom &&
        a.bottom > b.top
    );
}

function getPlatforms() {
    const w = world.getBoundingClientRect();

    return [...document.querySelectorAll("#game-world .platform")]
        .map(element => {
            const r = element.getBoundingClientRect();
            const mover = movingPlatforms.find(m => m.element === element);
            return {
                element,
                x: r.left - w.left - world.clientLeft,
                y: world.clientHeight - (r.top - w.top - world.clientTop),
                width: r.width,
                bounce: element.classList.contains("bounce"),
                dx: mover ? mover.lastDx : 0
            };
        });
}

// ===================================
// MOUVEMENT DES PLATEFORMES
// ===================================

function movePlatforms(dt) {
    movingPlatforms.forEach(plat => {
        if (!plat.moves) {
            plat.lastDx = 0;
            return;
        }

        const oldX = plat.x;
        plat.x += plat.direction * plat.speed * dt;

        if (plat.x >= plat.max) {
            plat.x = plat.max;
            plat.direction = -1;
        }
        if (plat.x <= plat.min) {
            plat.x = plat.min;
            plat.direction = 1;
        }

        plat.lastDx = plat.x - oldX;
        plat.element.style.left = plat.x + "px";
    });
}

// ===================================
// START / RESET
// ===================================

function resetGame() {
    if (animationId) {
        cancelAnimationFrame(animationId);
    }

    restartButton.blur();
    nextLevelButton.blur();

    const cfg = LEVELS[currentLevel];
    activeStarsCount = cfg.starCount;

    world.classList.remove("level-easy", "level-medium", "level-hard");
    world.classList.add(cfg.themeClass);

    x = 30;
    y = 45;
    velocityY = 0;

    score = 0;
    lives = cfg.lives;
    collected = 0;

    isJumping = false;
    gameOver = false;
    lastTime = 0;
    invulnerableUntil = 0;
    bugsFrozenUntil = 0;

    keys.left = false;
    keys.right = false;

    freezeBtn.classList.remove("active");
    freezeBtn.textContent = "❄️ Freeze Bugs";
    domProgress.max = activeStarsCount;
    domProgress.value = 0;

    scoreDisplay.textContent = score;
    livesDisplay.textContent = lives;
    starsDisplay.textContent = "0/" + activeStarsCount;
    levelDisplay.textContent = cfg.label;

    allStars.forEach((star, index) => {
        if (index < activeStarsCount) {
            star.style.display = "block";
            star.dataset.collected = "false";
        } else {
            star.style.display = "none";
            star.dataset.collected = "true";
        }
    });

    const worldW = world.clientWidth || 850;
    const p1 = document.querySelector(".platform-1");
    const p2 = document.querySelector(".platform-2");
    const p3 = document.querySelector(".platform-3");
    const p4 = document.querySelector(".platform-4");
    const pMult = cfg.platformSpeedMult;

    [p1, p2, p3, p4].forEach(p => {
        p.style.width = cfg.platformWidth + "px";
    });

    movingPlatforms = [
        { element: p1, moves: cfg.platformsMove, x: worldW * 0.10, min: worldW * 0.04, max: worldW * 0.22, speed: 65 * pMult, direction: 1, lastDx: 0 },
        { element: p2, moves: cfg.platformsMove, x: worldW * 0.30, min: worldW * 0.22, max: worldW * 0.44, speed: 75 * pMult, direction: -1, lastDx: 0 },
        { element: p3, moves: cfg.platformsMove, x: worldW * 0.52, min: worldW * 0.43, max: worldW * 0.66, speed: 90 * pMult, direction: 1, lastDx: 0 },
        { element: p4, moves: cfg.platformsMove, x: worldW * 0.74, min: worldW * 0.65, max: worldW * 0.84, speed: 85 * pMult, direction: -1, lastDx: 0 }
    ];

    movingPlatforms.forEach(plat => {
        plat.element.style.left = plat.x + "px";
    });

    allEnemyElements.forEach(el => {
        el.classList.remove("frozen");
        el.style.display = "none";
    });

    const eMult = cfg.enemySpeedMult;
    const enemyConfigs = [
        {
            element: enemyGroundEl,
            x: worldW * 0.30,
            direction: 1,
            speed: 110 * eMult,
            min: worldW * 0.20,
            max: worldW * 0.85
        },
        {
            element: enemySkyEl,
            x: worldW * 0.65,
            direction: -1,
            speed: 135 * eMult,
            min: worldW * 0.22,
            max: worldW * 0.85
        },
        {
            element: enemyBossEl,
            x: worldW * 0.45,
            direction: 1,
            speed: 165 * eMult,
            min: worldW * 0.15,
            max: worldW * 0.82
        }
    ];

    enemies = enemyConfigs.slice(0, cfg.enemyCount);

    enemies.forEach(enemy => {
        enemy.element.style.display = "block";
        enemy.element.style.left = enemy.x + "px";
    });

    pingu.style.left = x + "px";
    pingu.style.bottom = y + "px";
    pingu.style.opacity = "1";
    pingu.style.transform = "scaleX(1)";

    gameMessage.classList.add("hidden");

    if (gameStarted) {
        animationId = requestAnimationFrame(gameLoop);
    }
}

// ===================================
// MOVEMENT
// ===================================

document.addEventListener("keydown", event => {
    if (gameStarted && !gameOver && ["ArrowLeft", "ArrowRight", "Space"].includes(event.code)) {
        event.preventDefault();
    }

    if (!gameStarted || gameOver || event.repeat) return;

    if (event.code === "ArrowLeft") {
        keys.left = true;
        pingu.style.transform = "scaleX(-1)";
    }
    if (event.code === "ArrowRight") {
        keys.right = true;
        pingu.style.transform = "scaleX(1)";
    }

    if (event.code === "Space" && !isJumping) {
        velocityY = 630;
        isJumping = true;
        playSound(420, 0.12, "square");
    }
});

document.addEventListener("keyup", event => {
    if (event.code === "ArrowLeft") keys.left = false;
    if (event.code === "ArrowRight") keys.right = false;
});

window.addEventListener("blur", () => {
    keys.left = false;
    keys.right = false;
});

// ===================================
// INTERACTION FREEZE BUGS (<button>)
// ===================================

function checkFreezeButton(timestamp) {
    const playerRect = pingu.getBoundingClientRect();
    const btnRect = freezeBtn.getBoundingClientRect();

    if (overlap(playerRect, btnRect) && timestamp > bugsFrozenUntil) {
        bugsFrozenUntil = timestamp + LEVELS[currentLevel].freezeDuration;
        freezeBtn.classList.add("active");
        freezeBtn.textContent = "🧊 Bugs Gelés !";
        allEnemyElements.forEach(el => el.classList.add("frozen"));
        playSound(520, 0.25, "sine");
    }

    if (bugsFrozenUntil > 0 && timestamp > bugsFrozenUntil) {
        bugsFrozenUntil = 0;
        freezeBtn.classList.remove("active");
        freezeBtn.textContent = "❄️ Freeze Bugs";
        allEnemyElements.forEach(el => el.classList.remove("frozen"));
    }
}

// ===================================
// COLLECT STARS
// ===================================

function collectStars() {
    const player = pingu.getBoundingClientRect();

    allStars.forEach(star => {
        if (star.dataset.collected === "true") return;

        if (overlap(player, star.getBoundingClientRect())) {
            star.dataset.collected = "true";
            star.style.display = "none";

            collected++;
            score += 10;

            scoreDisplay.textContent = score;
            starsDisplay.textContent = collected + "/" + activeStarsCount;
            domProgress.value = collected;
            playSound(880, 0.15, "sine");
        }
    });

    if (collected === activeStarsCount) {
        finishGame(true);
    }
}

// ===================================
// ENEMIES
// ===================================

function moveEnemies(dt, timestamp) {
    if (timestamp < bugsFrozenUntil) return;

    enemies.forEach(enemy => {
        enemy.x += enemy.direction * enemy.speed * dt;

        if (enemy.x >= enemy.max) enemy.direction = -1;
        if (enemy.x <= enemy.min) enemy.direction = 1;

        enemy.element.style.left = enemy.x + "px";
    });
}

function checkEnemies(timestamp) {
    if (timestamp < invulnerableUntil || timestamp < bugsFrozenUntil) return;

    const player = pingu.getBoundingClientRect();

    for (const enemy of enemies) {
        if (overlap(player, enemy.element.getBoundingClientRect())) {
            lives--;
            livesDisplay.textContent = lives;
            invulnerableUntil = timestamp + 1200;

            x = Math.max(0, x - 45);
            velocityY = 300;
            isJumping = true;
            playSound(160, 0.25, "sawtooth");

            if (lives <= 0) {
                finishGame(false);
            }
            break;
        }
    }
}

// ===================================
// GAME LOOP
// ===================================

function gameLoop(timestamp) {
    if (!gameStarted || gameOver) return;

    const dt = lastTime
        ? Math.min((timestamp - lastTime) / 1000, 0.03)
        : 0;

    lastTime = timestamp;

    movePlatforms(dt);

    let vx = 0;
    if (keys.left) vx -= 260;
    if (keys.right) vx += 260;

    x += vx * dt;

    const previousY = y;

    velocityY -= 1500 * dt;
    y += velocityY * dt;

    let onGround = false;

    if (velocityY <= 0) {
        for (const platform of getPlatforms()) {
            const horizontal =
                x + pingu.offsetWidth > platform.x &&
                x < platform.x + platform.width;

            const crossed =
                previousY >= platform.y - 3 &&
                y <= platform.y + 1;

            if (horizontal && crossed) {
                y = platform.y;

                if (platform.bounce && velocityY < -100) {
                    velocityY = 780;
                    isJumping = true;
                    onGround = false;
                    playSound(600, 0.18, "triangle");
                } else {
                    velocityY = 0;
                    isJumping = false;
                    onGround = true;
                    x += platform.dx;
                }
                break;
            }
        }
    }

    if (y <= 0) {
        y = 0;
        velocityY = 0;
        isJumping = false;
        onGround = true;
    }

    if (!onGround && velocityY !== 0) {
        isJumping = true;
    }

    x = Math.max(0, Math.min(x, world.clientWidth - pingu.offsetWidth));

    pingu.style.left = x + "px";
    pingu.style.bottom = y + "px";

    checkFreezeButton(timestamp);
    moveEnemies(dt, timestamp);
    collectStars();

    if (gameOver) return;

    checkEnemies(timestamp);

    if (gameOver) return;

    pingu.style.opacity =
        timestamp < invulnerableUntil &&
        Math.floor(timestamp / 100) % 2
            ? "0.3"
            : "1";

    animationId = requestAnimationFrame(gameLoop);
}

// ===================================
// FINISH GAME
// ===================================

function finishGame(won) {
    if (gameOver) return;

    gameOver = true;
    gameStarted = false;

    keys.left = false;
    keys.right = false;

    gameMessage.classList.remove("hidden");

    const idx = LEVEL_ORDER.indexOf(currentLevel);
    const hasNextLevel = won && idx < LEVEL_ORDER.length - 1;

    if (hasNextLevel) {
        const nextLvlName = LEVELS[LEVEL_ORDER[idx + 1]].label;
        nextLevelButton.textContent = `➡️ Go to Next Level (${nextLvlName})`;
        nextLevelButton.classList.remove("hidden");
    } else {
        nextLevelButton.classList.add("hidden");
    }

    if (won) {
        messageTitle.textContent = idx === LEVEL_ORDER.length - 1
            ? "👑 CHAMPION ULTIME ! TOUS LES NIVEAUX TERMINÉS !"
            : `🏆 BRAVO ! NIVEAU ${LEVELS[currentLevel].label} RÉUSSI !`;

        messageText.textContent = hasNextLevel
            ? `Score : ${score} — Ready for the next level ?`
            : `Pingu saved the entire KPS server! Final score : ${score}`;
    } else {
        messageTitle.textContent = `💀 GAME OVER (${LEVELS[currentLevel].label})`;
        messageText.textContent = `Les bugs ont eu raison de Pingu... Recommence ce niveau pour le battre !`;
    }
}

// ===================================
// RESTART (Rejouer le même niveau)
// ===================================

restartButton.addEventListener("click", () => {
    gameStarted = true;
    resetGame();
});

// ===================================
// INITIALISATION (en attente du clic PLAY)
// ===================================

gameStarted = false;
const initCfg = LEVELS[currentLevel];
levelDisplay.textContent = initCfg.label;
livesDisplay.textContent = initCfg.lives;
starsDisplay.textContent = "0/" + initCfg.starCount;
domProgress.max = initCfg.starCount;
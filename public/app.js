const socket = io();

const setupScreen = document.querySelector("#setup-screen");
const lobbyScreen = document.querySelector("#lobby-screen");
const gameScreen = document.querySelector("#game-screen");
const setupForm = document.querySelector("#setup-form");
const setupTitle = document.querySelector("#setup-title");
const setupDescription = document.querySelector("#setup-description");
const roomCodeField = document.querySelector("#room-code-field");
const roomCodeInput = document.querySelector("#room-code");
const playerNameInput = document.querySelector("#player-name");
const submitButton = document.querySelector("#submit-button");
const roomCodeDisplay = document.querySelector("#room-code-display");
const playerList = document.querySelector("#player-list");
const playerCount = document.querySelector("#player-count");
const startGameButton = document.querySelector("#start-game-button");
const startMessage = document.querySelector("#start-message");
const leaveRoomButton = document.querySelector("#leave-room-button");
const backHomeLink = document.querySelector("#back-home-link");
const playerBanner = document.querySelector("#player-banner");
const bannerRoomCode = document.querySelector("#banner-room-code");
const bannerPlayerName = document.querySelector("#banner-player-name");
const bannerHostBadge = document.querySelector("#banner-host-badge");
const toastContainer = document.querySelector("#toast-container");
const roleRevealScreen = document.querySelector("#role-reveal-screen");
const roleRevealPrefix = document.querySelector("#role-reveal-prefix");
const roleWheel = document.querySelector("#role-wheel");
const nightScreen = document.querySelector("#night-screen");
const nightLines = document.querySelector("#night-lines");
const actionPanel = document.querySelector("#action-panel");
const actionTitle = document.querySelector("#action-title");
const actionWarning = document.querySelector("#action-warning");
const actionOptions = document.querySelector("#action-options");
const actionResult = document.querySelector("#action-result");
const privateChatScreen = document.querySelector("#private-chat-screen");

const params = new URLSearchParams(window.location.search);
const setupMode = params.get("mode") === "join" ? "join" : "host";
const roleNames = [
  "Murderer",
  "Poisoner",
  "Doctor",
  "Guardian",
  "Neighbour",
  "Undertaker",
  "Nurse",
  "Villager",
];
let currentRoomCode = "";
let currentPlayerId = "";
let currentIsHost = false;
let currentPlayerName = "";
let currentRole = "";
let currentPoisoned = false;
let currentNightPlayers = [];
let revealRunId = 0;
let nightRunId = 0;

function configureSetup() {
  if (setupMode === "join") {
    setupTitle.textContent = "Join a Game";
    setupDescription.textContent = "Enter the 4-letter code from your host.";
    roomCodeField.classList.remove("hidden");
    roomCodeInput.required = true;
    submitButton.textContent = "Join Room";
  }
}

function showScreen(screen) {
  [setupScreen, lobbyScreen, gameScreen].forEach((element) => {
    element.classList.toggle("hidden", element !== screen);
  });
}

function showCinematicScreen(screen) {
  [roleRevealScreen, nightScreen, privateChatScreen].forEach((element) => {
    element.classList.toggle("hidden", element !== screen);
  });
  roleRevealScreen.classList.remove("fade-out");
  showScreen(gameScreen);
}

function setFormError(message) {
  submitButton.disabled = false;
  showToast(message, "error");
}

function clearLocalState() {
  localStorage.removeItem("playerId");
  localStorage.removeItem("roomCode");
  currentRoomCode = "";
  currentPlayerId = "";
  currentIsHost = false;
}

function showToast(message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;

  const icon = document.createElement("span");
  icon.className = "toast-icon";
  icon.textContent = type === "success" ? "✓" : "✕";

  const text = document.createElement("span");
  text.className = "toast-message";
  text.textContent = message;

  toast.append(icon, text);

  if (toastContainer.childElementCount >= 2) {
    const oldest = toastContainer.firstElementChild;
    oldest.classList.add("toast-leaving");
    setTimeout(() => oldest.remove(), 260);
  }

  toastContainer.append(toast);
  requestAnimationFrame(() => toast.classList.add("toast-visible"));
  setTimeout(() => {
    toast.classList.remove("toast-visible");
    toast.classList.add("toast-leaving");
    setTimeout(() => toast.remove(), 260);
  }, 3000);
}

function updatePlayerBanner(room) {
  const me = room.players.find(
    (player) => player.playerId === currentPlayerId,
  );
  currentPlayerName = me?.name || currentPlayerName;
  currentIsHost = Boolean(me?.isHost);
  bannerRoomCode.textContent = room.code;
  bannerPlayerName.textContent = currentPlayerName;
  bannerHostBadge.classList.toggle("hidden", !currentIsHost);
  playerBanner.classList.remove("hidden");
}

function goHome(message = "") {
  clearLocalState();
  socket.disconnect();
  window.location.assign(message ? `/?message=${message}` : "/");
}

function redirectWithPendingToast(message) {
  clearLocalState();
  sessionStorage.setItem("pendingToast", message);
  socket.disconnect();
  window.location.href = "/";
}

function renderLobby(room) {
  currentRoomCode = room.code;
  roomCodeDisplay.textContent = room.code;
  playerCount.textContent = `${room.players.length} ${
    room.players.length === 1 ? "player" : "players"
  } joined`;
  playerList.replaceChildren();

  const me = room.players.find(
    (player) => player.playerId === currentPlayerId,
  );
  currentIsHost = Boolean(me?.isHost);

  room.players.forEach((player) => {
    const card = document.createElement("article");
    card.className = "player-card";

    const avatar = document.createElement("span");
    avatar.className = "player-avatar";
    avatar.textContent = player.name.charAt(0).toUpperCase();

    const name = document.createElement("span");
    name.className = "player-name";
    name.textContent = player.name;

    card.append(avatar, name);

    if (player.isHost) {
      const badge = document.createElement("span");
      badge.className = "host-badge";
      badge.textContent = "HOST";
      card.append(badge);
    }

    if (currentIsHost && player.playerId !== currentPlayerId) {
      const kickButton = document.createElement("button");
      kickButton.type = "button";
      kickButton.className = "kick-player-button";
      kickButton.textContent = "✖";
      kickButton.setAttribute(
        "aria-label",
        `Kick ${player.name}`,
      );
      kickButton.addEventListener("click", () => {
        socket.emit(
          "kickPlayer",
          { code: currentRoomCode, playerId: player.playerId },
          (result) => {
            if (!result?.ok) {
              showToast(result?.error || "Unable to kick player.", "error");
            }
          },
        );
      });
      card.append(kickButton);
    }

    playerList.append(card);
  });

  startGameButton.classList.toggle("hidden", !currentIsHost);
  startMessage.classList.toggle("hidden", currentIsHost);

  if (currentIsHost) {
    const needsPlayers = room.players.length < 5;
    startGameButton.disabled = needsPlayers;
    startGameButton.textContent = needsPlayers
      ? `Need ${5 - room.players.length} more ${
          5 - room.players.length === 1 ? "player" : "players"
        }`
      : "Start Game";
  }

  updatePlayerBanner(room);
  showScreen(lobbyScreen);
}

function handleAcknowledgement(result, fallbackError) {
  if (!result?.ok) {
    setFormError(result?.error || fallbackError);
    return false;
  }

  return true;
}

function wait(milliseconds) {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

function setRoleText(element, role) {
  element.dataset.role = role;
  element.className = `role-text role-${role.toLowerCase()}`;
}

async function typeText(element, text, delayMs, runId, runType) {
  element.textContent = "";
  for (let index = 0; index < text.length; index += 1) {
    const isCancelled =
      runType === "reveal"
        ? runId !== revealRunId
        : runType === "night" && runId !== nightRunId;
    if (isCancelled) {
      return;
    }
    element.textContent += text[index];
    await wait(delayMs);
  }
}

function startRoleWheel(finalRole, runId) {
  let roleIndex = 0;
  let intervalId;
  let stageIndex = 0;
  const stages = [
    { intervalMs: 55, durationMs: 750 },
    { intervalMs: 120, durationMs: 750 },
    { intervalMs: 230, durationMs: 750 },
    { intervalMs: 390, durationMs: 750 },
  ];

  const cycleRole = () => {
    const role = roleNames[roleIndex % roleNames.length];
    roleIndex += 1;
    roleWheel.textContent = `[${role}]`;
    setRoleText(roleWheel, role);
  };

  const scheduleStage = () => {
    clearInterval(intervalId);
    if (runId !== revealRunId) {
      return;
    }
    const stage = stages[stageIndex];
    intervalId = setInterval(cycleRole, stage.intervalMs);

    setTimeout(() => {
      stageIndex += 1;
      if (stageIndex < stages.length) {
        scheduleStage();
      } else {
        clearInterval(intervalId);
        roleWheel.textContent = `[${finalRole}]`;
        setRoleText(roleWheel, finalRole);
      }
    }, stage.durationMs);
  };

  scheduleStage();
}

function startRoleReveal(role, durationMs = 8_500) {
  revealRunId += 1;
  const runId = revealRunId;
  currentRole = role;
  showCinematicScreen(roleRevealScreen);
  roleRevealPrefix.textContent = "";
  roleWheel.textContent = "";
  typeText(roleRevealPrefix, "You are the ", 85, runId, "reveal");
  startRoleWheel(role, runId);

  setTimeout(() => {
    if (runId === revealRunId) {
      roleRevealScreen.classList.add("fade-out");
    }
  }, durationMs - 500);
}

function createNightLine(line) {
  const paragraph = document.createElement("p");
  paragraph.className = "night-line";

  const prefix = document.createElement("span");
  prefix.className = "cinematic-text";
  paragraph.append(prefix);

  if (line.role) {
    const role = document.createElement("span");
    role.className = "role-text";
    setRoleText(role, line.role);
    paragraph.append(role);

    const suffix = document.createElement("span");
    suffix.className = "cinematic-text";
    paragraph.append(suffix);
    return { paragraph, prefix, role, suffix };
  }

  return { paragraph, prefix };
}

async function typeNightLine(line, runId) {
  const elements = createNightLine(line);
  nightLines.append(elements.paragraph);

  await typeText(elements.prefix, line.prefix, 95, runId, "night");
  if (line.role) {
    await typeText(elements.role, `[${line.role}]`, 95, runId, "night");
    await typeText(elements.suffix, line.suffix, 95, runId, "night");
  }

  elements.paragraph.classList.add("line-complete");
  return elements;
}

function createActionButton(player, onSelect) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "action-option";
  button.textContent = player.name;
  button.addEventListener("click", () => onSelect(player));
  return button;
}

function disableActionOptions() {
  actionOptions.querySelectorAll("button").forEach((button) => {
    button.disabled = true;
  });
}

function emitNightAction(action, targetId, callback) {
  socket.emit(
    "night_action",
    { code: currentRoomCode, action, targetId },
    (result) => {
      if (!result?.ok) {
        actionResult.textContent = result?.error || "Action unavailable.";
        actionResult.classList.add("action-error");
        return;
      }

      actionResult.classList.remove("action-error");
      if (action === "check") {
        actionResult.textContent = `Result: ${result.result}`;
      } else if (action === "neighbour") {
        actionTitle.textContent = `Evil neighbours detected: ${result.result}`;
      } else {
        actionResult.textContent = result.result;
      }
      disableActionOptions();
      callback?.(result);
    },
  );
}

function renderPlayerActions(role, action, excludeSelf) {
  actionOptions.replaceChildren();
  const options = currentNightPlayers.filter(
    (player) => !excludeSelf || player.playerId !== currentPlayerId,
  );

  options.forEach((player) => {
    const button = createActionButton(player, () => {
      emitNightAction(action, player.playerId);
    });
    actionOptions.append(button);
  });
}

function showMurdererAction() {
  actionTitle.textContent = "Select a player to kill.";
  actionWarning.classList.toggle("hidden", !currentPoisoned);
  actionWarning.textContent = currentPoisoned
    ? "You have been poisoned. You cannot kill tonight."
    : "";
  actionOptions.replaceChildren();

  currentNightPlayers
    .filter((player) => player.playerId !== currentPlayerId)
    .forEach((player) => {
      const button = createActionButton(player, () => {
        emitNightAction("kill", player.playerId);
      });
      button.disabled = currentPoisoned;
      actionOptions.append(button);
    });
}

function showActionPanel(role) {
  actionPanel.classList.remove("hidden");
  actionPanel.classList.remove("slide-up");
  void actionPanel.offsetWidth;
  actionPanel.classList.add("slide-up");
  actionWarning.classList.add("hidden");
  actionWarning.textContent = "";
  actionResult.textContent = "";
  actionResult.classList.remove("action-error");

  if (role === "Poisoner") {
    actionTitle.textContent = "Select a player to poison.";
    renderPlayerActions(role, "poison", true);
  } else if (role === "Murderer") {
    showMurdererAction();
  } else if (role === "Guardian") {
    actionTitle.textContent = "Select a player to protect.";
    renderPlayerActions(role, "protect", false);
  } else if (role === "Doctor") {
    actionTitle.textContent = "Select a player to check.";
    renderPlayerActions(role, "check", false);
  } else if (role === "Neighbour") {
    actionTitle.textContent = "Evil neighbours detected...";
    actionOptions.replaceChildren();
    emitNightAction("neighbour");
  }
}

async function runNightSequence(lines, runId) {
  for (const line of lines) {
    if (runId !== nightRunId) {
      return;
    }
    await typeNightLine(line, runId);
    if (line.role && line.role === currentRole) {
      showActionPanel(line.role);
    }
    await wait(850);
  }
}

function startNightSequence(payload) {
  nightRunId += 1;
  const runId = nightRunId;
  currentRole = payload.role;
  currentPoisoned = payload.poisoned;
  currentNightPlayers = payload.alivePlayers;
  showCinematicScreen(nightScreen);
  nightLines.replaceChildren();
  actionPanel.classList.add("hidden");
  runNightSequence(payload.lines, runId);
}

function showPrivateChatStarting() {
  nightRunId += 1;
  showCinematicScreen(privateChatScreen);
}

setupForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitButton.disabled = true;

  const payload = {
    name: playerNameInput.value,
    code: roomCodeInput.value,
  };
  const eventName = setupMode === "join" ? "join_room" : "create_room";

  socket.emit(eventName, payload, (result) => {
    if (!handleAcknowledgement(result, "Unable to connect to the room.")) {
      return;
    }

    currentRoomCode = result.code;
    currentPlayerId = result.playerId;
    currentPlayerName = playerNameInput.value.trim();
    localStorage.setItem("roomCode", currentRoomCode);
    localStorage.setItem("playerId", currentPlayerId);
  });
});

backHomeLink.addEventListener("click", (event) => {
  event.preventDefault();
  goHome();
});

leaveRoomButton.addEventListener("click", () => {
  socket.emit(
    "leaveRoom",
    { code: currentRoomCode },
    (result) => {
      if (!result?.ok) {
        showToast(result?.error || "Unable to leave room.", "error");
      } else {
        goHome();
      }
    },
  );
});

startGameButton.addEventListener("click", () => {
  startGameButton.disabled = true;
  socket.emit("start_game", { code: currentRoomCode }, (result) => {
    if (!result?.ok) {
      startGameButton.disabled = false;
      startMessage.textContent = result?.error || "Unable to start the game.";
      startMessage.classList.remove("hidden");
      showToast(result?.error || "Unable to start the game.", "error");
    }
  });
});

socket.on("connect", () => {
  const storedPlayerId = localStorage.getItem("playerId");
  const storedRoomCode = localStorage.getItem("roomCode");

  if (storedPlayerId && storedRoomCode) {
    currentPlayerId = storedPlayerId;
    currentRoomCode = storedRoomCode;
    socket.emit(
      "reconnectPlayer",
      { playerId: storedPlayerId, roomCode: storedRoomCode },
      (result) => {
        if (!result?.ok) {
          redirectWithPendingToast(
            result?.error || "Unable to reconnect.",
          );
        }
      },
    );
  }
});

socket.on("room_update", (room) => {
  currentPlayerId =
    localStorage.getItem("playerId") || currentPlayerId;

  if (room.state === "ROOM_ENDED") {
    goHome("host-ended");
    return;
  }

  if (room.state === "LOBBY") {
    renderLobby(room);
  } else {
    updatePlayerBanner(room);
    showScreen(gameScreen);
  }
});

socket.on("role_reveal", (payload) => {
  startRoleReveal(payload.role, payload.revealDurationMs);
});

socket.on("night_phase", (payload) => {
  startNightSequence(payload);
});

socket.on("night_status", (payload) => {
  currentPoisoned = payload.poisoned;
  if (currentRole === "Murderer" && !actionPanel.classList.contains("hidden")) {
    showMurdererAction();
  }
});

socket.on("night_end", () => {
  showPrivateChatStarting();
});

socket.on("kicked", () => {
  redirectWithPendingToast("You have been kicked from the room.");
});

socket.on("roomClosed", () => {
  if (currentIsHost) {
    goHome();
    return;
  }

  redirectWithPendingToast("The Host has ended the room.");
});

configureSetup();

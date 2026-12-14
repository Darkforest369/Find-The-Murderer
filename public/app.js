const socket = io();

const setupScreen = document.querySelector("#setup-screen");
const lobbyScreen = document.querySelector("#lobby-screen");
const gameScreen = document.querySelector("#game-screen");
const gameMain = document.querySelector("#game-main");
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
const roleWheelTrack = document.querySelector("#role-wheel-track");
const sidebarRole = document.querySelector("#sidebar-role");
const nightScreen = document.querySelector("#night-screen");
const nightStepElement = document.querySelector("#night-step");
const actionPanel = document.querySelector("#action-panel");
const actionTitle = document.querySelector("#action-title");
const actionWarning = document.querySelector("#action-warning");
const actionOptions = document.querySelector("#action-options");
const actionResult = document.querySelector("#action-result");
const actionConfirmation = document.querySelector("#action-confirmation");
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
let roleRevealInProgress = false;
let roleRevealPauseTimer = null;
let roleRevealScaleFallback = null;
let roleRevealFadeOutTimer = null;
let roleRevealFadeOutInProgress = false;
let pendingNightStep = null;
let currentNightStepKey = "";
let lastRenderedStepIndex = -1;
let isTyping = false;
let currentTypingLineId = null;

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

function clearNightOverlays() {
  roleRevealScreen.classList.add("hidden");
  roleRevealScreen.classList.remove("fade-out");
  roleRevealScreen.getAnimations?.().forEach((animation) => {
    animation.cancel();
  });
  ["opacity", "display", "z-index"].forEach((property) => {
    roleRevealScreen.style.removeProperty(property);
  });

  gameMain.style.removeProperty("opacity");
  gameMain.style.removeProperty("display");
  gameMain.style.removeProperty("z-index");
  gameMain.style.display = "none";
  void gameMain.offsetHeight;
  gameMain.style.removeProperty("display");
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

  const firstToast = toastContainer.firstElementChild;
  const step = firstToast
    ? firstToast.getBoundingClientRect().height + 10
    : 0;
  const existingToasts = Array.from(toastContainer.children);

  if (toastContainer.childElementCount >= 2) {
    const oldest = toastContainer.firstElementChild;
    oldest.classList.add("toast-pushed-out");
    oldest.style.transition = "none";
    oldest.style.transform = `translateY(${step}px)`;
    void oldest.offsetHeight;
    let fadeStarted = false;
    const startFade = () => {
      if (fadeStarted) {
        return;
      }
      fadeStarted = true;
      oldest.style.transition = "opacity 100ms ease-out";
      oldest.style.opacity = "0";
      setTimeout(() => oldest.remove(), 110);
    };
    const fallback = setTimeout(startFade, 320);
    oldest.addEventListener(
      "transitionend",
      (event) => {
        if (event.propertyName !== "transform") {
          return;
        }
        clearTimeout(fallback);
        startFade();
      },
      { once: true },
    );
    requestAnimationFrame(() => {
      oldest.style.removeProperty("transition");
      requestAnimationFrame(() => {
        oldest.style.transform = `translateY(${2 * step}px)`;
      });
    });
  }

  toastContainer.append(toast);
  existingToasts.forEach((existingToast, index) => {
    if (
      existingToast.classList.contains("toast-leaving") ||
      existingToast.classList.contains("toast-pushed-out")
    ) {
      return;
    }

    const targetSlot =
      existingToasts.length === 2 && index === 1 ? 1 : index + 1;
    existingToast.style.transition = "none";
    existingToast.style.transform = "translateY(0)";
    void existingToast.offsetHeight;
    requestAnimationFrame(() => {
      existingToast.style.removeProperty("transition");
      requestAnimationFrame(() => {
        existingToast.style.transform =
          `translateY(${targetSlot * step}px)`;
      });
    });
  });

  requestAnimationFrame(() => {
    toast.classList.add("toast-visible", "toast-entering");
    setTimeout(() => toast.classList.remove("toast-entering"), 350);
  });
  setTimeout(() => {
    toast.classList.remove("toast-visible", "toast-entering");
    toast.classList.add("toast-leaving");
    setTimeout(() => toast.remove(), 300);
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

function normalizeRole(role) {
  return roleNames.includes(role) ? role : "Villager";
}

function updateRoleBanner(role, revealed) {
  if (!revealed) {
    sidebarRole.classList.add("hidden");
    sidebarRole.textContent = "";
    return;
  }

  const resolvedRole = normalizeRole(role);
  setRoleText(sidebarRole, resolvedRole);
  sidebarRole.classList.add("sidebar-role");
  sidebarRole.textContent = resolvedRole;
  sidebarRole.classList.remove("hidden");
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
  roleWheelTrack.replaceChildren();
  roleWheel.scrollLeft = 0;
  roleWheel.classList.remove("wheel-finished");

  const repeatedRoles = [
    ...roleNames,
    ...roleNames,
    ...roleNames,
    ...roleNames,
    ...roleNames,
    ...roleNames,
    ...roleNames,
  ];
  repeatedRoles.forEach((role) => {
    const item = document.createElement("span");
    item.textContent = role;
    setRoleText(item, role);
    item.classList.add("role-wheel-item");
    roleWheelTrack.append(item);
  });

  const finalIndex =
    roleNames.length * 4 + roleNames.indexOf(finalRole);
  const targetElement = roleWheelTrack.children[finalIndex];
  targetElement.classList.add("selected");

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (runId !== revealRunId) {
        return;
      }

      const targetCenter =
        targetElement.offsetLeft + targetElement.offsetWidth / 2;
      const finalScrollLeft =
        targetCenter - roleWheel.clientWidth / 2;
      const durationMs = 3_500;
      const startTime = performance.now();

      function animateWheel(now) {
        if (runId !== revealRunId) {
          return;
        }

        const elapsedMs = now - startTime;
        const progress = Math.min(elapsedMs / durationMs, 1);
        const easedProgress = 1 - Math.pow(1 - progress, 4);
        roleWheel.scrollLeft = finalScrollLeft * easedProgress;

        if (progress < 1) {
          requestAnimationFrame(animateWheel);
          return;
        }

        roleWheel.scrollLeft = finalScrollLeft;
        updateRoleBanner(finalRole, true);
        targetElement.addEventListener(
          "transitionend",
          handleRoleRevealScaleComplete,
          { once: true },
        );
        clearTimeout(roleRevealScaleFallback);
        roleRevealScaleFallback = setTimeout(
          handleRoleRevealScaleComplete,
          850,
        );
        roleWheel.classList.add("wheel-finished");
      }

      requestAnimationFrame(animateWheel);
    });
  });
}

function startRoleReveal(role, durationMs = 5_000) {
  revealRunId += 1;
  const runId = revealRunId;
  clearTimeout(roleRevealPauseTimer);
  roleRevealPauseTimer = null;
  clearTimeout(roleRevealScaleFallback);
  roleRevealScaleFallback = null;
  clearTimeout(roleRevealFadeOutTimer);
  roleRevealFadeOutTimer = null;
  roleRevealFadeOutInProgress = false;
  roleRevealInProgress = true;
  pendingNightStep = null;
  const revealedRole = normalizeRole(role);
  currentRole = revealedRole;
  showCinematicScreen(roleRevealScreen);
  roleRevealPrefix.textContent = "You are the";
  updateRoleBanner(null, false);
  startRoleWheel(revealedRole, runId);

}

function handleRoleRevealScaleComplete(event) {
  if (event && event.propertyName !== "transform") {
    return;
  }

  clearTimeout(roleRevealScaleFallback);
  roleRevealScaleFallback = null;
  roleRevealInProgress = false;
  clearTimeout(roleRevealPauseTimer);
  roleRevealPauseTimer = setTimeout(() => {
    roleRevealPauseTimer = null;
    roleRevealFadeOutInProgress = true;
    roleRevealScreen.addEventListener(
      "animationend",
      handleRoleRevealFadeOutComplete,
      { once: true },
    );
    clearTimeout(roleRevealFadeOutTimer);
    roleRevealFadeOutTimer = setTimeout(
      handleRoleRevealFadeOutComplete,
      550,
    );
    roleRevealScreen.classList.add("fade-out");
  }, 3_000);
}

function handleRoleRevealFadeOutComplete(event) {
  if (event && event.animationName !== "cinematic-fade-out") {
    return;
  }

  clearTimeout(roleRevealFadeOutTimer);
  roleRevealFadeOutTimer = null;
  roleRevealFadeOutInProgress = false;
  socket.emit("role_reveal_done", {
    code: currentRoomCode,
  });
}

function createNightStep(step) {
  const paragraph = document.createElement("p");
  paragraph.className = "night-step-line";

  const prefix = document.createElement("span");
  prefix.className = "cinematic-text";
  paragraph.append(prefix);

  if (step.role) {
    const role = document.createElement("span");
    role.className = "role-text";
    setRoleText(role, step.role);
    paragraph.append(role);

    const suffix = document.createElement("span");
    suffix.className = "cinematic-text";
    paragraph.append(suffix);
    return { paragraph, prefix, role, suffix };
  }

  return { paragraph, prefix };
}

async function typeNightStep(
  step,
  runId,
  immediate = false,
  lineId = null,
) {
  const elements = createNightStep(step);
  nightStepElement.replaceChildren(elements.paragraph);

  if (immediate) {
    elements.prefix.textContent = step.prefix;
    if (step.role) {
      elements.role.textContent = step.role;
      elements.suffix.textContent = step.suffix;
    }
    elements.paragraph.classList.add("step-complete");
    return elements;
  }

  currentTypingLineId = lineId;
  await typeText(elements.prefix, step.prefix, 20, runId, "night");
  if (step.role) {
    await typeText(elements.role, step.role, 20, runId, "night");
    await typeText(elements.suffix, step.suffix, 20, runId, "night");
  }

  elements.paragraph.classList.add("step-complete");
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
  disableActionOptions();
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
      actionResult.textContent = "";
      callback?.(result, targetId);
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
      const callback =
        action === "check"
          ? (result) =>
              showActionConfirmation(
                `${player.name} tested ${result.result}`,
                result.result,
              )
          : action === "poison"
            ? () =>
                showActionConfirmation(
                  `You picked ${player.name}`,
                  "",
                  true,
                )
            : action === "protect"
              ? () =>
                  showActionConfirmation(
                    `You protected ${player.name}`,
                    "",
                    false,
                    true,
                  )
            : undefined;
      emitNightAction(action, player.playerId, callback);
    });
    actionOptions.append(button);
  });
}

function showMurdererAction(poisoned = currentPoisoned) {
  actionTitle.textContent = "Select a player to kill.";
  actionWarning.classList.toggle("hidden", !poisoned);
  actionWarning.textContent = poisoned
    ? "You have been poisoned. You cannot kill tonight."
    : "";
  actionOptions.replaceChildren();

  currentNightPlayers
    .filter((player) => player.playerId !== currentPlayerId)
    .forEach((player) => {
      const button = createActionButton(player, () => {
        emitNightAction("kill", player.playerId, () => {
          showActionConfirmation(
            `You picked ${player.name}`,
            "",
            true,
          );
        });
      });
      button.disabled = poisoned;
      actionOptions.append(button);
    });
}

function showActionPanel(role, payload) {
  actionPanel.classList.remove("hidden");
  actionPanel.classList.remove("slide-up");
  void actionPanel.offsetWidth;
  actionPanel.classList.add("slide-up");
  actionWarning.classList.add("hidden");
  actionWarning.textContent = "";
  actionResult.textContent = "";
  actionResult.classList.remove("action-error");
  hideActionConfirmation();

  if (role === "Poisoner") {
    actionTitle.textContent = "Select a player to poison.";
    renderPlayerActions(role, "poison", true);
  } else if (role === "Murderer") {
    showMurdererAction(payload.poisonedMurderer);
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

function showInfoPanel(info) {
  if (!info) {
    actionPanel.classList.add("hidden");
    return;
  }

  actionPanel.classList.remove("hidden");
  actionPanel.classList.remove("slide-up");
  void actionPanel.offsetWidth;
  actionPanel.classList.add("slide-up");
  actionTitle.textContent = `${info.label}: ${info.value}`;
  actionWarning.classList.add("hidden");
  actionOptions.replaceChildren();
  actionResult.textContent = "";
  hideActionConfirmation();

  actionTitle.replaceChildren();
  if (info.label === "Evil neighbours detected") {
    const count = Number(info.value.match(/\d+/)?.[0]);
    const countElement = document.createElement("span");
    countElement.className = `neighbour-count neighbour-count-${count}`;
    countElement.textContent = String(count);
    actionTitle.append("Evil Neighbour Detected:\u00a0", countElement);
  } else if (info.role) {
    const prefix = info.value.slice(0, info.value.lastIndexOf(info.role));
    const role = document.createElement("span");
    role.className = `role-text role-${info.role.toLowerCase()}`;
    role.textContent = info.role;
    actionTitle.append(prefix, role);
  } else {
    actionTitle.textContent = info.value;
  }
}

function hideActionConfirmation() {
  actionPanel.classList.remove("confirmation-active");
  actionConfirmation.classList.add("hidden");
  actionConfirmation.replaceChildren();
}

function showActionConfirmation(
  text,
  result = "",
  isEvil = false,
  isProtected = false,
) {
  actionPanel.classList.add("confirmation-active");
  actionConfirmation.classList.remove("hidden");
  actionConfirmation.replaceChildren();
  actionConfirmation.classList.toggle(
    "confirmation-evil",
    isEvil,
  );
  actionConfirmation.classList.toggle(
    "confirmation-protected",
    isProtected,
  );

  if (!result) {
    actionConfirmation.textContent = text;
    return;
  }

  const resultIndex = text.lastIndexOf(result);
  const prefix = text.slice(0, resultIndex);
  const resultContainer = document.createElement("span");
  const resultElement = document.createElement("span");
  resultElement.className =
    result.toUpperCase() === "POSITIVE"
      ? "result-positive"
      : "result-negative";
  resultElement.textContent =
    result.toUpperCase() === "POSITIVE" ? "Positive" : "Negative";
  resultContainer.append(prefix, resultElement);
  actionConfirmation.append(resultContainer);
}

async function renderNightStep(payload, runId, immediate = false) {
  if (runId !== nightRunId) {
    return;
  }

  actionPanel.classList.add("hidden");
  hideActionConfirmation();
  await typeNightStep(
    payload.step,
    runId,
    immediate,
    `${payload.round}:${payload.stepIndex}`,
  );

  if (runId !== nightRunId) {
    return;
  }

  isTyping = false;
  socket.emit("line_typed", {
    code: currentRoomCode,
    stepIndex: payload.stepIndex,
  });

  if (payload.canAct) {
    showActionPanel(payload.step.role, payload);
  } else if (
    payload.poisonedMurderer &&
    payload.role === "Murderer"
  ) {
    showActionPanel(payload.step.role, payload);
  } else if (payload.info) {
    showInfoPanel(payload.info);
  }
}

function startNightSequence(payload, immediate = false) {
  const stepKey = `${payload.round}:${payload.stepIndex}`;
  if (
    stepKey === lastRenderedStepIndex ||
    (stepKey === currentTypingLineId && isTyping)
  ) {
    return;
  }

  lastRenderedStepIndex = stepKey;
  currentTypingLineId = stepKey;
  if (stepKey === currentNightStepKey) {
    return;
  }
  currentNightStepKey = stepKey;

  nightRunId += 1;
  const runId = nightRunId;
  currentRole = normalizeRole(payload.role);
  updateRoleBanner(currentRole, true);
  currentPoisoned = payload.poisoned;
  currentNightPlayers = payload.alivePlayers;
  clearNightOverlays();
  showCinematicScreen(nightScreen);
  nightStepElement.replaceChildren();
  actionPanel.classList.add("hidden");
  isTyping = true;
  renderNightStep(payload, runId, immediate);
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

    if (room.state === "NIGHT_PHASE") {
      clearNightOverlays();
      socket.emit(
        "request_game_state",
        { code: room.code },
        (result) => {
          if (result?.ok && result.nightStep) {
            startNightSequence(
              result.nightStep,
              result.nightState?.elapsedMs > 0,
            );
          }
        },
      );
    }
  }
});

socket.on("role_reveal", (payload) => {
  startRoleReveal(payload?.role, payload?.revealDurationMs);
});

socket.on("night_state", (payload) => {
  if (
    roleRevealInProgress ||
    roleRevealPauseTimer ||
    roleRevealFadeOutInProgress
  ) {
    pendingNightStep = {
      payload: payload?.nightStep,
      immediate: payload?.nightState?.elapsedMs > 0,
    };
    return;
  }

  if (pendingNightStep) {
    const storedPayload = pendingNightStep;
    pendingNightStep = null;
    startNightSequence(storedPayload.payload, storedPayload.immediate);
  } else {
    startNightSequence(
      payload?.nightStep,
      payload?.nightState?.elapsedMs > 0,
    );
  }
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

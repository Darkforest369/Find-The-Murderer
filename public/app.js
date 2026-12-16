const socket = io();

const setupScreen = document.querySelector("#setup-screen");
const lobbyScreen = document.querySelector("#lobby-screen");
const gameScreen = document.querySelector("#game-screen");
const gameMain = document.querySelector("#game-main");
const appShell = document.querySelector("#app");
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
const gameSidebar = document.querySelector("#game-sidebar");
const sidebarChat = document.querySelector("#sidebar-chat");
const desktopChatList = document.querySelector("#desktop-chat-list");
const phoneChatIcons = document.querySelector("#phone-chat-icons");
const chatIconButton = document.querySelector("#chat-icon-button");
const phoneChatUnread = document.querySelector("#phone-chat-unread");
const houseIconButton = document.querySelector("#house-icon-button");
const phoneChatPopup = document.querySelector("#phone-chat-popup");
const phonePopupOverlay = document.querySelector("#phone-popup-overlay");
const phoneChatList = document.querySelector("#phone-chat-list");
const chatTimer = document.querySelector("#chat-timer");
const phaseOverlay = document.querySelector("#phase-overlay");
const phaseOverlayContent = document.querySelector("#phase-overlay-content");
const TIMER_MOVE_MS = 2_400;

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
let currentRoomSnapshot = null;
let currentAlive = true;
let revealRunId = 0;
let nightRunId = 0;
let roleRevealInProgress = false;
let roleRevealPauseTimer = null;
let roleRevealScaleFallback = null;
let roleRevealFadeOutTimer = null;
let roleRevealFadeOutInProgress = false;
let pendingNightStep = null;
let currentNightStepKey = "";
let currentTypingLineId = "";
let lastRenderedStepIndex = "";
let isTyping = false;
let chatHistoryMap = new Map();
let chatLocked = false;
let selectedChatId = null;
let chatHistoryElement = null;
let chatInputElement = null;
let privateUnread = {};
let chatCountdownTimer = null;
let chatCountdownStartTimer = null;
let activeMainView = "none";
let activeChatPlayerId = null;
let serverTimeOffset = 0;
let timerMoveKey = "";
let timerMoveComplete = false;
let timerMoveWasAnimated = false;
let timerMovePhaseId = "";
let timerPhaseStartAt = null;
let timerMoveDestination = "";
let timerMoveAnimationStarted = false;
let timerStageTransitionId = "";
let timerIntroReadyId = "";
let timerStageAStartAt = null;
let timerMoveStartAt = null;
let timerStageStartTimeout = null;
let timerMoveStartTimeout = null;
let globalChatMessages = [];
let globalUnreadCount = 0;
let voteSubmitted = false;
let currentPresentationId = "";
let deadScreenActive = false;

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
  appShell.classList.toggle("setup-screen-active", screen === setupScreen);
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
  if (room.state === "LOBBY") {
    currentRole = "";
  } else if (roleNames.includes(me?.role)) {
    currentRole = me.role;
  }
  if (
    room.state !== "LOBBY" &&
    room.state !== "ROLE_REVEAL" &&
    roleNames.includes(currentRole)
  ) {
    updateRoleBanner(currentRole, true);
  }
  currentAlive = me?.alive !== false;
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
  if (!revealed || !roleNames.includes(role)) {
    sidebarRole.classList.add("hidden");
    sidebarRole.textContent = "";
    return;
  }

  setRoleText(sidebarRole, role);
  sidebarRole.classList.add("sidebar-role");
  sidebarRole.textContent = role;
  sidebarRole.classList.remove("hidden");
}

async function typeText(
  element,
  text,
  delayMs,
  runId,
  runType,
  lineId = "",
) {
  element.textContent = "";
  for (let index = 0; index < text.length; index += 1) {
    const isCancelled =
      runType === "reveal"
        ? runId !== revealRunId
        : runType === "night" &&
          (runId !== nightRunId || currentTypingLineId !== lineId);
    if (isCancelled) {
      return false;
    }
    element.textContent += text[index];
    await wait(delayMs);
  }
  return true;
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
  }, 5_000);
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

async function typeNightStep(step, runId, lineId) {
  const elements = createNightStep(step);
  nightStepElement.replaceChildren(elements.paragraph);

  const prefixTyped = await typeText(
    elements.prefix,
    step.prefix,
    20,
    runId,
    "night",
    lineId,
  );
  if (!prefixTyped) {
    return null;
  }

  if (step.role) {
    const roleTyped = await typeText(
      elements.role,
      step.role,
      20,
      runId,
      "night",
      lineId,
    );
    if (!roleTyped) {
      return null;
    }

    const suffixTyped = await typeText(
      elements.suffix,
      step.suffix,
      20,
      runId,
      "night",
      lineId,
    );
    if (!suffixTyped) {
      return null;
    }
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
  actionPanel.classList.remove("undertaker-info-panel");
  actionTitle.classList.remove("undertaker-info-lines");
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
    actionPanel.classList.remove("undertaker-info-panel");
    return;
  }

  actionPanel.classList.remove("hidden");
  actionPanel.classList.remove("slide-up");
  void actionPanel.offsetWidth;
  actionPanel.classList.add("slide-up");
  actionPanel.classList.toggle(
    "undertaker-info-panel",
    info.label === "Undertaker",
  );
  actionTitle.textContent = `${info.label}: ${info.value}`;
  actionTitle.classList.remove("undertaker-info-lines");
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
  } else if (info.label === "Undertaker") {
    actionTitle.classList.add("undertaker-info-lines");
    if (!info.lines?.length) {
      actionTitle.textContent = "No one died last night";
    } else {
      info.lines.forEach((deadPlayer) => {
        const line = document.createElement("span");
        line.className = "undertaker-info-line";
        const name = document.createElement("span");
        name.className = "undertaker-player-name";
        name.textContent = deadPlayer.name;
        const role = document.createElement("span");
        role.className = `role-text role-${deadPlayer.role.toLowerCase()}`;
        role.textContent = deadPlayer.role;
        line.append(name, " who dies last night is the ", role);
        actionTitle.append(line);
      });
    }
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

async function renderNightStep(payload, runId, lineId) {
  if (runId !== nightRunId) {
    return;
  }

  actionPanel.classList.add("hidden");
  hideActionConfirmation();
  const typedStep = await typeNightStep(payload.step, runId, lineId);
  if (!typedStep) {
    return;
  }

  if (runId !== nightRunId || currentTypingLineId !== lineId) {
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
  currentTypingLineId = stepKey;
  isTyping = true;

  nightRunId += 1;
  const runId = nightRunId;
  if (roleNames.includes(payload.role)) {
    currentRole = payload.role;
  }
  updateRoleBanner(currentRole, true);
  currentPoisoned = payload.poisoned;
  currentNightPlayers = payload.alivePlayers;
  clearNightOverlays();
  showCinematicScreen(nightScreen);
  nightStepElement.replaceChildren();
  actionPanel.classList.add("hidden");
  renderNightStep(payload, runId, stepKey);
}

function showPrivateChatStarting() {
  nightRunId += 1;
  showCinematicScreen(privateChatScreen);
}

function syncServerTime(serverNow) {
  if (Number.isFinite(serverNow)) {
    serverTimeOffset = serverNow - Date.now();
  }
}

function serverNow() {
  return Date.now() + serverTimeOffset;
}

function formatChatTime(milliseconds) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1_000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function isPhoneLayout() {
  return window.matchMedia("(max-width: 768px)").matches;
}

function clearTimerCountdown() {
  clearInterval(chatCountdownTimer);
  chatCountdownTimer = null;
  clearTimeout(chatCountdownStartTimer);
  chatCountdownStartTimer = null;
  clearTimeout(timerStageStartTimeout);
  timerStageStartTimeout = null;
  clearTimeout(timerMoveStartTimeout);
  timerMoveStartTimeout = null;
}

function timerDeadline(room, family) {
  if (family === "private") {
    return room.chatPhaseEndsAt;
  }
  if (family === "global") {
    return room.globalPhaseEndsAt;
  }
  return room.votingPhaseEndsAt;
}

function timerIntroEnd(room, family, durationMs) {
  const endAt = timerDeadline(room, family);
  return endAt ? endAt - durationMs : null;
}

function startPhaseCountdownIfReady() {
  if (
    !timerMoveComplete ||
    !Number.isFinite(timerPhaseStartAt) ||
    !currentRoomSnapshot
  ) {
    return;
  }
  clearTimeout(chatCountdownStartTimer);
  chatCountdownStartTimer = null;
  const delay = timerPhaseStartAt - serverNow();
  if (delay > 0) {
    chatCountdownStartTimer = setTimeout(
      startPhaseCountdownIfReady,
      delay,
    );
    return;
  }
  if (chatCountdownTimer) {
    return;
  }
  const updateTimer = () => {
    const phaseEndsAt = timerDeadline(
      currentRoomSnapshot,
      timerMoveKey.split(":")[0],
    );
    if (!phaseEndsAt) {
      return;
    }
    const remaining = phaseEndsAt - serverNow();
    chatTimer.textContent = formatChatTime(remaining);
    chatTimer.classList.toggle("urgent", remaining <= 10_000);
    if (remaining <= 0) {
      clearInterval(chatCountdownTimer);
      chatCountdownTimer = null;
      if (currentRoomSnapshot.state === "CHAT_PHASE") {
        endChatPhase();
      } else {
        chatLocked = true;
        showPhaseBlackout();
      }
    }
  };
  updateTimer();
  chatCountdownTimer = setInterval(updateTimer, 200);
  if (
    timerMoveKey.startsWith("voting:") &&
    currentRoomSnapshot.state === "VOTING_PHASE"
  ) {
    gameScreen.classList.remove("voting-intro-hidden");
  }
}

function finishTimerMove() {
  chatTimer.removeEventListener("transitionend", handleTimerTransitionEnd);
  chatTimer.style.removeProperty("transition");
  chatTimer.style.removeProperty("top");
  chatTimer.style.removeProperty("left");
  chatTimer.style.removeProperty("transform");
  chatTimer.style.removeProperty("font-size");
  chatTimer.classList.remove("timer-stage-intro", "timer-stage-visible");
  timerMoveComplete = true;
  timerMoveAnimationStarted = false;
  if (timerMoveWasAnimated && timerMovePhaseId) {
    socket.emit("timer_move_done", {
      code: currentRoomCode,
      transitionId: timerMovePhaseId,
    });
  }
  timerMoveWasAnimated = false;
  startPhaseCountdownIfReady();
}

function handleTimerTransitionEnd(event) {
  if (event.target === chatTimer && event.propertyName === "transform") {
    finishTimerMove();
  }
}

function positionTimerAtMainCenter() {
  const bounds = gameMain.getBoundingClientRect();
  chatTimer.style.top = `${bounds.top + bounds.height / 2}px`;
  chatTimer.style.left = `${bounds.left + bounds.width / 2}px`;
  chatTimer.style.transform = "translate(-50%, -50%)";
}

function startTimerMoveAnimation() {
  if (timerMoveAnimationStarted) {
    return;
  }
  timerMoveAnimationStarted = true;
  const initialRect = chatTimer.getBoundingClientRect();
  const initialFontSize = getComputedStyle(chatTimer).fontSize;
  chatTimer.style.transition = "none";
  chatTimer.classList.remove("intro", "timer-stage-intro");
  chatTimer.style.removeProperty("top");
  chatTimer.style.removeProperty("left");
  chatTimer.style.removeProperty("transform");
  chatTimer.classList.add(timerMoveDestination);
  const finalFontSize = getComputedStyle(chatTimer).fontSize;
  chatTimer.style.fontSize = initialFontSize;
  const finalRect = chatTimer.getBoundingClientRect();
  const deltaX = initialRect.left - finalRect.left;
  const deltaY = initialRect.top - finalRect.top;
  const finalTransform = "translate(0, 0)";

  chatTimer.removeEventListener("transitionend", handleTimerTransitionEnd);
  chatTimer.getAnimations?.().forEach((animation) => animation.cancel());
  chatTimer.style.transform = `translate(${deltaX}px, ${deltaY}px) ${finalTransform}`;
  void chatTimer.offsetWidth;
  chatTimer.addEventListener("transitionend", handleTimerTransitionEnd);
  requestAnimationFrame(() => {
    chatTimer.style.transition =
      `transform ${TIMER_MOVE_MS}ms cubic-bezier(0.22, 1, 0.36, 1), font-size ${TIMER_MOVE_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
    requestAnimationFrame(() => {
      chatTimer.style.transform = finalTransform;
      chatTimer.style.fontSize = finalFontSize;
    });
  });
}

function scheduleTimerIntroStages(room) {
  const transition = room.phaseTransition;
  if (
    !transition?.stageAStartsAt ||
    !transition.moveStartsAt ||
    timerStageTransitionId !== transition.id ||
    timerStageAStartAt === transition.stageAStartsAt
  ) {
    return;
  }
  timerStageAStartAt = transition.stageAStartsAt;
  timerMoveStartAt = transition.moveStartsAt;
  clearTimeout(timerStageStartTimeout);
  clearTimeout(timerMoveStartTimeout);
  const startDelay = Math.max(0, timerStageAStartAt - serverNow());
  timerStageStartTimeout = setTimeout(() => {
    if (timerStageTransitionId === transition.id) {
      positionTimerAtMainCenter();
      chatTimer.classList.add("timer-stage-visible");
    }
  }, startDelay);
  const moveDelay = Math.max(0, timerMoveStartAt - serverNow());
  timerMoveStartTimeout = setTimeout(() => {
    if (timerStageTransitionId === transition.id) {
      startTimerMoveAnimation();
    }
  }, moveDelay);
}

function beginTimerMove(room, family, durationMs, startAt, animate) {
  const moveKey = `${family}:${room.round}`;
  if (timerMoveKey === moveKey) {
    currentRoomSnapshot = room;
    timerPhaseStartAt = startAt;
    if (animate) {
      scheduleTimerIntroStages(room);
    }
    startPhaseCountdownIfReady();
    return;
  }
  clearTimerCountdown();
  timerMoveKey = moveKey;
  timerMoveComplete = !animate;
  timerMoveWasAnimated = animate;
  timerMovePhaseId = room.phaseTransition?.id || "";
  timerPhaseStartAt = startAt;
  currentRoomSnapshot = room;
  timerMoveAnimationStarted = false;
  chatTimer.textContent = formatChatTime(durationMs);
  chatTimer.classList.remove(
    "hidden",
    "intro",
    "desktop-settled",
    "phone-settled",
    "timer-stage-intro",
    "timer-stage-visible",
    "urgent",
  );

  timerMoveDestination = isPhoneLayout()
    ? "phone-settled"
    : "desktop-settled";
  if (!animate) {
    chatTimer.style.removeProperty("top");
    chatTimer.style.removeProperty("left");
    chatTimer.style.removeProperty("transform");
    chatTimer.classList.add(timerMoveDestination);
    startPhaseCountdownIfReady();
    return;
  }

  timerStageTransitionId = room.phaseTransition?.id || "";
  timerStageAStartAt = null;
  timerMoveStartAt = null;
  chatTimer.style.transition = "none";
  chatTimer.style.removeProperty("top");
  chatTimer.style.removeProperty("left");
  chatTimer.classList.add("intro", "timer-stage-intro");
  positionTimerAtMainCenter();
  void chatTimer.offsetWidth;
  chatTimer.style.transition =
    "opacity 250ms ease, color 180ms ease, text-shadow 180ms ease";
  if (timerStageTransitionId && timerIntroReadyId !== timerStageTransitionId) {
    timerIntroReadyId = timerStageTransitionId;
    socket.emit("timer_intro_ready", {
      code: currentRoomCode,
      transitionId: timerStageTransitionId,
    });
  }
  scheduleTimerIntroStages(room);
}

function showPhaseBlackout() {
  chatLocked = true;
  const shouldFade = phaseOverlay.classList.contains("hidden");
  chatTimer.classList.add("hidden");
  phaseOverlayContent.replaceChildren();
  if (shouldFade) {
    phaseOverlay.classList.add("phase-blackout-entering");
  }
  phaseOverlay.classList.remove("hidden");
  if (shouldFade) {
    void phaseOverlay.offsetWidth;
    requestAnimationFrame(() => {
      phaseOverlay.classList.remove("phase-blackout-entering");
    });
  }
  gameScreen.classList.remove("voting-mode");
  sidebarChat.classList.remove("phase-ui-visible");
  toastContainer.classList.add("hidden");
  phonePopupOverlay.classList.remove("open");
  phonePopupOverlay.classList.add("hidden");
  phoneChatPopup.classList.remove("open");
  phoneChatPopup.classList.add("hidden");
}

function startPhaseTimer(room, family, durationMs) {
  syncServerTime(room.serverNow);
  const startAt = timerIntroEnd(room, family, durationMs);
  const isIntro =
    room.state === "CHAT_INTRO" ||
    room.state === "GLOBAL_CHAT_INTRO" ||
    room.state === "VOTING_INTRO";
  beginTimerMove(room, family, durationMs, startAt, isIntro);
}

function showCleanMainScreen() {
  activeMainView = "none";
  activeChatPlayerId = null;
  privateChatScreen.replaceChildren();
}

function showChatIntro(room) {
  currentRoomSnapshot = room;
  syncServerTime(room.serverNow);
  chatLocked = true;
  selectedChatId = null;
  chatHistoryElement = null;
  chatInputElement = null;
  clearInterval(chatCountdownTimer);
  chatCountdownTimer = null;
  clearTimeout(chatCountdownStartTimer);
  chatCountdownStartTimer = null;
  nightRunId += 1;
  showCinematicScreen(privateChatScreen);
  showCleanMainScreen();
  phaseOverlay.classList.add("hidden");
  toastContainer.classList.remove("hidden");
  gameScreen.classList.remove("voting-mode");
  updateRoleBanner(currentRole, true);
  renderPhaseSidebar(room);
  sidebarChat.classList.add("phase-ui-visible");
  phoneChatIcons.classList.remove("hidden");
  startPhaseTimer(room, "private", 180_000);
}

function showChatPhase(room) {
  currentRoomSnapshot = room;
  syncServerTime(room.serverNow);
  chatLocked = false;
  nightRunId += 1;
  showCinematicScreen(privateChatScreen);
  phaseOverlay.classList.add("hidden");
  gameScreen.classList.remove("voting-mode");
  updateRoleBanner(currentRole, true);
  renderPhaseSidebar(room);
  sidebarChat.classList.add("phase-ui-visible");
  phoneChatIcons.classList.remove("hidden");
  chatTimer.classList.remove("hidden");
  if (activeMainView === "village") {
    renderVillageView();
  } else if (
    activeMainView === "chat" &&
    activeChatPlayerId
  ) {
    renderPrivateChat(activeChatPlayerId);
  } else {
    showCleanMainScreen();
  }
  startPhaseTimer(room, "private", 180_000);
}

function showChatEnded() {
  chatLocked = true;
  clearTimerCountdown();
  showPhaseBlackout();
}

function endChatPhase() {
  if (chatLocked) {
    return;
  }
  chatLocked = true;
  clearTimerCountdown();
  showChatEnded();
}

function createChatRow(player, mobile = false) {
  const row = document.createElement("button");
  row.type = "button";
  row.className = mobile ? "phone-chat-row" : "sidebar-player-row";
  row.disabled = chatLocked || !currentAlive;
  const name = document.createElement("span");
  name.textContent = player.name;
  const unread = document.createElement("span");
  unread.className = "sidebar-unread";
  const count = privateUnread[player.playerId] || 0;
  unread.textContent = String(count);
  unread.classList.toggle("hidden", count <= 0);
  row.append(name, unread);
  row.addEventListener("click", () => {
    if (mobile) {
      closePhonePopup(() => openPrivateChat(player.playerId));
    } else {
      openPrivateChat(player.playerId);
    }
  });
  return row;
}

function renderPhaseSidebar(room) {
  const me = room.players.find(
    (player) => player.playerId === currentPlayerId,
  );
  if (me) {
    currentAlive = me.alive !== false;
  }
  const others = room.players
    .filter(
      (player) =>
        player.alive === true && player.playerId !== currentPlayerId,
    )
    .sort((a, b) => a.houseNumber - b.houseNumber);

  desktopChatList.replaceChildren();
  phoneChatList.replaceChildren();
  chatIconButton.setAttribute(
    "aria-label",
    room.state === "GLOBAL_CHAT_INTRO" ||
      room.state === "GLOBAL_CHAT_PHASE"
      ? "Open Global Chat"
      : "Open private chats",
  );

  if (currentAlive) {
    const chatSection = document.createElement("section");
    chatSection.className = "sidebar-section";
    const chatHeader = document.createElement("p");
    chatHeader.className = "sidebar-section-header";
    chatHeader.textContent = "CHAT";
    chatSection.append(chatHeader);
    if (room.state === "GLOBAL_CHAT_INTRO" ||
        room.state === "GLOBAL_CHAT_PHASE") {
      const globalRow = document.createElement("button");
      globalRow.type = "button";
      globalRow.className = "sidebar-player-row global-chat-row";
      const globalLabel = document.createElement("span");
      globalLabel.textContent = "Global Chat";
      const globalUnread = document.createElement("span");
      globalUnread.className = "sidebar-unread";
      globalUnread.textContent = String(globalUnreadCount);
      globalUnread.classList.toggle("hidden", globalUnreadCount <= 0);
      globalRow.append(globalLabel, globalUnread);
      globalRow.disabled = chatLocked;
      globalRow.addEventListener("click", openGlobalChat);
      chatSection.append(globalRow);
    } else {
      others.forEach((player) => {
        chatSection.append(createChatRow(player));
        phoneChatList.append(createChatRow(player, true));
      });
    }
    desktopChatList.append(chatSection);
  } else {
    chatIconButton.disabled = true;
  }

  const villageSection = document.createElement("section");
  villageSection.className = "sidebar-section";
  const villageHeader = document.createElement("p");
  villageHeader.className = "sidebar-section-header";
  villageHeader.textContent = "VILLAGE";
  const villageRow = document.createElement("button");
  villageRow.type = "button";
  villageRow.className = "sidebar-village-row";
  villageRow.textContent = "View All Houses";
  villageRow.disabled = chatLocked;
  villageRow.addEventListener("click", showVillageView);
  villageSection.append(villageHeader, villageRow);
  desktopChatList.append(villageSection);
  houseIconButton.disabled = chatLocked;
  chatIconButton.disabled = chatLocked || !currentAlive;
  updatePhoneUnreadBadge();
}

function updatePhoneUnreadBadge() {
  const livingPlayerIds = new Set(
    (currentRoomSnapshot?.players || [])
      .filter((player) => player.alive === true)
      .map((player) => player.playerId),
  );
  const isGlobalChatPhase = [
    "GLOBAL_CHAT_INTRO",
    "GLOBAL_CHAT_PHASE",
  ].includes(currentRoomSnapshot?.state);
  const totalUnread = isGlobalChatPhase
    ? globalUnreadCount
    : Object.entries(privateUnread).reduce(
        (total, [playerId, count]) =>
          total + (livingPlayerIds.has(playerId) ? Number(count) || 0 : 0),
        0,
      );
  phoneChatUnread.textContent = String(totalUnread);
  phoneChatUnread.classList.toggle("hidden", totalUnread <= 0);
}

function togglePhonePopup() {
  if (chatLocked || !currentAlive) {
    return;
  }
  if (
    currentRoomSnapshot?.state === "GLOBAL_CHAT_INTRO" ||
    currentRoomSnapshot?.state === "GLOBAL_CHAT_PHASE"
  ) {
    openGlobalChat();
    return;
  }
  if (phoneChatPopup.classList.contains("open")) {
    closePhonePopup();
    return;
  }
  phonePopupOverlay.classList.remove("hidden");
  phoneChatPopup.classList.remove("hidden");
  requestAnimationFrame(() => {
    phonePopupOverlay.classList.add("open");
    phoneChatPopup.classList.add("open");
  });
}

function closePhonePopup(callback) {
  phonePopupOverlay.classList.remove("open");
  phoneChatPopup.classList.remove("open");
  setTimeout(() => {
    phonePopupOverlay.classList.add("hidden");
    phoneChatPopup.classList.add("hidden");
    callback?.();
  }, 220);
}

function switchMainView(render) {
  if (chatLocked) {
    return;
  }
  const fadeOut = privateChatScreen.animate(
    [{ opacity: 1 }, { opacity: 0 }],
    { duration: 180, fill: "forwards" },
  );
  fadeOut.finished.then(() => {
    render();
    privateChatScreen.getAnimations().forEach((animation) => {
      animation.cancel();
    });
    privateChatScreen.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: 180, fill: "none" },
    );
  });
}

function appendChatMessage(message) {
  if (!chatHistoryElement) {
    return;
  }
  if (
    chatHistoryElement.querySelector(
      `[data-message-id="${message.id}"]`,
    )
  ) {
    return;
  }

  const bubble = document.createElement("p");
  bubble.className = "chat-message";
  bubble.dataset.messageId = message.id;
  if (message.senderName) {
    const sender = document.createElement("span");
    sender.className = "chat-message-sender";
    sender.textContent = message.senderName;
    bubble.append(sender, document.createElement("br"));
  }
  bubble.append(document.createTextNode(message.text));
  bubble.classList.toggle("mine", message.senderId === currentPlayerId);
  chatHistoryElement.append(bubble);
  chatHistoryElement.scrollTop = chatHistoryElement.scrollHeight;
}

function sendPrivateMessage() {
  if (
    chatLocked ||
    !selectedChatId ||
    !chatInputElement ||
    !currentAlive
  ) {
    return;
  }
  const text = chatInputElement.value;
  if (!text) {
    return;
  }

  const message = {
    id: crypto.randomUUID(),
    senderId: currentPlayerId,
    text,
    sentAt: Date.now(),
  };
  const history = chatHistoryMap.get(selectedChatId) || [];
  history.push(message);
  chatHistoryMap.set(selectedChatId, history);
  appendChatMessage(message);
  chatInputElement.value = "";
  socket.emit(
    "private_message",
    {
      code: currentRoomCode,
      recipientId: selectedChatId,
      text,
      id: message.id,
    },
    (result) => {
      if (!result?.ok) {
        showToast(result?.error || "Unable to send message.", "error");
      }
    },
  );
}

function sendGlobalMessage() {
  if (
    chatLocked ||
    !chatInputElement ||
    !currentAlive ||
    currentRoomSnapshot?.state !== "GLOBAL_CHAT_PHASE"
  ) {
    return;
  }
  const text = chatInputElement.value;
  if (!text) {
    return;
  }
  chatInputElement.value = "";
  socket.emit(
    "global_message",
    {
      code: currentRoomCode,
      text,
      id: crypto.randomUUID(),
    },
    (result) => {
      if (!result?.ok) {
        showToast(result?.error || "Unable to send message.", "error");
      }
    },
  );
}

function renderGlobalChat() {
  activeMainView = "global";
  activeChatPlayerId = null;
  privateChatScreen.replaceChildren();
  const layout = document.createElement("div");
  layout.className = "private-chat-layout";
  const header = document.createElement("p");
  header.className = "private-chat-header";
  header.textContent = "Global Chat";
  const history = document.createElement("div");
  history.className = "private-chat-history";
  const inputBar = document.createElement("div");
  inputBar.className = "private-chat-input";
  const textarea = document.createElement("textarea");
  textarea.rows = 1;
  textarea.placeholder = "Write a message...";
  textarea.disabled =
    chatLocked ||
    !currentAlive ||
    currentRoomSnapshot?.state !== "GLOBAL_CHAT_PHASE";
  const sendButton = document.createElement("button");
  sendButton.type = "button";
  sendButton.className = "chat-send-button";
  sendButton.setAttribute("aria-label", "Send message");
  sendButton.disabled = textarea.disabled;
  const sendIcon = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "svg",
  );
  sendIcon.setAttribute("viewBox", "0 0 24 24");
  sendIcon.setAttribute("fill", "none");
  sendIcon.setAttribute("stroke", "currentColor");
  sendIcon.setAttribute("stroke-width", "2");
  sendIcon.setAttribute("stroke-linecap", "round");
  sendIcon.setAttribute("stroke-linejoin", "round");
  sendIcon.setAttribute("aria-hidden", "true");
  const planePath = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "path",
  );
  planePath.setAttribute("d", "M3 11 21 3 13 21 10 14 3 11Z");
  const creasePath = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "path",
  );
  creasePath.setAttribute("d", "M10 14 13 11");
  sendIcon.append(planePath, creasePath);
  sendButton.append(sendIcon);
  sendButton.addEventListener("click", sendGlobalMessage);
  textarea.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendGlobalMessage();
    }
  });
  inputBar.append(textarea, sendButton);
  layout.append(header, history, inputBar);
  privateChatScreen.append(layout);
  chatHistoryElement = history;
  chatInputElement = textarea;
  globalChatMessages.forEach(appendChatMessage);
}

function openGlobalChat() {
  if (
    chatLocked ||
    !currentAlive ||
    !["GLOBAL_CHAT_INTRO", "GLOBAL_CHAT_PHASE"].includes(
      currentRoomSnapshot?.state,
    )
  ) {
    return;
  }
  activeMainView = "global";
  activeChatPlayerId = null;
  selectedChatId = null;
  socket.emit(
    "open_global_chat",
    { code: currentRoomCode },
    (result) => {
      if (!result?.ok) {
        showToast(result?.error || "Unable to open Global Chat.", "error");
      }
    },
  );
  switchMainView(renderGlobalChat);
}

function renderPrivateChat(recipientId) {
  const recipient = currentRoomSnapshot?.players.find(
    (player) => player.playerId === recipientId,
  );
  if (!recipient || recipient.alive !== true || recipientId === currentPlayerId) {
    showToast("This chat is unavailable.", "error");
    showCleanMainScreen();
    activeMainView = "none";
    activeChatPlayerId = null;
    return;
  }
  activeMainView = "chat";
  activeChatPlayerId = recipientId;
  privateChatScreen.replaceChildren();
  const layout = document.createElement("div");
  layout.className = "private-chat-layout";
  const header = document.createElement("p");
  header.className = "private-chat-header";
  header.textContent = recipient.name;
  const history = document.createElement("div");
  history.className = "private-chat-history";
  const inputBar = document.createElement("div");
  inputBar.className = "private-chat-input";
  const textarea = document.createElement("textarea");
  textarea.rows = 1;
  textarea.placeholder = "Write a private message...";
  textarea.disabled = chatLocked || !currentAlive;
  const sendButton = document.createElement("button");
  sendButton.type = "button";
  sendButton.className = "chat-send-button";
  sendButton.setAttribute("aria-label", "Send private message");
  sendButton.disabled = chatLocked || !currentAlive;
  const sendIcon = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "svg",
  );
  sendIcon.setAttribute("viewBox", "0 0 24 24");
  sendIcon.setAttribute("fill", "none");
  sendIcon.setAttribute("stroke", "currentColor");
  sendIcon.setAttribute("stroke-width", "2");
  sendIcon.setAttribute("stroke-linecap", "round");
  sendIcon.setAttribute("stroke-linejoin", "round");
  sendIcon.setAttribute("aria-hidden", "true");
  const planePath = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "path",
  );
  planePath.setAttribute("d", "M3 11 21 3 13 21 10 14 3 11Z");
  const creasePath = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "path",
  );
  creasePath.setAttribute("d", "M10 14 13 11");
  sendIcon.append(planePath, creasePath);
  sendButton.append(sendIcon);
  sendButton.addEventListener("click", sendPrivateMessage);
  textarea.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendPrivateMessage();
    }
  });
  inputBar.append(textarea, sendButton);
  layout.append(header, history, inputBar);
  privateChatScreen.append(layout);
  chatHistoryElement = history;
  chatInputElement = textarea;
  (chatHistoryMap.get(recipientId) || []).forEach(appendChatMessage);
}

function openPrivateChat(recipientId) {
  if (chatLocked || !currentAlive || currentRoomSnapshot?.state !== "CHAT_PHASE") {
    return;
  }
  const recipient = currentRoomSnapshot.players.find(
    (player) => player.playerId === recipientId,
  );
  if (!recipient || recipient.alive !== true || recipientId === currentPlayerId) {
    showToast("This chat is unavailable.", "error");
    return;
  }
  activeMainView = "chat";
  activeChatPlayerId = recipientId;
  selectedChatId = recipientId;
  switchMainView(() => renderPrivateChat(recipientId));
  socket.emit(
    "open_private_chat",
    { code: currentRoomCode, recipientId },
    (result) => {
      if (!result?.ok) {
        showToast(result?.error || "Unable to open chat.", "error");
      }
    },
  );
}

function showVillageView() {
  if (chatLocked) {
    return;
  }
  selectedChatId = null;
  activeMainView = "village";
  activeChatPlayerId = null;
  chatHistoryElement = null;
  chatInputElement = null;
  socket.emit("close_private_chat", { code: currentRoomCode });
  socket.emit("close_global_chat", { code: currentRoomCode });
  switchMainView(renderVillageView);
}

function renderVillageView() {
  privateChatScreen.replaceChildren();
  const view = document.createElement("div");
  view.className = "village-view";
  const circle = document.createElement("div");
  circle.className = "village-circle";
  const svgNamespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNamespace, "svg");
  svg.classList.add("village-outline");
  const playerCount = currentRoomSnapshot?.players.length || 1;
  const phoneLayout = isPhoneLayout();
  const availableWidth = view.clientWidth || privateChatScreen.clientWidth || 320;
  const availableHeight =
    view.clientHeight || privateChatScreen.clientHeight || 568;
  const radius =
    Math.min(availableWidth, availableHeight) *
    (phoneLayout ? 0.28 : 0.32);
  const circleSize = radius * 2;
  const cx = circleSize / 2;
  const cy = circleSize / 2;
  circle.style.width = `${circleSize}px`;
  circle.style.height = `${circleSize}px`;
  svg.setAttribute("viewBox", `0 0 ${circleSize} ${circleSize}`);
  const padDeg = 16;
  const stepDeg = 360 / playerCount;
  const polarPoint = (angle) => {
    const radians = angle * (Math.PI / 180);
    return {
      x: cx + radius * Math.cos(radians),
      y: cy + radius * Math.sin(radians),
    };
  };

  for (let index = 0; index < playerCount; index += 1) {
    const theta = -90 + index * stepDeg;
    const start = polarPoint(theta + padDeg);
    const end = polarPoint(theta + stepDeg - padDeg);
    const path = document.createElementNS(svgNamespace, "path");
    path.setAttribute(
      "d",
      `M ${start.x} ${start.y} A ${radius} ${radius} 0 0 1 ${end.x} ${end.y}`,
    );
    path.setAttribute("stroke", "#fff");
    path.setAttribute("stroke-width", "1.2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute(
      "filter",
      "drop-shadow(0 0 6px rgba(255,255,255,0.8))",
    );
    svg.append(path);
  }
  circle.append(svg);

  const players = [...(currentRoomSnapshot?.players || [])].sort(
    (a, b) => a.houseNumber - b.houseNumber,
  );
  players.forEach((player, index) => {
    const angle = (-90 + (360 * index) / players.length) * (Math.PI / 180);
    const house = document.createElement("div");
    house.className = "village-house";
    house.classList.toggle("village-house-own", player.playerId === currentPlayerId);
    house.classList.toggle("village-house-dead", player.alive === false);
    house.style.left = `${cx + Math.cos(angle) * radius}px`;
    house.style.top = `${cy + Math.sin(angle) * radius}px`;
    const name = document.createElement("span");
    name.className = "village-house-name";
    name.textContent = player.name;
    const houseRadius = phoneLayout ? 13 : 26;
    const labelRadius = radius + houseRadius + 32;
    const labelOffset =
      labelRadius -
      radius +
      Math.max(0, player.name.length - 6) * 2;
    name.style.transform =
      `translate(-50%, -50%) translate(${Math.cos(angle) * labelOffset}px, ${Math.sin(angle) * labelOffset}px)`;
    const image = document.createElement("img");
    image.src = "/house_circle.png";
    image.alt = "";
    house.append(name, image);
    if (player.alive === false) {
      const cross = document.createElementNS(svgNamespace, "svg");
      cross.classList.add("village-house-cross");
      cross.setAttribute("viewBox", "0 0 100 100");
      const firstStroke = document.createElementNS(svgNamespace, "path");
      firstStroke.setAttribute("d", "M 5 5 L 95 95");
      const secondStroke = document.createElementNS(svgNamespace, "path");
      secondStroke.setAttribute("d", "M 95 5 L 5 95");
      cross.append(firstStroke, secondStroke);
      house.append(cross);
    }
    circle.append(house);
  });

  view.append(circle);
  privateChatScreen.append(view);
}

function renderSpectatorPanel() {
  privateChatScreen.replaceChildren();
  const panel = document.createElement("div");
  panel.className = "spectator-panel";
  const players = [...(currentRoomSnapshot?.players || [])].sort(
    (a, b) => a.houseNumber - b.houseNumber,
  );
  players.forEach((player) => {
    const row = document.createElement("div");
    row.className = "spectator-row";
    const house = document.createElement("span");
    house.textContent = String(player.houseNumber);
    const name = document.createElement("span");
    name.textContent = player.name;
    const status = document.createElement("span");
    status.className = "spectator-status";
    status.classList.toggle("dead", player.alive === false);
    status.textContent = `${player.alive === false ? "Dead" : "Alive"} · ${player.role || "Unknown"}`;
    row.append(house, name, status);
    panel.append(row);
  });
  privateChatScreen.append(panel);
}

function showDeadScreen() {
  if (deadScreenActive) {
    return;
  }
  deadScreenActive = true;
  chatLocked = true;
  clearTimerCountdown();
  chatTimer.classList.add("hidden");
  phaseOverlayContent.replaceChildren();
  phaseOverlay.classList.remove("hidden");
  gameScreen.classList.add("dead-screen");
  toastContainer.classList.add("hidden");
  phonePopupOverlay.classList.remove("open");
  phonePopupOverlay.classList.add("hidden");
  phoneChatPopup.classList.remove("open");
  phoneChatPopup.classList.add("hidden");
}

function renderVotingScreen(room, votingIsActive) {
  currentRoomSnapshot = room;
  chatLocked = !votingIsActive;
  phaseOverlay.classList.add("hidden");
  gameScreen.classList.add("voting-mode");
  showCinematicScreen(privateChatScreen);
  privateChatScreen.replaceChildren();
  const layout = document.createElement("div");
  layout.className = "voting-layout";
  if (voteSubmitted) {
    const confirmation = document.createElement("p");
    confirmation.className = "voting-confirmation";
    confirmation.textContent = `You voted ${selectedVoteName}`;
    layout.append(confirmation);
  } else {
    const title = document.createElement("h2");
    title.className = "voting-title";
    title.textContent = "Select a player to be executed...";
    layout.append(title);
    const options = document.createElement("div");
    options.className = "voting-options";
    const voters = room.players.filter(
      (player) => player.alive && player.playerId !== currentPlayerId,
    );
    const choices = [
      ...voters.map((player) => ({
        targetId: player.playerId,
        name: player.name,
      })),
      { targetId: "blank", name: "Blank Vote" },
    ];
    choices.forEach((choice) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "action-option";
      button.textContent = choice.name;
      button.disabled = !votingIsActive || !currentAlive;
      button.addEventListener("click", () => {
        if (button.disabled || voteSubmitted) {
          return;
        }
        options.querySelectorAll("button").forEach((option) => {
          option.disabled = true;
        });
        socket.emit(
          "vote",
          { code: currentRoomCode, targetId: choice.targetId },
          (result) => {
            if (!result?.ok) {
              options.querySelectorAll("button").forEach((option) => {
                option.disabled = false;
              });
              showToast(result?.error || "Unable to submit vote.", "error");
              return;
            }
            voteSubmitted = true;
            selectedVoteName = result.targetName;
            renderVotingScreen(currentRoomSnapshot, true);
          },
        );
      });
      options.append(button);
    });
    layout.append(options);
  }
  privateChatScreen.append(layout);
}

let selectedVoteName = "";

function showVotingIntro(room) {
  currentRoomSnapshot = room;
  syncServerTime(room.serverNow);
  gameScreen.classList.add("voting-intro-hidden");
  const voteKey = `voting:${room.round}`;
  if (timerMoveKey !== voteKey) {
    voteSubmitted = false;
    selectedVoteName = "";
  }
  sidebarChat.classList.remove("phase-ui-visible");
  toastContainer.classList.remove("hidden");
  phoneChatIcons.classList.add("hidden");
  renderVotingScreen(room, false);
  startPhaseTimer(room, "voting", 30_000);
}

function showVotingPhase(room) {
  currentRoomSnapshot = room;
  syncServerTime(room.serverNow);
  renderVotingScreen(room, true);
  startPhaseTimer(room, "voting", 30_000);
}

function showGlobalIntro(room) {
  currentRoomSnapshot = room;
  syncServerTime(room.serverNow);
  if (timerMoveKey !== `global:${room.round}`) {
    globalChatMessages = [];
    globalUnreadCount = 0;
  }
  chatLocked = true;
  phaseOverlay.classList.add("hidden");
  toastContainer.classList.remove("hidden");
  gameScreen.classList.remove("voting-mode");
  nightRunId += 1;
  showCinematicScreen(privateChatScreen);
  showCleanMainScreen();
  updateRoleBanner(currentRole, true);
  renderPhaseSidebar(room);
  sidebarChat.classList.add("phase-ui-visible");
  phoneChatIcons.classList.remove("hidden");
  if (activeMainView === "village") {
    renderVillageView();
  }
  startPhaseTimer(room, "global", 120_000);
}

function showGlobalPhase(room) {
  currentRoomSnapshot = room;
  syncServerTime(room.serverNow);
  chatLocked = false;
  phaseOverlay.classList.add("hidden");
  gameScreen.classList.remove("voting-mode");
  showCinematicScreen(privateChatScreen);
  updateRoleBanner(currentRole, true);
  renderPhaseSidebar(room);
  sidebarChat.classList.add("phase-ui-visible");
  phoneChatIcons.classList.remove("hidden");
  if (activeMainView === "village") {
    renderVillageView();
  } else {
    activeMainView = "global";
    renderGlobalChat();
  }
  startPhaseTimer(room, "global", 120_000);
  const globalChatIsOpen = activeMainView === "global";
  socket.emit(
    globalChatIsOpen ? "open_global_chat" : "close_global_chat",
    { code: currentRoomCode },
    (result) => {
      if (result?.ok || !result?.error) {
        return;
      }
      showToast(result.error, "error");
    },
  );
}

async function typePresentationParts(line, parts, presentationId) {
  const paragraph = document.createElement("p");
  paragraph.className = "phase-message";
  paragraph.classList.add(line.tone || "phase-message-white");
  if (line.font) {
    paragraph.classList.add(line.font);
  }
  phaseOverlayContent.append(paragraph);
  for (const part of parts) {
    const span = document.createElement("span");
    if (part.className) {
      span.className = part.className;
    }
    paragraph.append(span);
    for (const character of part.text) {
      if (currentPresentationId !== presentationId) {
        return false;
      }
      span.append(document.createTextNode(character));
      await wait(20);
    }
  }
  return currentPresentationId === presentationId;
}

async function clearPresentationLine(presentationId) {
  const paragraph = phaseOverlayContent.firstElementChild;
  if (paragraph) {
    paragraph.classList.add("phase-message-leaving");
    await wait(180);
  }
  if (currentPresentationId === presentationId) {
    phaseOverlayContent.replaceChildren();
  }
}

async function renderPresentation(presentation) {
  if (
    !presentation?.id ||
    presentation.id === currentPresentationId ||
    !currentAlive ||
    deadScreenActive
  ) {
    return;
  }
  currentPresentationId = presentation.id;
  clearTimerCountdown();
  chatLocked = true;
  chatTimer.classList.add("hidden");
  phaseOverlay.classList.remove("hidden");
  phaseOverlayContent.replaceChildren();
  const payload = presentation.payload || {};
  let lines = [];
  if (presentation.type === "morning_announcement") {
    const deadPlayer = payload.killedPlayer;
    lines = [
      { tone: "phase-message-white", parts: [{ text: "A voice appear..." }] },
      deadPlayer
        ? {
            tone: "phase-message-red",
            parts: [
              {
                text: deadPlayer.name,
                className: "phase-player-name",
              },
              { text: " was found dead..." },
            ],
          }
        : {
            tone: "phase-message-green",
            parts: [{ text: "Everyone survived..." }],
          },
      {
        tone: "phase-message-white",
        parts: [{ text: "All of you gathered in the grass..." }],
      },
    ];
  } else if (presentation.type === "voting_prompt") {
    lines = [
      {
        tone: "phase-message-white",
        parts: [{ text: "Voting is the only way out..." }],
      },
    ];
  } else if (presentation.type === "vote_result") {
    lines = payload.executedPlayer
      ? [
          {
            tone: "phase-message-red",
            parts: [
              {
                text: payload.executedPlayer.name,
                className: "phase-player-name",
              },
              { text: " is executed" },
            ],
          },
        ]
      : [
          {
            tone: "phase-message-green",
            parts: [{ text: "No one is executed" }],
          },
        ];
  } else if (presentation.type === "game_end") {
    lines = [
      {
        tone: "phase-message-green",
        font: "phase-message-cormorant",
        parts: [{ text: "Game End" }],
      },
    ];
  } else if (presentation.type === "game_continues") {
    lines = [
      {
        tone: "phase-message-red",
        font: "phase-message-cormorant",
        parts: [{ text: "Game Continues..." }],
      },
    ];
  }

  for (const line of lines) {
    phaseOverlayContent.replaceChildren();
    if (!(await typePresentationParts(line, line.parts, presentation.id))) {
      return;
    }
    await wait(3_000);
    if (currentPresentationId !== presentation.id) {
      return;
    }
    await clearPresentationLine(presentation.id);
  }
  socket.emit("presentation_done", {
    code: currentRoomCode,
    presentationId: presentation.id,
  });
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

chatIconButton.addEventListener("click", togglePhonePopup);
houseIconButton.addEventListener("click", showVillageView);
phonePopupOverlay.addEventListener("click", () => closePhonePopup());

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
        } else {
          const me = result.room?.players?.find(
            (player) => player.playerId === storedPlayerId,
          );
          if (roleNames.includes(me?.role)) {
            currentRole = me.role;
          }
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
    currentRoomSnapshot = room;
    syncServerTime(room.serverNow);
    updatePlayerBanner(room);
    showScreen(gameScreen);
    if (!currentAlive) {
      showDeadScreen();
      return;
    }

    if (room.state === "NIGHT_PHASE") {
      phaseOverlay.classList.add("hidden");
      gameScreen.classList.remove("voting-mode");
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
    } else if (room.state === "CHAT_INTRO") {
      showChatIntro(room);
    } else if (room.state === "CHAT_PHASE") {
      showChatPhase(room);
      socket.emit(
        "request_game_state",
        { code: room.code },
        (result) => {
          if (result?.ok) {
            privateUnread = result.privateUnread || {};
            renderPhaseSidebar(room);
          }
        },
      );
    } else if (room.state === "MORNING_BLACKOUT") {
      showChatEnded();
    } else if (room.state === "MORNING_ANNOUNCEMENT") {
      phaseOverlay.classList.remove("hidden");
    } else if (room.state === "GLOBAL_CHAT_INTRO") {
      showGlobalIntro(room);
    } else if (room.state === "GLOBAL_CHAT_PHASE") {
      showGlobalPhase(room);
    } else if (
      room.state === "GLOBAL_BLACKOUT" ||
      room.state === "VOTING_PROMPT" ||
      room.state === "VOTE_BLACKOUT" ||
      room.state === "VOTE_RESULT" ||
      room.state === "ROUND_TRANSITION" ||
      room.state === "GAME_END" ||
      room.state === "GAME_ENDED"
    ) {
      chatLocked = true;
      showPhaseBlackout();
    } else if (room.state === "VOTING_INTRO") {
      showVotingIntro(room);
    } else if (room.state === "VOTING_PHASE") {
      showVotingPhase(room);
    }

    if (room.presentation) {
      renderPresentation(room.presentation);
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
  if (currentRoomSnapshot) {
    showChatIntro(currentRoomSnapshot);
  }
});

socket.on("chat_end", (payload) => {
  if (payload?.killedPlayer) {
    showToast(`${payload.killedPlayer.name} was killed.`, "error");
  }
});

socket.on("presentation", (presentation) => {
  renderPresentation(presentation);
});

socket.on("global_chat_state", (payload) => {
  globalChatMessages = payload?.messages || [];
  globalUnreadCount = Number(payload?.globalUnread) || 0;
  updatePhoneUnreadBadge();
  if (currentRoomSnapshot) {
    renderPhaseSidebar(currentRoomSnapshot);
  }
  if (activeMainView === "global") {
    renderGlobalChat();
  }
});

socket.on("global_message", (message) => {
  if (!message?.id) {
    return;
  }
  if (!globalChatMessages.some((candidate) => candidate.id === message.id)) {
    globalChatMessages.push(message);
  }
  if (activeMainView === "global") {
    appendChatMessage(message);
  }
});

socket.on("global_unread", (payload) => {
  globalUnreadCount = Number(payload?.globalUnread) || 0;
  updatePhoneUnreadBadge();
  if (currentRoomSnapshot) {
    renderPhaseSidebar(currentRoomSnapshot);
  }
});

socket.on("private_unread", (payload) => {
  privateUnread = payload?.privateUnread || {};
  updatePhoneUnreadBadge();
  if (currentRoomSnapshot) {
    renderPhaseSidebar(currentRoomSnapshot);
  }
});

socket.on("private_chat_state", (payload) => {
  if (!payload?.recipientId) {
    return;
  }
  const existing = chatHistoryMap.get(payload.recipientId) || [];
  const messages = payload.messages || [];
  const merged = [...messages];
  existing.forEach((message) => {
    if (!merged.some((candidate) => candidate.id === message.id)) {
      merged.push(message);
    }
  });
  chatHistoryMap.set(payload.recipientId, merged);
  privateUnread = payload.privateUnread || privateUnread;
  updatePhoneUnreadBadge();
  if (selectedChatId === payload.recipientId) {
    renderPrivateChat(payload.recipientId);
  }
  if (currentRoomSnapshot) {
    renderPhaseSidebar(currentRoomSnapshot);
  }
});

socket.on("private_message", (payload) => {
  if (!payload?.recipientId || !payload.message) {
    return;
  }
  const history = chatHistoryMap.get(payload.recipientId) || [];
  if (!history.some((message) => message.id === payload.message.id)) {
    history.push(payload.message);
    chatHistoryMap.set(payload.recipientId, history);
  }
  if (selectedChatId === payload.recipientId) {
    appendChatMessage(payload.message);
  }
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

window.addEventListener("resize", () => {
  if (activeMainView === "village") {
    renderVillageView();
  }
});

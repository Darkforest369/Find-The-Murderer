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
const formError = document.querySelector("#form-error");
const roomCodeDisplay = document.querySelector("#room-code-display");
const playerList = document.querySelector("#player-list");
const playerCount = document.querySelector("#player-count");
const startGameButton = document.querySelector("#start-game-button");
const startMessage = document.querySelector("#start-message");
const leaveRoomButton = document.querySelector("#leave-room-button");
const backHomeLink = document.querySelector("#back-home-link");

const params = new URLSearchParams(window.location.search);
const setupMode = params.get("mode") === "join" ? "join" : "host";
let currentRoomCode = "";
let currentPlayerId = "";
let currentIsHost = false;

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

function setFormError(message) {
  formError.textContent = message;
  submitButton.disabled = false;
}

function clearLocalState() {
  localStorage.clear();
  sessionStorage.clear();
  currentRoomCode = "";
  currentPlayerId = "";
  currentIsHost = false;
}

function goHome(message = "") {
  clearLocalState();
  socket.disconnect();
  window.location.assign(message ? `/?message=${message}` : "/");
}

function renderLobby(room) {
  currentRoomCode = room.code;
  roomCodeDisplay.textContent = room.code;
  playerCount.textContent = `${room.players.length} ${
    room.players.length === 1 ? "player" : "players"
  } joined`;
  playerList.replaceChildren();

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

    playerList.append(card);
  });

  const me = room.players.find((player) => player.id === currentPlayerId);
  currentIsHost = Boolean(me?.isHost);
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

  showScreen(lobbyScreen);
}

function handleAcknowledgement(result, fallbackError) {
  if (!result?.ok) {
    setFormError(result?.error || fallbackError);
    return false;
  }

  return true;
}

setupForm.addEventListener("submit", (event) => {
  event.preventDefault();
  formError.textContent = "";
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
  });

});

backHomeLink.addEventListener("click", (event) => {
  event.preventDefault();
  goHome();
});

leaveRoomButton.addEventListener("click", () => {
  goHome();
});

startGameButton.addEventListener("click", () => {
  startGameButton.disabled = true;
  socket.emit(
    "start_game",
    { code: currentRoomCode },
    (result) => {
      if (!result?.ok) {
        startGameButton.disabled = false;
        startMessage.textContent = result?.error || "Unable to start the game.";
        startMessage.classList.remove("hidden");
      }
    },
  );
});

socket.on("connect", () => {
  currentPlayerId = socket.id;
});

socket.on("room_update", (room) => {
  currentPlayerId = socket.id;

  if (room.state === "ROOM_ENDED") {
    goHome("host-ended");
    return;
  }

  renderLobby(room);

  if (room.state === "IN_GAME") {
    showScreen(gameScreen);
  }
});

configureSetup();

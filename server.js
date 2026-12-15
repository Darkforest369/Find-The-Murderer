const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");
const { randomUUID } = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const rooms = new Map();
const socketRooms = new Map();
const ROLE_NAMES = [
  "Murderer",
  "Poisoner",
  "Doctor",
  "Guardian",
  "Neighbour",
  "Undertaker",
  "Nurse",
  "Villager",
];
const EVIL_ROLES = new Set(["Murderer", "Poisoner"]);

app.use(express.static(path.join(__dirname, "public")));

app.get("/", (_request, response) => {
  response.sendFile(path.join(__dirname, "public", "index.html"));
});

app.get("/play", (_request, response) => {
  response.sendFile(path.join(__dirname, "public", "play.html"));
});

app.get("/healthz", (_request, response) => {
  response.status(200).json({ status: "ok", uptime: process.uptime() });
});

function generateRoomCode() {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let code;

  do {
    code = "";
    for (let index = 0; index < 4; index += 1) {
      code += letters[Math.floor(Math.random() * letters.length)];
    }
  } while (rooms.has(code));

  return code;
}

function cleanName(name) {
  return typeof name === "string" ? name.trim().slice(0, 24) : "";
}

function shuffle(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const otherIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[otherIndex]] = [
      shuffled[otherIndex],
      shuffled[index],
    ];
  }
  return shuffled;
}

function assignRoles(players) {
  const roles = shuffle(ROLE_NAMES);
  const assigned = players.map((_player, index) => {
    if (index < roles.length) {
      return roles[index];
    }
    return ROLE_NAMES[Math.floor(Math.random() * ROLE_NAMES.length)];
  });

  if (!assigned.includes("Murderer")) {
    assigned[assigned.length - 1] = "Murderer";
  }

  return shuffle(assigned);
}

function clearRoomTimers(room) {
  clearNightStepTimer(room);
  if (room.chatIntroTimer) {
    clearTimeout(room.chatIntroTimer);
    room.chatIntroTimer = null;
  }
  if (room.chatEndTimer) {
    clearTimeout(room.chatEndTimer);
    room.chatEndTimer = null;
  }
}

function roomSnapshot(room) {
  const nightState = room.nightState
    ? {
        ...room.nightState,
        elapsedMs: room.nightState.startedAt
          ? Date.now() - room.nightState.startedAt
          : 0,
      }
    : null;

  return {
    code: room.code,
    state: room.state,
    phase: room.state,
    round: room.round,
    serverNow: Date.now(),
    chatIntroEndsAt: room.chatIntroEndsAt || null,
    chatPhaseEndsAt: room.chatPhaseEndsAt || null,
    nightState,
    stepIndex: nightState?.stepIndex ?? null,
    currentLine: nightState?.currentLine ?? null,
    role: nightState?.role ?? null,
    players: room.players.map(
      ({
        playerId,
        name,
        isHost,
        isDisconnected,
        role,
        alive,
        poisoned,
        houseNumber,
      }) => ({
        playerId,
        name,
        isHost,
        isDisconnected,
        role,
        alive,
        poisoned,
        houseNumber,
      }),
    ),
  };
}

function emitRoomUpdate(room) {
  io.to(room.code).emit("room_update", roomSnapshot(room));
}

function activeRoles(room) {
  return new Set(
    room.players
      .filter((player) => !player.isDisconnected)
      .map((player) => player.role),
  );
}

function buildNightSequence(room) {
  const steps = [
    {
      kind: "info",
      prefix: "Night begins...",
      role: null,
      suffix: "",
    },
    {
      kind: "info",
      prefix: "Everyone falls asleep...",
      role: null,
      suffix: "",
    },
  ];

  steps.push(
    {
      kind: "action",
      action: "poison",
      prefix: "",
      role: "Poisoner",
      suffix: " picks a player's info to be wrong...",
    },
    {
      kind: "action",
      action: "kill",
      prefix: "",
      role: "Murderer",
      suffix: " kills a player...",
    },
    {
      kind: "action",
      action: "check",
      prefix: "",
      role: "Doctor",
      suffix: " learns who is poisoned...",
    },
    {
      kind: "action",
      action: "protect",
      prefix: "",
      role: "Guardian",
      suffix: " protects a player...",
    },
    {
      kind: "info",
      prefix: "",
      role: "Neighbour",
      suffix: " learns the info...",
    },
  );

  if (room.round === 1) {
    steps.push({
      kind: "info",
      prefix: "",
      role: "Nurse",
      suffix: " learns the info...",
    });
  } else {
    steps.push({
      kind: "info",
      prefix: "",
      role: "Undertaker",
      suffix: " learns the info...",
    });
  }

  steps.push({
    kind: "info",
    prefix: "Good Morning...",
    role: null,
    suffix: "",
  });

  return steps;
}

function alivePlayers(room) {
  return room.players
    .filter((player) => player.alive)
    .map(({ playerId, name, role }) => ({
      playerId,
      name,
      role,
    }));
}

function nearestAliveNeighbours(room, player) {
  const seats = [...room.players].sort(
    (a, b) => a.houseNumber - b.houseNumber,
  );
  const index = seats.findIndex(
    (candidate) => candidate.playerId === player.playerId,
  );
  if (index < 0) {
    return [];
  }

  const findAlive = (direction) => {
    for (let offset = 1; offset < seats.length; offset += 1) {
      const candidate =
        seats[(index + direction * offset + seats.length) % seats.length];
      if (candidate.alive && candidate.playerId !== player.playerId) {
        return candidate;
      }
    }
    return null;
  };

  return [...new Set([findAlive(1), findAlive(-1)].filter(Boolean))];
}

function getPlayer(room, playerId) {
  return room.players.find((player) => player.playerId === playerId);
}

function getCurrentNightStep(room) {
  return room.nightSequence?.[room.nightStepIndex] || null;
}

function getNightStepInfo(room, player, step) {
  if (step?.role === "Neighbour" && player.role === "Neighbour") {
    return {
      label: "Evil neighbours detected",
      value: `Evil neighbours detected: ${wrongNeighbourCount(room, player)}`,
    };
  }
  if (step?.role === "Nurse" && player.role === "Nurse") {
    const doctor = room.players.find(
      (candidate) => candidate.role === "Doctor",
    );
    return {
      label: "Nurse",
      value: doctor
        ? `The doctor is ${doctor.name}`
        : "There is no doctor in play",
    };
  }
  if (step?.role === "Undertaker" && player.role === "Undertaker") {
    const executed = getPlayer(
      room,
      room.nightActions.murderTargetId,
    );
    return {
      label: "Undertaker",
      value: executed
        ? `The executed player was a ${executed.role}`
        : "No player was executed",
      role: executed?.role,
    };
  }
  return null;
}

function buildNightStepPayload(room, player) {
  const step = getCurrentNightStep(room);
  if (!step) {
    return null;
  }

  const players = alivePlayers(room);
  const murderer = room.players.find(
    (candidate) =>
      candidate.role === "Murderer" && candidate.alive,
  );
  const poisonedMurderer =
    step.role === "Murderer" &&
    player.role === "Murderer" &&
    Boolean(murderer?.poisoned);
  const canAct =
    step.kind === "action" &&
    step.role === player.role &&
    !poisonedMurderer;

  return {
    round: room.round,
    role: player.role,
    poisoned: player.poisoned,
    stepIndex: room.nightStepIndex,
    step,
    canAct,
    poisonedMurderer,
    info: getNightStepInfo(room, player, step),
    alivePlayers: players,
  };
}

function emitNightStepToPlayer(room, player) {
  const payload = buildNightStepPayload(room, player);
  const targetSocket = io.sockets.sockets.get(player.socketId);
  if (payload && targetSocket?.id === player.socketId) {
    const elapsedMs = room.nightState?.startedAt
      ? Date.now() - room.nightState.startedAt
      : 0;
    targetSocket.emit("night_state", {
      nightState: {
        ...room.nightState,
        elapsedMs,
      },
      nightStep: payload,
    });
  }
}

function emitNightState(room) {
  room.players.forEach((player) => {
    if (!player.isDisconnected) {
      emitNightStepToPlayer(room, player);
    }
  });
}

function clearNightStepTimer(room) {
  if (room.nightTimer) {
    clearTimeout(room.nightTimer);
    room.nightTimer = null;
  }
}

function updateNightState(room) {
  const step = getCurrentNightStep(room);
  if (!step) {
    room.nightState = null;
    return;
  }

  const murderer = room.players.find(
    (player) => player.role === "Murderer" && player.alive,
  );
  const poisonedMurderer =
    step.role === "Murderer" && Boolean(murderer?.poisoned);
  room.nightState = {
    stepIndex: room.nightStepIndex,
    totalSteps: room.nightSequence.length,
    currentLine: step,
    role: step.role,
    requiresAction:
      step.kind === "action" &&
      activeRoles(room).has(step.role) &&
      !poisonedMurderer,
    resolved: false,
    actionTargetRoleId: null,
    actionResult: null,
    lineTyped: false,
    startedAt: Date.now(),
  };
}

function advanceNightSequence(room) {
  if (!rooms.has(room.code) || room.state !== "NIGHT_PHASE") {
    return;
  }

  clearNightStepTimer(room);
  room.nightStepIndex += 1;

  if (room.nightStepIndex >= room.nightSequence.length) {
    endNight(room);
    return;
  }

  updateNightState(room);
  emitNightState(room);
  scheduleNightStep(room);
}

function scheduleNightStep(room) {
  if (room.nightState?.resolved) {
    if (room.nightState.lineTyped) {
      scheduleNightActionAdvance(room);
    } else {
      clearNightStepTimer(room);
      room.nightTimer = setTimeout(
        () => markNightLineTyped(room),
        1_500,
      );
    }
    return;
  }

  clearNightStepTimer(room);
  const step = getCurrentNightStep(room);
  if (!step) {
    return;
  }

  const murderer = room.players.find(
    (player) => player.role === "Murderer" && player.alive,
  );
  const roleIsMissing =
    step.role && !activeRoles(room).has(step.role);
  const poisonedMurderer =
    step.role === "Murderer" && Boolean(murderer?.poisoned);
  const shouldWaitForAction =
    step.kind === "action" &&
    activeRoles(room).has(step.role) &&
    !poisonedMurderer;

  if (shouldWaitForAction) {
    room.nightTimer = setTimeout(
      () => markNightLineTyped(room),
      1_500,
    );
    return;
  }

  room.nightTimer = setTimeout(
    () => markNightLineTyped(room),
    1_500,
  );
}

function markNightLineTyped(room) {
  if (!rooms.has(room.code) || room.state !== "NIGHT_PHASE") {
    return;
  }

  clearNightStepTimer(room);
  room.nightState.lineTyped = true;
  const step = getCurrentNightStep(room);
  if (!step) {
    return;
  }

  const murderer = room.players.find(
    (player) => player.role === "Murderer" && player.alive,
  );
  const poisonedMurderer =
    step.role === "Murderer" && Boolean(murderer?.poisoned);
  const activeAction =
    step.kind === "action" &&
    activeRoles(room).has(step.role) &&
    !poisonedMurderer;

  if (activeAction) {
    if (room.nightState.resolved) {
      scheduleNightActionAdvance(room);
    }
    return;
  }

  const delayMs =
    (step.role && !activeRoles(room).has(step.role) &&
      step.kind === "action") || poisonedMurderer
      ? 5_000 + Math.floor(Math.random() * 2_001)
      : step.kind === "info" && !step.role
        ? 4_000
        : 3_000;
  room.nightTimer = setTimeout(
    () => advanceNightSequence(room),
    delayMs,
  );
}

function scheduleNightActionAdvance(room) {
  if (!room.nightState?.lineTyped) {
    return;
  }

  clearNightStepTimer(room);
  room.nightTimer = setTimeout(
    () => advanceNightSequence(room),
    3_000,
  );
}

function startNight(room) {
  if (!rooms.has(room.code) || room.state !== "ROLE_REVEAL") {
    return;
  }

  room.state = "NIGHT_PHASE";
  room.round += 1;
  room.nightActions = {
    poisonTargetId: null,
    murderTargetId: null,
    guardianTargetId: null,
    doctorTargetId: null,
  };
  room.nightSequence = buildNightSequence(room);
  room.nightStepIndex = 0;
  emitRoomUpdate(room);
  updateNightState(room);
  emitNightState(room);
  scheduleNightStep(room);
}

function endNight(room) {
  if (!rooms.has(room.code) || room.state !== "NIGHT_PHASE") {
    return;
  }

  room.state = "CHAT_INTRO";
  room.chatIntroEndsAt = Date.now() + 1_200;
  room.chatPhaseEndsAt = null;
  clearNightStepTimer(room);
  emitRoomUpdate(room);
  io.to(room.code).emit("night_end", {
    state: room.state,
    killedPlayer: null,
  });
  room.chatIntroTimer = setTimeout(
    () => startChatPhase(room),
    1_200,
  );
}

function startChatPhase(room) {
  if (!rooms.has(room.code) || room.state !== "CHAT_INTRO") {
    return;
  }

  room.chatIntroTimer = null;
  room.state = "CHAT_PHASE";
  room.chatPhaseEndsAt = Date.now() + 180_000;
  room.openChats = {};
  emitRoomUpdate(room);
  room.chatEndTimer = setTimeout(
    () => endChatPhase(room),
    180_000,
  );
}

function endChatPhase(room) {
  if (!rooms.has(room.code) || room.state !== "CHAT_PHASE") {
    return;
  }

  const murderer = room.players.find(
    (player) => player.role === "Murderer" && player.alive,
  );
  const guardian = room.players.find(
    (player) => player.role === "Guardian" && player.alive,
  );
  const murderTarget = getPlayer(room, room.nightActions.murderTargetId);
  let killedPlayer = null;

  if (
    murderer &&
    !murderer.poisoned &&
    murderTarget &&
    murderTarget.alive &&
    murderTarget.playerId !== murderer.playerId
  ) {
    const wasProtected =
      guardian &&
      !guardian.poisoned &&
      room.nightActions.guardianTargetId === murderTarget.playerId;

    if (!wasProtected) {
      murderTarget.alive = false;
      killedPlayer = {
        playerId: murderTarget.playerId,
        name: murderTarget.name,
      };
    }
  }

  room.chatEndTimer = null;
  room.state = "CHAT_ENDED";
  emitRoomUpdate(room);
  io.to(room.code).emit("chat_end", {
    killedPlayer,
  });
}

function startRoleReveal(room) {
  const roles = assignRoles(room.players);
  room.players.forEach((player, index) => {
    player.role = roles[index];
    player.alive = true;
    player.poisoned = false;
  });

  room.state = "ROLE_REVEAL";
  room.roleRevealDone = new Set();
  room.round = 0;
  room.nightActions = null;
  emitRoomUpdate(room);

  room.players.forEach((player) => {
    const targetSocket = io.sockets.sockets.get(player.socketId);
    if (targetSocket?.id === player.socketId) {
      targetSocket.emit("role_reveal", {
        role: player.role,
        revealDurationMs: 5_000,
      });
    }
  });

}

function getRoomPlayerBySocket(room, socketId) {
  return room?.players.find((player) => player.socketId === socketId);
}

function closeRoom(room) {
  clearRoomTimers(room);
  const host = room.players.find((player) => player.isHost);
  room.players.forEach((player) => {
    socketRooms.delete(player.socketId);
  });
  rooms.delete(room.code);
  io.to(room.code).except(host.socketId).emit("roomClosed");
  io.in(room.code).socketsLeave(room.code);
}

function leaveCurrentRoom(socket) {
  const roomCode = socketRooms.get(socket.id);
  if (!roomCode) {
    return;
  }

  const room = rooms.get(roomCode);

  if (!room) {
    socketRooms.delete(socket.id);
    return;
  }

  const player = getRoomPlayerBySocket(room, socket.id);
  const isHostLeaving = player?.isHost;

  if (isHostLeaving) {
    closeRoom(room);
    return;
  }

  socket.leave(roomCode);
  socketRooms.delete(socket.id);

  room.players = room.players.filter(
    (player) => player.socketId !== socket.id,
  );

  if (room.players.length === 0) {
    clearRoomTimers(room);
    rooms.delete(roomCode);
    return;
  }

  if (!room.players.some((player) => player.isHost)) {
    room.players[0].isHost = true;
  }

  emitRoomUpdate(room);
}

function getNightActionRoom(socket, code) {
  const room = rooms.get(code);
  if (
    !room ||
    room.state !== "NIGHT_PHASE" ||
    socketRooms.get(socket.id) !== code
  ) {
    return null;
  }
  return room;
}

function getNightPlayer(room, socket) {
  return room.players.find(
    (player) => player.socketId === socket.id && player.alive,
  );
}

function isValidTarget(room, targetId, playerId, excludeSelf) {
  const target = getPlayer(room, targetId);
  return Boolean(
    target &&
      target.alive &&
      (!excludeSelf || target.playerId !== playerId),
  );
}

function wrongNeighbourCount(room, player) {
  const realCount = nearestAliveNeighbours(room, player).filter((other) =>
    EVIL_ROLES.has(other.role),
  ).length;

  if (!player.poisoned) {
    return realCount;
  }

  return realCount === 0 ? 1 : 0;
}

function privateChatKey(firstId, secondId) {
  return [firstId, secondId].sort().join(":");
}

function getPrivateChatRoom(socket, code) {
  const room = rooms.get(code);
  if (
    !room ||
    room.state !== "CHAT_PHASE" ||
    socketRooms.get(socket.id) !== code
  ) {
    return null;
  }
  return room;
}

function emitPrivateUnread(room, player) {
  const targetSocket = io.sockets.sockets.get(player.socketId);
  targetSocket?.emit("private_unread", {
    unreadCounts: room.unreadCounts[player.playerId] || {},
  });
}

function emitPrivateChatState(room, player, recipientId) {
  const targetSocket = io.sockets.sockets.get(player.socketId);
  if (!targetSocket) {
    return;
  }

  const key = privateChatKey(player.playerId, recipientId);
  targetSocket.emit("private_chat_state", {
    recipientId,
    messages: room.privateChats[key] || [],
    unreadCounts: room.unreadCounts[player.playerId] || {},
  });
}

function wrongRole(targetRole) {
  const alternatives = ROLE_NAMES.filter((role) => role !== targetRole);
  return alternatives[0];
}

io.on("connection", (socket) => {
  socket.on("create_room", (payload = {}, acknowledge = () => {}) => {
    const name = cleanName(payload.name);

    if (!name) {
      acknowledge({ ok: false, error: "Please enter your name." });
      return;
    }

    leaveCurrentRoom(socket);
    const code = generateRoomCode();
    const playerId = randomUUID();
    const room = {
      code,
      state: "LOBBY",
      round: 0,
      players: [
        {
          playerId,
          socketId: socket.id,
          name,
          isHost: true,
          isDisconnected: false,
          houseNumber: 1,
        },
      ],
      privateChats: {},
      unreadCounts: {},
      openChats: {},
    };

    rooms.set(code, room);
    socketRooms.set(socket.id, code);
    socket.join(code);
    acknowledge({ ok: true, code, playerId });
    emitRoomUpdate(room);
  });

  socket.on("join_room", (payload = {}, acknowledge = () => {}) => {
    const rawName =
      typeof payload.name === "string" ? payload.name.trim() : "";
    const name = cleanName(rawName);
    const code =
      typeof payload.code === "string"
        ? payload.code.trim().toUpperCase()
        : "";

    if (!name) {
      acknowledge({ ok: false, error: "Please enter your name." });
      return;
    }

    if (rawName.length > 10) {
      acknowledge({
        ok: false,
        error: "Name must be 10 characters or less.",
      });
      return;
    }

    const room = rooms.get(code);
    if (!room) {
      acknowledge({ ok: false, error: "Room not found." });
      return;
    }

    if (room.state !== "LOBBY") {
      acknowledge({ ok: false, error: "This game has already started." });
      return;
    }

    const nameAlreadyTaken = room.players.some(
      (player) =>
        player.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
    );
    if (nameAlreadyTaken) {
      acknowledge({ ok: false, error: "Name is already taken." });
      return;
    }

    leaveCurrentRoom(socket);
    const playerId = randomUUID();
    room.players.push({
      playerId,
      socketId: socket.id,
      name,
      isHost: false,
      isDisconnected: false,
      houseNumber: room.players.length + 1,
    });
    socketRooms.set(socket.id, code);
    socket.join(code);
    acknowledge({ ok: true, code, playerId });
    emitRoomUpdate(room);
  });

  socket.on("reconnectPlayer", (payload = {}, acknowledge = () => {}) => {
    const code =
      typeof payload.roomCode === "string"
        ? payload.roomCode.trim().toUpperCase()
        : "";
    const playerId =
      typeof payload.playerId === "string" ? payload.playerId : "";
    const room = rooms.get(code);
    const player = room?.players.find(
      (candidate) => candidate.playerId === playerId,
    );

    if (!room || !player) {
      acknowledge({ ok: false, error: "Room or player not found." });
      return;
    }

    player.socketId = socket.id;
    player.isDisconnected = false;
    if (room.state === "CHAT_PHASE") {
      room.openChats[player.playerId] = null;
    }
    socketRooms.set(socket.id, code);
    socket.join(code);
    acknowledge({ ok: true, code, playerId });
    emitRoomUpdate(room);

    if (room.state === "ROLE_REVEAL") {
      socket.emit("role_reveal", {
        role: player.role,
        revealDurationMs: 5_000,
      });
    } else if (room.state === "NIGHT_PHASE") {
      emitNightStepToPlayer(room, player);
    } else if (room.state === "PRIVATE_CHAT_STARTING") {
      io.to(socket.id).emit("night_end", {
        state: room.state,
        killedPlayer: null,
      });
    } else if (room.state === "CHAT_PHASE") {
      emitPrivateUnread(room, player);
    }
  });

  socket.on("request_game_state", (payload = {}, acknowledge = () => {}) => {
    const code =
      typeof payload.code === "string"
        ? payload.code.trim().toUpperCase()
        : "";
    const room = rooms.get(code);
    const player = room
      ? getRoomPlayerBySocket(room, socket.id)
      : null;

    if (!room || !player || socketRooms.get(socket.id) !== code) {
      acknowledge({ ok: false, error: "Game state unavailable." });
      return;
    }

    acknowledge({
      ok: true,
      room: roomSnapshot(room),
      nightState:
        room.state === "NIGHT_PHASE"
          ? {
              ...room.nightState,
              elapsedMs: room.nightState?.startedAt
                ? Date.now() - room.nightState.startedAt
                : 0,
            }
          : null,
      nightStep:
        room.state === "NIGHT_PHASE"
          ? buildNightStepPayload(room, player)
          : null,
      unreadCounts: room.unreadCounts[player.playerId] || {},
    });
  });

  socket.on("line_typed", (payload = {}, acknowledge = () => {}) => {
    const code =
      typeof payload.code === "string"
        ? payload.code.trim().toUpperCase()
        : "";
    const room = getNightActionRoom(socket, code);
    if (
      !room ||
      payload.stepIndex !== room.nightStepIndex ||
      room.nightState?.lineTyped
    ) {
      acknowledge({ ok: false });
      return;
    }

    markNightLineTyped(room);
    acknowledge({ ok: true });
  });

  socket.on("leaveRoom", (payload = {}, acknowledge = () => {}) => {
    const code =
      typeof payload.code === "string"
        ? payload.code.trim().toUpperCase()
        : "";
    const room = rooms.get(code);
    const player = room
      ? getRoomPlayerBySocket(room, socket.id)
      : null;

    if (!room || !player) {
      acknowledge({ ok: false, error: "Room not found." });
      return;
    }

    leaveCurrentRoom(socket);
    acknowledge({ ok: true });
  });

  socket.on("kickPlayer", (payload = {}, acknowledge = () => {}) => {
    const code =
      typeof payload.code === "string"
        ? payload.code.trim().toUpperCase()
        : "";
    const room = rooms.get(code);
    const host = room
      ? getRoomPlayerBySocket(room, socket.id)
      : null;
    const target = room?.players.find(
      (player) => player.playerId === payload.playerId,
    );

    if (!room || !host?.isHost || !target || target.playerId === host.playerId) {
      acknowledge({ ok: false, error: "Unable to kick this player." });
      return;
    }

    room.players = room.players.filter(
      (player) => player.playerId !== target.playerId,
    );
    socketRooms.delete(target.socketId);
    const targetSocket = io.sockets.sockets.get(target.socketId);
    targetSocket?.leave(code);

    if (target.socketId) {
      io.to(target.socketId).emit("kicked");
    }
    emitRoomUpdate(room);
    acknowledge({ ok: true });
  });

  socket.on("start_game", (payload = {}, acknowledge = () => {}) => {
    const code =
      typeof payload.code === "string"
        ? payload.code.trim().toUpperCase()
        : "";
    const room = rooms.get(code);
    const player = room?.players.find(
      ({ socketId }) => socketId === socket.id,
    );

    if (!room || !player || !player.isHost) {
      acknowledge({ ok: false, error: "Only the host can start the game." });
      return;
    }

    if (room.state !== "LOBBY") {
      acknowledge({ ok: false, error: "The game has already started." });
      return;
    }

    if (room.players.length < 5) {
      acknowledge({
        ok: false,
        error: "At least 5 players are required to start.",
      });
      return;
    }

    acknowledge({ ok: true });
    startRoleReveal(room);
  });

  socket.on("role_reveal_done", (payload = {}, acknowledge = () => {}) => {
    const ack = typeof acknowledge === "function"
      ? acknowledge
      : () => {};
    const code =
      typeof payload.code === "string"
        ? payload.code.trim().toUpperCase()
        : "";
    const room = rooms.get(code);
    const player = room
      ? getRoomPlayerBySocket(room, socket.id)
      : null;

    if (
      !room ||
      !player ||
      room.state !== "ROLE_REVEAL"
    ) {
      ack({ ok: false });
      return;
    }

    room.roleRevealDone.add(player.playerId);
    const allDone = room.players
      .filter((candidate) => !candidate.isDisconnected)
      .every((candidate) => room.roleRevealDone.has(candidate.playerId));
    if (allDone) {
      startNight(room);
    }
    ack({ ok: true });
  });

  socket.on("night_action", (payload = {}, acknowledge = () => {}) => {
    const code =
      typeof payload.code === "string"
        ? payload.code.trim().toUpperCase()
        : "";
    const room = getNightActionRoom(socket, code);
    const player = room ? getNightPlayer(room, socket) : null;

    if (!room || !player) {
      acknowledge({ ok: false, error: "Night actions are unavailable." });
      return;
    }

    const action = payload.action;
    const target = getPlayer(room, payload.targetId);
    const step = getCurrentNightStep(room);

    if (
      !step ||
      step.kind !== "action" ||
      step.action !== action ||
      step.role !== player.role
    ) {
      acknowledge({
        ok: false,
        error: "This night action is not currently available.",
      });
      return;
    }

    if (room.nightState?.resolved) {
      acknowledge({
        ok: true,
        result: room.nightState.actionResult,
      });
      return;
    }

    if (action === "poison" && player.role === "Poisoner") {
      if (
        room.nightActions.poisonTargetId ||
        !isValidTarget(room, payload.targetId, player.playerId, true)
      ) {
        acknowledge({
          ok: false,
          error: "Select a valid player to poison.",
        });
        return;
      }

      room.nightActions.poisonTargetId = target.playerId;
      target.poisoned = true;
      room.nightState.resolved = true;
      room.nightState.actionTargetRoleId = target.playerId;
      room.nightState.actionResult = "Poison selected.";
      emitNightState(room);
      acknowledge({ ok: true, result: "Poison selected." });

      if (target.role === "Murderer") {
        const targetSocket = io.sockets.sockets.get(target.socketId);
        if (targetSocket?.id === target.socketId) {
          targetSocket.emit("night_status", { poisoned: true });
        }
      }
      scheduleNightActionAdvance(room);
      return;
    }

    if (action === "kill" && player.role === "Murderer") {
      if (player.poisoned) {
        acknowledge({
          ok: false,
          error: "You have been poisoned. You cannot kill tonight.",
        });
        return;
      }
      if (
        room.nightActions.murderTargetId ||
        !isValidTarget(room, payload.targetId, player.playerId, true)
      ) {
        acknowledge({
          ok: false,
          error: "Select a valid player to kill.",
        });
        return;
      }

      room.nightActions.murderTargetId = target.playerId;
      room.nightState.resolved = true;
      room.nightState.actionTargetRoleId = target.playerId;
      room.nightState.actionResult = "Kill selected.";
      emitNightState(room);
      acknowledge({ ok: true, result: "Kill selected." });
      scheduleNightActionAdvance(room);
      return;
    }

    if (action === "protect" && player.role === "Guardian") {
      if (
        room.nightActions.guardianTargetId ||
        !isValidTarget(room, payload.targetId, player.playerId, false)
      ) {
        acknowledge({
          ok: false,
          error: "Select a valid player to protect.",
        });
        return;
      }

      room.nightActions.guardianTargetId = target.playerId;
      room.nightState.resolved = true;
      room.nightState.actionTargetRoleId = target.playerId;
      room.nightState.actionResult = "Protection selected.";
      emitNightState(room);
      acknowledge({ ok: true, result: "Protection selected." });
      scheduleNightActionAdvance(room);
      return;
    }

    if (action === "check" && player.role === "Doctor") {
      if (
        room.nightActions.doctorTargetId ||
        !isValidTarget(room, payload.targetId, player.playerId, false)
      ) {
        acknowledge({
          ok: false,
          error: "Select a valid player to check.",
        });
        return;
      }

      room.nightActions.doctorTargetId = target.playerId;
      let result = target.poisoned ? "POSITIVE" : "NEGATIVE";

      if (player.poisoned) {
        if (target.role === "Poisoner" || target.poisoned) {
          result = "NEGATIVE";
        } else {
          result = "POSITIVE";
        }
      }

      room.nightState.resolved = true;
      room.nightState.actionTargetRoleId = target.playerId;
      room.nightState.actionResult = result;
      emitNightState(room);
      acknowledge({ ok: true, result });
      scheduleNightActionAdvance(room);
      return;
    }

    if (action === "neighbour" && player.role === "Neighbour") {
      acknowledge({
        ok: true,
        result: wrongNeighbourCount(room, player),
      });
      return;
    }

    if (action === "inspect_body" && player.role === "Undertaker") {
      if (!target || target.alive) {
        acknowledge({
          ok: false,
          error: "Select a dead player's body.",
        });
        return;
      }

      acknowledge({
        ok: true,
        result: player.poisoned ? wrongRole(target.role) : target.role,
      });
      return;
    }

    acknowledge({ ok: false, error: "That night action is unavailable." });
  });

  socket.on("open_private_chat", (payload = {}, acknowledge = () => {}) => {
    const code =
      typeof payload.code === "string"
        ? payload.code.trim().toUpperCase()
        : "";
    const room = getPrivateChatRoom(socket, code);
    const player = room ? getRoomPlayerBySocket(room, socket.id) : null;
    const recipient = room
      ? room.players.find(
          (candidate) =>
            candidate.playerId === payload.recipientId &&
            candidate.alive &&
            candidate.playerId !== player?.playerId,
        )
      : null;

    if (!room || !player?.alive || !recipient) {
      acknowledge({ ok: false, error: "This chat is unavailable." });
      return;
    }

    room.openChats[player.playerId] = recipient.playerId;
    room.unreadCounts[player.playerId] ||= {};
    room.unreadCounts[player.playerId][recipient.playerId] = 0;
    emitPrivateChatState(room, player, recipient.playerId);
    acknowledge({ ok: true });
  });

  socket.on("close_private_chat", (payload = {}, acknowledge = () => {}) => {
    const code =
      typeof payload.code === "string"
        ? payload.code.trim().toUpperCase()
        : "";
    const room = getPrivateChatRoom(socket, code);
    const player = room ? getRoomPlayerBySocket(room, socket.id) : null;
    if (!room || !player?.alive) {
      acknowledge({ ok: false });
      return;
    }
    room.openChats[player.playerId] = null;
    acknowledge({ ok: true });
  });

  socket.on("private_message", (payload = {}, acknowledge = () => {}) => {
    const code =
      typeof payload.code === "string"
        ? payload.code.trim().toUpperCase()
        : "";
    const room = getPrivateChatRoom(socket, code);
    const sender = room ? getRoomPlayerBySocket(room, socket.id) : null;
    const recipient = room
      ? room.players.find(
          (candidate) =>
            candidate.playerId === payload.recipientId &&
            candidate.alive &&
            candidate.playerId !== sender?.playerId,
        )
      : null;
    const text =
      typeof payload.text === "string" ? payload.text : "";

    if (
      !room ||
      !sender?.alive ||
      !recipient ||
      !text ||
      room.state !== "CHAT_PHASE" ||
      Date.now() >= room.chatPhaseEndsAt
    ) {
      acknowledge({ ok: false, error: "The chat is closed." });
      return;
    }

    const message = {
      id:
        typeof payload.id === "string"
          ? payload.id
          : randomUUID(),
      senderId: sender.playerId,
      text,
      sentAt: Date.now(),
    };
    const key = privateChatKey(sender.playerId, recipient.playerId);
    room.privateChats[key] ||= [];
    room.privateChats[key].push(message);

    if (room.openChats[recipient.playerId] !== sender.playerId) {
      room.unreadCounts[recipient.playerId] ||= {};
      room.unreadCounts[recipient.playerId][sender.playerId] =
        (room.unreadCounts[recipient.playerId][sender.playerId] || 0) + 1;
      emitPrivateUnread(room, recipient);
    }

    const senderSocket = io.sockets.sockets.get(sender.socketId);
    const recipientSocket = io.sockets.sockets.get(recipient.socketId);
    senderSocket?.emit("private_message", {
      recipientId: recipient.playerId,
      message,
    });
    recipientSocket?.emit("private_message", {
      recipientId: sender.playerId,
      message,
    });
    acknowledge({ ok: true });
  });

  socket.on("disconnect", () => {
    const roomCode = socketRooms.get(socket.id);
    const room = rooms.get(roomCode);
    const player = room
      ? getRoomPlayerBySocket(room, socket.id)
      : null;

    socketRooms.delete(socket.id);
    if (player) {
      player.isDisconnected = true;
      emitRoomUpdate(room);
      if (room?.state === "NIGHT_PHASE") {
        scheduleNightStep(room);
      }
    }
  });
});

server.listen(PORT, () => {
  console.log(`Find the Murderer is running at http://localhost:${PORT}`);
});

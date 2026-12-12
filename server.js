const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const rooms = new Map();
const socketRooms = new Map();

app.use(express.static(path.join(__dirname, "public")));

app.get("/", (_request, response) => {
  response.sendFile(path.join(__dirname, "public", "index.html"));
});

app.get("/play", (_request, response) => {
  response.sendFile(path.join(__dirname, "public", "play.html"));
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

function roomSnapshot(room) {
  return {
    code: room.code,
    state: room.state,
    players: room.players.map(({ id, name, isHost }) => ({
      id,
      name,
      isHost,
    })),
  };
}

function emitRoomUpdate(room) {
  io.to(room.code).emit("room_update", roomSnapshot(room));
}

function leaveCurrentRoom(socket) {
  const roomCode = socketRooms.get(socket.id);
  if (!roomCode) {
    return;
  }

  const room = rooms.get(roomCode);
  socket.leave(roomCode);
  socketRooms.delete(socket.id);

  if (!room) {
    return;
  }

  const isHostLeaving = room.players.some(
    (player) => player.id === socket.id && player.isHost,
  );

  if (isHostLeaving) {
    room.players.forEach((player) => socketRooms.delete(player.id));
    rooms.delete(roomCode);
    io.to(roomCode).emit("room_update", {
      code: roomCode,
      state: "ROOM_ENDED",
      players: [],
    });
    io.in(roomCode).socketsLeave(roomCode);
    return;
  }

  room.players = room.players.filter((player) => player.id !== socket.id);

  if (room.players.length === 0) {
    rooms.delete(roomCode);
    return;
  }

  if (!room.players.some((player) => player.isHost)) {
    room.players[0].isHost = true;
  }

  emitRoomUpdate(room);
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
    const room = {
      code,
      state: "LOBBY",
      players: [{ id: socket.id, name, isHost: true }],
    };

    rooms.set(code, room);
    socketRooms.set(socket.id, code);
    socket.join(code);
    acknowledge({ ok: true, code });
    emitRoomUpdate(room);
  });

  socket.on("join_room", (payload = {}, acknowledge = () => {}) => {
    const name = cleanName(payload.name);
    const code =
      typeof payload.code === "string"
        ? payload.code.trim().toUpperCase()
        : "";

    if (!name) {
      acknowledge({ ok: false, error: "Please enter your name." });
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

    leaveCurrentRoom(socket);
    room.players.push({ id: socket.id, name, isHost: false });
    socketRooms.set(socket.id, code);
    socket.join(code);
    acknowledge({ ok: true, code });
    emitRoomUpdate(room);
  });

  socket.on("start_game", (payload = {}, acknowledge = () => {}) => {
    const code =
      typeof payload.code === "string"
        ? payload.code.trim().toUpperCase()
        : "";
    const room = rooms.get(code);
    const player = room?.players.find(({ id }) => id === socket.id);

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

    room.state = "IN_GAME";
    acknowledge({ ok: true });
    emitRoomUpdate(room);
  });

  socket.on("disconnect", () => {
    leaveCurrentRoom(socket);
  });
});

server.listen(PORT, () => {
  console.log(`Find the Murderer is running at http://localhost:${PORT}`);
});

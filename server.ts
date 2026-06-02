import express from "express";
import http from "http";
import path from "path";
import { Server } from "socket.io";
import { createServer as createViteServer } from "vite";

interface PlayerState {
  id: string;
  x: number;
  y: number;
  angle: number;
  color: string;
  name: string;
  health: number;
  score: number;
}

interface Projectile {
  id: string;
  roomId: string; // Add roomId to track projectiles per room
  playerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  createdAt: number;
}

interface RoomState {
  id: string;
  name: string;
  players: Record<string, PlayerState>;
  projectiles: Record<string, Projectile>;
  projectileIdCounter: number;
}

const rooms: Record<string, RoomState> = {};
const socketToRoom: Record<string, string> = {};

const GAME_BOUNDS = { width: 800, height: 600 };
const MAX_PLAYERS = 4;

const colors = [
  "#ef4444", "#f97316", "#f59e0b", "#84cc16", "#22c55e",
  "#06b6d4", "#3b82f6", "#8b5cf6", "#d946ef", "#f43f5e",
];

async function startServer() {
  const app = express();
  const PORT = 3000;

  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: "*" } });

  app.get("/api/health", (req, res) => res.json({ status: "ok" }));

  function getRoomList() {
    return Object.values(rooms).map(r => ({
      id: r.id,
      name: r.name,
      playerCount: Object.keys(r.players).length,
      maxPlayers: MAX_PLAYERS
    }));
  }

  io.on("connection", (socket) => {
    console.log("Client connected:", socket.id);

    socket.emit("roomList", getRoomList());

    socket.on("createRoom", (roomName: string) => {
      const roomId = Math.random().toString(36).substring(2, 9);
      rooms[roomId] = {
        id: roomId,
        name: roomName || `Room ${roomId}`,
        players: {},
        projectiles: {},
        projectileIdCounter: 0
      };
      
      joinRoom(socket, roomId);
      io.emit("roomList", getRoomList());
    });

    socket.on("joinRoom", (roomId: string) => {
      joinRoom(socket, roomId);
    });

    socket.on("leaveRoom", () => {
      leaveRoom(socket);
      socket.emit("leftRoom");
      socket.emit("roomList", getRoomList());
    });

    function joinRoom(socket: any, roomId: string) {
      if (!rooms[roomId]) return socket.emit("roomError", "Room not found");
      if (Object.keys(rooms[roomId].players).length >= MAX_PLAYERS) {
         return socket.emit("roomError", "Room is full");
      }

      leaveRoom(socket);

      socketToRoom[socket.id] = roomId;
      socket.join(roomId);

      rooms[roomId].players[socket.id] = {
        id: socket.id,
        x: GAME_BOUNDS.width / 2 + (Math.random() * 200 - 100),
        y: GAME_BOUNDS.height / 2 + (Math.random() * 200 - 100),
        angle: 0,
        color: colors[Math.floor(Math.random() * colors.length)],
        name: `Player ${socket.id.substring(0, 4)}`,
        health: 100,
        score: 0,
      };

      socket.emit("joinedRoom", { roomId, roomName: rooms[roomId].name, socketId: socket.id, players: rooms[roomId].players });
      socket.to(roomId).emit("playerJoin", rooms[roomId].players[socket.id]);
      io.emit("roomList", getRoomList());
    }

    function leaveRoom(socket: any) {
      const roomId = socketToRoom[socket.id];
      if (roomId && rooms[roomId]) {
        delete rooms[roomId].players[socket.id];
        socket.leave(roomId);
        io.to(roomId).emit("playerLeave", socket.id);
        
        if (Object.keys(rooms[roomId].players).length === 0) {
          delete rooms[roomId];
        }
        delete socketToRoom[socket.id];
        io.emit("roomList", getRoomList());
      }
    }

    socket.on("update", (data: { x: number; y: number; angle: number }) => {
      const roomId = socketToRoom[socket.id];
      if (roomId && rooms[roomId]) {
        const player = rooms[roomId].players[socket.id];
        if (player && player.health > 0) {
          player.x = data.x;
          player.y = data.y;
          player.angle = data.angle;
        }
      }
    });

    socket.on("shoot", (data: { x: number; y: number; angle: number }) => {
      const roomId = socketToRoom[socket.id];
      if (roomId && rooms[roomId]) {
        const player = rooms[roomId].players[socket.id];
        if (player && player.health > 0) {
          const speed = 20;
          const radius = 25;
          const r = rooms[roomId];
          r.projectileIdCounter++;
          r.projectiles[r.projectileIdCounter] = {
            id: String(r.projectileIdCounter),
            roomId: roomId,
            playerId: socket.id,
            x: player.x + Math.cos(data.angle) * radius,
            y: player.y + Math.sin(data.angle) * radius,
            vx: Math.cos(data.angle) * speed,
            vy: Math.sin(data.angle) * speed,
            createdAt: Date.now()
          };
        }
      }
    });

    socket.on("disconnect", () => {
      leaveRoom(socket);
    });
  });

  setInterval(() => {
    const now = Date.now();
    for (const [roomId, room] of Object.entries(rooms)) {
      for (const [id, p] of Object.entries(room.projectiles)) {
        p.x += p.vx;
        p.y += p.vy;

        if (p.x < 0 || p.x > GAME_BOUNDS.width || p.y < 0 || p.y > GAME_BOUNDS.height || now - p.createdAt > 2000) {
          delete room.projectiles[id];
          continue;
        }

        for (const [playerId, player] of Object.entries(room.players)) {
          if (playerId === p.playerId || player.health <= 0) continue;
          
          const dx = player.x - p.x;
          const dy = player.y - p.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          
          if (dist < 24) { 
            player.health -= 25;
            delete room.projectiles[id];
            
            if (player.health <= 0) {
              const attacker = room.players[p.playerId];
              if(attacker) attacker.score += 1;
              
              setTimeout(() => {
                 if (room && room.players[playerId]) {
                    room.players[playerId].health = 100;
                    room.players[playerId].x = GAME_BOUNDS.width / 2 + (Math.random() * 200 - 100);
                    room.players[playerId].y = GAME_BOUNDS.height / 2 + (Math.random() * 200 - 100);
                 }
              }, 3000);
            }
            break;
          }
        }
      }

      io.to(roomId).emit("tick", { players: room.players, projectiles: room.projectiles });
    }
  }, 1000 / 30);

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

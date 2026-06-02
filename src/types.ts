export interface PlayerState {
  id: string;
  x: number;
  y: number;
  angle: number;
  color: string;
  name: string;
  health: number;
  score: number;
}

export interface Projectile {
  id: string;
  playerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  createdAt: number;
}

export interface RoomInfo {
  id: string;
  name: string;
  playerCount: number;
  maxPlayers: number;
}

export interface GameState {
  players: Record<string, PlayerState>;
  projectiles: Record<string, Projectile>;
  socketId: string | null;
}

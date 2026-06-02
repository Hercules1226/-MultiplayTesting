import { useEffect, useState, useRef } from "react";
import { io, Socket } from "socket.io-client";
import { PlayerState, Projectile, RoomInfo } from "./types";
import { Users, Wifi, AlertCircle, Crosshair, Plus, LogIn, Swords, LogOut } from "lucide-react";

export default function App() {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  
  // Lobby State
  const [rooms, setRooms] = useState<RoomInfo[]>([]);
  const [newRoomName, setNewRoomName] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Game State
  const [inRoom, setInRoom] = useState(false);
  const [currentRoom, setCurrentRoom] = useState<{id: string, name: string} | null>(null);
  const [players, setPlayers] = useState<Record<string, PlayerState>>({});
  const [projectiles, setProjectiles] = useState<Record<string, Projectile>>({});
  const [myId, setMyId] = useState<string | null>(null);

  // Animation Refs
  const positionRef = useRef({ x: 400, y: 300, angle: 0 });
  const keysRef = useRef<{ [key: string]: boolean }>({});
  const stageRef = useRef<HTMLDivElement>(null);
  const isDeadRef = useRef(false);

  useEffect(() => {
    const newSocket = io({ reconnectionAttempts: 5 });
    setSocket(newSocket);

    newSocket.on("connect", () => setIsConnected(true));
    newSocket.on("disconnect", () => setIsConnected(false));
    
    newSocket.on("roomList", (list: RoomInfo[]) => {
      setRooms(list);
    });

    newSocket.on("roomError", (msg: string) => {
      setErrorMsg(msg);
      setTimeout(() => setErrorMsg(null), 3000);
    });

    newSocket.on("joinedRoom", (data: { roomId: string, roomName: string, socketId: string, players: Record<string, PlayerState> }) => {
      setInRoom(true);
      setCurrentRoom({ id: data.roomId, name: data.roomName });
      setPlayers(data.players);
      setMyId(data.socketId);
      if (data.players[data.socketId]) {
        positionRef.current.x = data.players[data.socketId].x;
        positionRef.current.y = data.players[data.socketId].y;
      }
    });

    newSocket.on("leftRoom", () => {
      setInRoom(false);
      setCurrentRoom(null);
      setPlayers({});
      setProjectiles({});
    });

    newSocket.on("tick", (data: { players: Record<string, PlayerState>; projectiles: Record<string, Projectile> }) => {
      setPlayers(data.players);
      setProjectiles(data.projectiles);
      
      if (data.players[newSocket.id]) {
         isDeadRef.current = data.players[newSocket.id].health <= 0;
         const p = data.players[newSocket.id];
         const dist = Math.sqrt(Math.pow(p.x - positionRef.current.x, 2) + Math.pow(p.y - positionRef.current.y, 2));
         
         if (dist > 100) {
             positionRef.current.x = p.x;
             positionRef.current.y = p.y;
         }
      }
    });

    return () => {
      newSocket.disconnect();
    };
  }, []);

  // Input Handlers
  useEffect(() => {
    if (!inRoom) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (['w', 'a', 's', 'd'].includes(key)) keysRef.current[key] = true;
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (['w', 'a', 's', 'd'].includes(key)) keysRef.current[key] = false;
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      keysRef.current = {};
    };
  }, [inRoom]);

  useEffect(() => {
    if (!inRoom) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!stageRef.current || isDeadRef.current) return;
      const rect = stageRef.current.getBoundingClientRect();
      const scaleX = 800 / rect.width;
      const scaleY = 600 / rect.height;
      const mouseX = (e.clientX - rect.left) * scaleX;
      const mouseY = (e.clientY - rect.top) * scaleY;

      const dx = mouseX - positionRef.current.x;
      const dy = mouseY - positionRef.current.y;
      positionRef.current.angle = Math.atan2(dy, dx);
    };

    const handleMouseDown = (e: MouseEvent) => {
      if (e.button === 0 && socket && !isDeadRef.current && inRoom) {
        if ((e.target as HTMLElement).closest('button')) return;

        socket.emit("shoot", {
           x: positionRef.current.x, 
           y: positionRef.current.y, 
           angle: positionRef.current.angle
        });
      }
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mousedown", handleMouseDown);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mousedown", handleMouseDown);
    };
  }, [socket, inRoom]);

  // Client Prediction Loop
  useEffect(() => {
    if (!inRoom) return;
    
    let animationFrameId: number;
    let lastNetworkUpdate = Date.now();
    const MIN_X = 24, MAX_X = 776, MIN_Y = 24, MAX_Y = 576;

    const loop = () => {
      if (socket && isConnected && !isDeadRef.current && inRoom) {
        let dx = 0;
        let dy = 0;
        const SPEED = 5;

        if (keysRef.current['w']) dy -= SPEED;
        if (keysRef.current['s']) dy += SPEED;
        if (keysRef.current['a']) dx -= SPEED;
        if (keysRef.current['d']) dx += SPEED;

        if (dx !== 0 || dy !== 0) {
          if (dx !== 0 && dy !== 0) {
            dx *= 0.7071;
            dy *= 0.7071;
          }
          positionRef.current.x = Math.max(MIN_X, Math.min(MAX_X, positionRef.current.x + dx));
          positionRef.current.y = Math.max(MIN_Y, Math.min(MAX_Y, positionRef.current.y + dy));
        }

        const now = Date.now();
        if (now - lastNetworkUpdate > 33) {
          socket.emit("update", { 
             x: positionRef.current.x, 
             y: positionRef.current.y,
             angle: positionRef.current.angle 
          });
          lastNetworkUpdate = now;
        }
      }
      animationFrameId = window.requestAnimationFrame(loop);
    };

    animationFrameId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(animationFrameId);
  }, [socket, isConnected, inRoom]);

  const handleCreateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (socket) socket.emit("createRoom", newRoomName);
    setNewRoomName("");
  };

  const handleJoinRoom = (roomId: string) => {
    if (socket) socket.emit("joinRoom", roomId);
  };

  const handleLeaveRoom = () => {
    if (socket) socket.emit("leaveRoom");
  };

  // LOBBY VIEW
  if (!inRoom) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-slate-900 text-slate-100 font-sans selection:bg-indigo-500/30 p-6">
        <div className="w-full max-w-3xl space-y-8">
          <div className="text-center space-y-4">
            <div className="inline-flex h-20 w-20 bg-rose-500/20 text-rose-400 rounded-3xl items-center justify-center border border-rose-500/20 shadow-inner mb-2 transform hover:rotate-12 transition-transform">
              <Swords size={40} strokeWidth={2} />
            </div>
            <h1 className="text-4xl md:text-5xl font-black tracking-tight text-white uppercase tracking-widest text-shadow-md">
              Arena Protocol
            </h1>
            <p className="text-slate-400 font-medium tracking-wide max-w-lg mx-auto">
              Join a high-stakes multiplayer combat room or create your own. Fast-paced, top-down server-authoritative action.
            </p>
          </div>

          {!isConnected && (
            <div className="flex items-center justify-center gap-3 p-4 bg-amber-500/10 text-amber-400 rounded-xl border border-amber-500/20">
              <AlertCircle size={20} className="animate-pulse" />
              <span className="font-medium">Connecting to central server...</span>
            </div>
          )}

          {errorMsg && (
             <div className="flex items-center justify-center gap-3 p-4 bg-rose-500/10 text-rose-400 rounded-xl border border-rose-500/20 animate-in fade-in slide-in-from-top-2">
               <AlertCircle size={20} />
               <span className="font-medium">{errorMsg}</span>
             </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
            
            {/* Create Room */}
            <div className="md:col-span-2 bg-slate-800/80 backdrop-blur-md rounded-2xl p-6 border border-slate-700/50 shadow-2xl space-y-6">
              <div className="space-y-1">
                 <h2 className="text-xl font-semibold text-white">Create Room</h2>
                 <p className="text-sm text-slate-400">Host a new arena</p>
              </div>
              <form onSubmit={handleCreateRoom} className="space-y-4">
                <input 
                  type="text" 
                  value={newRoomName}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  placeholder="Enter room name..." 
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-3 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-500/50 transition-all"
                  maxLength={20}
                />
                <button 
                  type="submit" 
                  disabled={!isConnected}
                  className="w-full flex items-center justify-center gap-2 bg-rose-500 hover:bg-rose-600 text-white font-medium py-3 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-rose-500/20"
                >
                  <Plus size={18} />
                  <span>Create & Join</span>
                </button>
              </form>
            </div>

            {/* Room List */}
            <div className="md:col-span-3 bg-slate-800/80 backdrop-blur-md rounded-2xl p-6 border border-slate-700/50 shadow-2xl flex flex-col min-h-[300px]">
              <div className="flex items-center justify-between mb-6">
                <div>
                   <h2 className="text-xl font-semibold text-white">Active Arenas</h2>
                   <p className="text-sm text-slate-400">Join an existing match</p>
                </div>
                <div className="px-3 py-1 bg-slate-900/50 rounded-full border border-slate-700 text-xs font-semibold text-slate-400 flex items-center gap-2">
                  <Wifi size={12} className={isConnected ? "text-emerald-500" : "text-amber-500"} />
                  {rooms.length} Online
                </div>
              </div>
              
              <div className="flex-1 overflow-y-auto pr-2 space-y-3 custom-scrollbar">
                {rooms.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-slate-500 space-y-3 py-10">
                    <Crosshair size={32} className="opacity-20" />
                    <p>No active arenas available.</p>
                  </div>
                ) : (
                  rooms.map(room => (
                    <div key={room.id} className="group flex items-center justify-between p-4 bg-slate-900/60 rounded-xl border border-slate-700/50 hover:border-slate-600 transition-colors">
                      <div>
                        <h3 className="font-semibold text-slate-200">{room.name}</h3>
                        <p className="text-xs text-slate-500 font-mono mt-1">ID: {room.id}</p>
                      </div>
                      <div className="flex items-center gap-6">
                        <div className="flex items-center gap-2 text-slate-400">
                           <Users size={16} />
                           <span className={room.playerCount >= room.maxPlayers ? "text-rose-400 font-bold" : "text-emerald-400 font-bold"}>
                             {room.playerCount}/{room.maxPlayers}
                           </span>
                        </div>
                        <button 
                          onClick={() => handleJoinRoom(room.id)}
                          disabled={room.playerCount >= room.maxPlayers || !isConnected}
                          className="flex items-center gap-2 px-4 py-2 bg-indigo-500 hover:bg-indigo-600 disabled:bg-slate-700 text-white text-sm font-medium rounded-lg transition-colors shadow-lg shadow-indigo-500/20 disabled:shadow-none"
                        >
                          <LogIn size={16} />
                          <span>Join</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

          </div>
        </div>
      </div>
    );
  }

  // GAME VIEW
  const activePlayersCount = Object.keys(players).length;
  const myPlayer = myId ? players[myId] : null;

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-slate-900 text-slate-100 font-sans selection:bg-indigo-500/30 overflow-hidden cursor-crosshair">
      <div className="max-w-4xl w-full p-4 md:p-8 space-y-4">
        
        {/* Header HUD */}
        <header className="flex flex-col sm:flex-row items-center justify-between bg-slate-800/80 backdrop-blur-md rounded-2xl p-4 sm:p-5 border border-slate-700/50 shadow-2xl">
          <div className="flex items-center gap-4 mb-4 sm:mb-0">
            <button 
              onClick={handleLeaveRoom}
              className="h-12 w-12 bg-slate-700/50 hover:bg-slate-700 text-slate-300 rounded-xl flex items-center justify-center shrink-0 border border-slate-600 transition-colors mr-2 cursor-pointer z-50"
              title="Leave Arena"
            >
              <LogOut size={20} className="rotate-180" />
            </button>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-white m-0 uppercase flex items-center gap-2">
                <span className="text-rose-400 animate-pulse text-xs">●</span>
                {currentRoom?.name}
              </h1>
              <p className="text-sm font-medium text-slate-400 m-0">
                WASD to move • Mouse to Aim • Left Click to Shoot
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {myPlayer && (
              <div className="px-4 py-2 bg-slate-900/50 rounded-lg border border-slate-700 flex items-center gap-3">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Kills</span>
                <span className="text-sm font-bold text-rose-400">{myPlayer.score}</span>
              </div>
            )}
            <div className="px-4 py-2 bg-slate-900/50 rounded-lg border border-slate-700 flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Players</span>
              <span className="text-sm font-bold text-white">{activePlayersCount}/4</span>
            </div>
          </div>
        </header>

        {/* Game Stage Area */}
        <div 
           ref={stageRef}
           className="relative w-full aspect-video md:aspect-[4/3] bg-slate-800 rounded-3xl overflow-hidden border-2 border-slate-700 shadow-[0_0_40px_rgba(0,0,0,0.5)]"
        >
          <div 
            className="absolute inset-0 z-0 opacity-10 pointer-events-none"
            style={{
              backgroundImage: 'radial-gradient(circle at 2px 2px, rgba(255,255,255,0.5) 1px, transparent 0)',
              backgroundSize: '32px 32px'
            }}
          />

          {myPlayer && myPlayer.health <= 0 && (
            <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-red-950/80 backdrop-blur-md">
              <h2 className="text-5xl font-black text-rose-500 tracking-widest text-shadow-lg shadow-black">ELIMINATED</h2>
              <p className="text-rose-200 font-medium animate-pulse tracking-wide uppercase">Respawning...</p>
            </div>
          )}

          <div className="absolute inset-0 z-10 w-full h-full pointer-events-none">
            {(Object.values(projectiles) as Projectile[]).map((p) => (
              <div 
                 key={p.id}
                 className="absolute w-2 h-2 bg-amber-300 rounded-full shadow-[0_0_12px_rgba(251,191,36,1)] z-20"
                 style={{
                    left: `${(p.x / 800) * 100}%`,
                    top: `${(p.y / 600) * 100}%`,
                    transform: 'translate(-50%, -50%)',
                 }}
              />
            ))}

            {(Object.values(players) as PlayerState[]).map((p) => {
              if (p.health <= 0) return null;
              
              const isMe = p.id === myId;
              const renderX = isMe ? positionRef.current.x : p.x;
              const renderY = isMe ? positionRef.current.y : p.y;
              const renderAngle = isMe ? positionRef.current.angle : p.angle;

              return (
                <div
                  key={p.id}
                  className="absolute"
                  style={{ 
                    left: `${(renderX / 800) * 100}%`,
                    top: `${(renderY / 600) * 100}%`,
                    transform: 'translate(-50%, -50%)',
                    zIndex: isMe ? 50 : 10 
                  }}
                >
                  <div className="absolute -top-14 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 w-24">
                     <div className="bg-slate-900/90 text-white px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap border border-slate-700 backdrop-blur-sm shadow-xl">
                       {p.name} {isMe && "(You)"}
                     </div>
                     <div className="w-12 h-1.5 bg-slate-800 rounded-full overflow-hidden border border-slate-700 shadow-inner">
                        <div 
                           className={`h-full transition-all duration-300 ${p.health > 50 ? 'bg-emerald-500' : p.health > 25 ? 'bg-amber-500' : 'bg-rose-500'}`}
                           style={{ width: `${p.health}%` }}
                        />
                     </div>
                  </div>

                  <div 
                    className="w-12 h-12 relative transition-transform duration-75"
                    style={{ transform: `rotate(${renderAngle}rad)` }}
                  >
                    <div 
                        className="w-12 h-12 rounded-full border-[3px] border-white/20 shadow-[0_0_20px_rgba(0,0,0,0.5)] relative overflow-hidden"
                        style={{ backgroundColor: p.color }}
                     >
                       <div className="absolute inset-0 rounded-full bg-gradient-to-b from-white/30 to-transparent mix-blend-overlay pointer-events-none" />
                     </div>
                     <div className="absolute top-1/2 -translate-y-1/2 -right-3 w-6 h-3 bg-slate-200 rounded-r border border-slate-500 shadow-md" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

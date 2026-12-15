import { Room } from "colyseus";
import { schema, t } from "@colyseus/schema";

const Player = schema({
  name: t.string(),
  x: t.number(),
  y: t.number(),
  vx: t.number(),
  vy: t.number(),
  color: t.string()
}, "PlumePlayer");

const RoomState = schema({
  authoritative: t.boolean(),
  players: t.map(Player)
}, "PlumeRoomState");

function cleanName(value) {
  return String(value || "Player").replace(/[<>\u0000-\u001f]/g, "").trim().slice(0, 24) || "Player";
}

function cleanColor(value) {
  const color = String(value || "#47c7a4");
  return /^#[0-9a-f]{6}$/i.test(color) ? color : "#47c7a4";
}

function finiteCoordinate(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(-100000, Math.min(100000, number)) : 0;
}

function finiteAxis(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(-1, Math.min(1, number)) : 0;
}

export class PlumeRoom extends Room {
  static serverConfig = {
    authoritative: false,
    moveSpeed: 220,
    simulationRate: 20,
    worldLimit: 100000
  };

  static configureServer(raw = {}) {
    const source = raw && typeof raw === "object" ? raw : {};
    this.serverConfig = {
      authoritative: source.authoritative === true,
      moveSpeed: Math.max(10, Math.min(2000, Number(source.moveSpeed) || 220)),
      simulationRate: Math.max(5, Math.min(60, Math.round(Number(source.simulationRate) || 20))),
      worldLimit: Math.max(100, Math.min(1000000, Number(source.worldLimit) || 100000))
    };
    return { ...this.serverConfig };
  }

  maxClients = 16;
  state = new RoomState();

  onCreate() {
    const config = this.constructor.serverConfig || PlumeRoom.serverConfig;
    this.authoritative = config.authoritative === true;
    this.moveSpeed = config.moveSpeed;
    this.simulationRate = config.simulationRate;
    this.worldLimit = config.worldLimit;
    this.state.authoritative = this.authoritative;
    this.inputs = new Map();
    this.lastInputSequence = new Map();
    this.inputUpdatedAt = new Map();
    if (this.authoritative && typeof this.setSimulationInterval === "function") {
      const interval = 1000 / this.simulationRate;
      this.setSimulationInterval(deltaMs => this.simulateAuthoritative(deltaMs), interval);
    }
  }

  simulateAuthoritative(deltaMs) {
    if (!this.authoritative) return;
    const delta = Math.max(0, Math.min(0.1, Number(deltaMs) / 1000 || 0));
    for (const [sessionId, player] of this.state.players.entries()) {
      const updatedAt = this.inputUpdatedAt.get(sessionId) || 0;
      const input = Date.now() - updatedAt <= 750 ? (this.inputs.get(sessionId) || { x: 0, y: 0 }) : { x: 0, y: 0 };
      player.vx = input.x * this.moveSpeed;
      player.vy = input.y * this.moveSpeed;
      player.x = Math.max(-this.worldLimit, Math.min(this.worldLimit, player.x + player.vx * delta));
      player.y = Math.max(-this.worldLimit, Math.min(this.worldLimit, player.y + player.vy * delta));
    }
  }

  messages = {
    move: (client, payload) => {
      if (this.authoritative) return;
      const player = this.state.players.get(client.sessionId);
      if (!player || !payload || typeof payload !== "object") return;
      player.x = finiteCoordinate(payload.x);
      player.y = finiteCoordinate(payload.y);
    },

    input: (client, payload) => {
      if (!this.authoritative) return;
      if (!payload || typeof payload !== "object") return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const sequence = Number(payload.sequence);
      if (!Number.isSafeInteger(sequence) || sequence < 0) return;
      const previous = this.lastInputSequence.get(client.sessionId) ?? -1;
      if (sequence <= previous || sequence - previous > 100000) return;
      let x = finiteAxis(payload.x), y = finiteAxis(payload.y);
      const magnitude = Math.hypot(x, y);
      if (magnitude > 1) { x /= magnitude; y /= magnitude; }
      this.lastInputSequence.set(client.sessionId, sequence);
      this.inputs.set(client.sessionId, { x, y });
      this.inputUpdatedAt.set(client.sessionId, Date.now());
    },

    "plume:event": (client, payload) => {
      if (!payload || typeof payload.name !== "string") return;
      const name = payload.name.trim();
      if (!/^[a-zA-Z0-9_.:-]{1,64}$/.test(name)) return;
      let bytes = 0;
      try { bytes = JSON.stringify(payload.data === undefined ? null : payload.data).length; } catch (_) { return; }
      if (bytes > 8192) return;
      this.broadcast("plume:event", {
        name,
        data: payload.data === undefined ? null : payload.data,
        from: client.sessionId
      });
    }
  };

  onJoin(client, options = {}) {
    const player = new Player();
    player.name = cleanName(options.name);
    player.color = cleanColor(options.color);
    player.x = Math.max(-this.worldLimit, Math.min(this.worldLimit, finiteCoordinate(options.x)));
    player.y = Math.max(-this.worldLimit, Math.min(this.worldLimit, finiteCoordinate(options.y)));
    player.vx = 0;
    player.vy = 0;
    this.state.players.set(client.sessionId, player);
    if (this.authoritative) {
      this.inputs.set(client.sessionId, { x: 0, y: 0 });
      this.lastInputSequence.set(client.sessionId, -1);
      this.inputUpdatedAt.set(client.sessionId, Date.now());
    }
  }

  onLeave(client) {
    this.state.players.delete(client.sessionId);
    this.inputs?.delete(client.sessionId);
    this.lastInputSequence?.delete(client.sessionId);
    this.inputUpdatedAt?.delete(client.sessionId);
  }
}

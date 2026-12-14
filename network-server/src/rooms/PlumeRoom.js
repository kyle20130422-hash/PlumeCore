import { Room } from "colyseus";
import { schema, t } from "@colyseus/schema";

const Player = schema({
  name: t.string(),
  x: t.number(),
  y: t.number(),
  color: t.string()
}, "PlumePlayer");

const RoomState = schema({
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

export class PlumeRoom extends Room {
  maxClients = 16;
  state = new RoomState();

  messages = {
    move: (client, payload) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !payload || typeof payload !== "object") return;
      player.x = finiteCoordinate(payload.x);
      player.y = finiteCoordinate(payload.y);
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
    player.x = 0;
    player.y = 0;
    this.state.players.set(client.sessionId, player);
  }

  onLeave(client) {
    this.state.players.delete(client.sessionId);
  }
}

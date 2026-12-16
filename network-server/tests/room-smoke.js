import assert from "node:assert/strict";
import { PlumeRoom } from "../src/rooms/PlumeRoom.js";

const room = new PlumeRoom();
assert.equal(room.maxClients, 16);
assert.equal(room.state.players.size, 0);

const client = { sessionId: "session-a" };
room.onJoin(client, { name: "  <Player One>  ", color: "red" });
assert.equal(room.state.players.size, 1);
const player = room.state.players.get("session-a");
assert.ok(player);
assert.equal(player.name, "Player One");
assert.equal(player.color, "#47c7a4");
assert.equal(player.x, 0);
assert.equal(player.y, 0);

room.messages.move(client, { x: 24.5, y: -80 });
assert.equal(player.x, 24.5);
assert.equal(player.y, -80);
room.messages.move(client, { x: "not-a-number", y: 500000 });
assert.equal(player.x, 0);
assert.equal(player.y, 100000);

const broadcasts = [];
room.broadcast = (type, payload) => broadcasts.push({ type, payload });
room.messages["plume:event"](client, { name: "door.open", data: { id: "gate-1" } });
assert.equal(broadcasts.length, 1);
assert.equal(broadcasts[0].type, "plume:event");
assert.equal(broadcasts[0].payload.name, "door.open");
assert.equal(broadcasts[0].payload.data.id, "gate-1");
assert.equal(broadcasts[0].payload.from, "session-a");

room.messages["plume:event"](client, { name: "bad name", data: {} });
room.messages["plume:event"](client, { name: "large", data: "x".repeat(9000) });
assert.equal(broadcasts.length, 1, "invalid and oversized events must not be broadcast");

room.onLeave(client);
assert.equal(room.state.players.size, 0);
console.log("PASS: Colyseus room state, join/leave, bounded position validation and event filtering.");


// Optional server-authoritative input mode: clients send normalized input axes, not coordinates.
PlumeRoom.configureServer({ authoritative: true, moveSpeed: 220, simulationRate: 20, worldLimit: 5000 });
const authoritativeRoom = new PlumeRoom();
let simulationInterval = null;
authoritativeRoom.setSimulationInterval = callback => { simulationInterval = callback; };
authoritativeRoom.onCreate();
assert.equal(authoritativeRoom.state.authoritative, true);
assert.equal(typeof simulationInterval, 'function');
const authorityMessages = [];
const authorityClient = {
  sessionId: 'session-authority',
  send(type, payload) { authorityMessages.push({ type, payload }); }
};
authoritativeRoom.onJoin(authorityClient, { name: 'Authority Player', x: 10, y: 20 });
const authorityPlayer = authoritativeRoom.state.players.get('session-authority');
assert.equal(authorityPlayer.x, 0, 'authoritative player spawn position must be server-owned');
assert.equal(authorityPlayer.y, 0, 'authoritative player spawn position must be server-owned');
assert.equal(authorityMessages.length, 0, 'authority mode is advertised through synchronized room state');
assert.equal(authoritativeRoom.state.authoritative, true);
authoritativeRoom.messages.move(authorityClient, { x: 900, y: 800 });
assert.equal(authorityPlayer.x, 10, 'authoritative mode must ignore client-reported coordinates');
assert.equal(authorityPlayer.y, 20);

authoritativeRoom.messages.input(authorityClient, { sequence: 1, x: 1, y: 0 });
simulationInterval(50);
assert.equal(authorityPlayer.x, 11, 'server integrates input using server-owned speed and time');
assert.equal(authorityPlayer.y, 20);
assert.equal(authorityPlayer.vx, 220);
assert.equal(authorityPlayer.vy, 0);
authoritativeRoom.messages.input(authorityClient, { sequence: 1, x: -1, y: 0 });
simulationInterval(50);
assert.equal(authorityPlayer.x, 22, 'replayed input sequence must be ignored');
authoritativeRoom.messages.input(authorityClient, { sequence: 2, x: 1, y: 1 });
simulationInterval(50);
assert.ok(Math.abs(authorityPlayer.x - 29.7781745931) < 1e-6, 'diagonal input must be normalized');
assert.ok(Math.abs(authorityPlayer.y - 7.7781745931) < 1e-6, 'diagonal input must be normalized');
assert.ok(authorityPlayer.x <= 5000 && authorityPlayer.y <= 5000, 'server must enforce configured world bounds');
authoritativeRoom.inputUpdatedAt.set('session-authority', Date.now() - 1000);
const beforeTimeout = authorityPlayer.x;
simulationInterval(50);
assert.equal(authorityPlayer.x, beforeTimeout, 'stale input must time out to zero movement');
assert.equal(authorityPlayer.vx, 0);
assert.equal(authorityPlayer.vy, 0);

authoritativeRoom.onLeave(authorityClient);
assert.equal(authoritativeRoom.inputs.has('session-authority'), false);
assert.equal(authoritativeRoom.lastInputSequence.has('session-authority'), false);
PlumeRoom.configureServer({ authoritative: false });

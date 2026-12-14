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

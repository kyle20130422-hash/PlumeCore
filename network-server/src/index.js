import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { defineServer, defineRoom } from "colyseus";
import { PlumeRoom } from "./rooms/PlumeRoom.js";

const here = dirname(fileURLToPath(import.meta.url));
const configPath = resolve(here, "../server.config.json");
let fileConfig = {};
try {
  fileConfig = JSON.parse(readFileSync(configPath, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw new Error("Unable to read network-server/server.config.json: " + error.message);
}

const port = Number(process.env.PORT || fileConfig.port || 2567);
const roomType = String(process.env.PLUME_ROOM_TYPE || fileConfig.roomType || "plume_room").trim();
const authoritative = String(process.env.PLUME_AUTHORITATIVE ?? fileConfig.authoritative ?? false).toLowerCase() === "true" || String(process.env.PLUME_AUTHORITATIVE ?? "").trim() === "1";
PlumeRoom.configureServer({
  authoritative,
  moveSpeed: process.env.PLUME_MOVE_SPEED || fileConfig.moveSpeed,
  simulationRate: process.env.PLUME_SIMULATION_RATE || fileConfig.simulationRate,
  worldLimit: process.env.PLUME_WORLD_LIMIT || fileConfig.worldLimit
});
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be an integer from 1 to 65535.");
if (!/^[a-zA-Z0-9_-]{1,48}$/.test(roomType)) throw new Error("roomType must use 1-48 letters, numbers, underscores or hyphens.");

const server = defineServer({
  rooms: {
    [roomType]: defineRoom(PlumeRoom)
  }
});

server.listen(port);
console.log("PlumeCore Colyseus server listening on port " + port + " (room type: " + roomType + ")");

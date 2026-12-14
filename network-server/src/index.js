import { defineServer, defineRoom } from "colyseus";
import { PlumeRoom } from "./rooms/PlumeRoom.js";

const server = defineServer({
  rooms: {
    plume_room: defineRoom(PlumeRoom)
  }
});

const port = Number(process.env.PORT || 2567);
server.listen(port);
console.log("PlumeCore Colyseus server listening on port " + port);

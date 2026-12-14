import { defineConfig } from "vite";
import { attachRooms } from "./server/rooms.js";
function rooms({ httpServer }) {
  if (httpServer) attachRooms(httpServer);
}
export default defineConfig({
  plugins: [
    { name: "outbreak", configureServer: rooms, configurePreviewServer: rooms },
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("/three/build/three.core")) return "three-core";
          if (id.includes("/three/")) return "three-render";
          if (id.includes("/node_modules/")) return "ui";
        },
      },
    },
  },
});

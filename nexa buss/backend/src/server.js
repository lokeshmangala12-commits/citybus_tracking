import http from 'node:http';
import { config } from './config/env.js';
import { initFirebase } from './config/firebase.js';
import { createApp } from './app.js';
import {
  initWebSocketServer,
  startStaleLocationDetector,
  stopStaleLocationDetector,
} from './services/wsService.js';
import { createTransitProvider } from './providers/transitProvider.js';

initFirebase();

const transitProvider = createTransitProvider();
const app = createApp({ transitProvider });
const server = http.createServer(app);

initWebSocketServer(server, {
  getProvider: () => app.get('transitProvider'),
});
transitProvider.start(2500);
startStaleLocationDetector({
  getProvider: () => app.get('transitProvider'),
});

server.listen(config.port, () => {
  console.log(`NexaBus backend listening on http://localhost:${config.port}`);
  console.log(`WebSocket live stream path: ${config.wsPath}`);
  console.log(`Transit Data Mode: ${transitProvider.mode} (simulated=${transitProvider.isSimulated})`);
});

process.on('SIGTERM', () => {
  stopStaleLocationDetector();
  app.get('transitProvider')?.stop();
  server.close(() => process.exit(0));
});

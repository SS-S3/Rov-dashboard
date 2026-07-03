import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import { TelemetryService } from '../services/telemetry_service.js';
import { RCService } from '../services/rc_service.js';
import { StatusService } from '../services/status_service.js';

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

app.use(cors());
app.use(express.json());

// Initialize services
const statusService = new StatusService();
const telemetryService = new TelemetryService(statusService);
const rcService = new RCService(statusService);

// Start all background services
telemetryService.start();
rcService.start();

// Bridge WebSocket - handles both telemetry (via iframe) and RC input
wss.on('connection', (ws) => {
  rcService.onClientConnected();
  statusService.publish('rc', 'gamepad_waiting');
  
  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data);
      
      if (msg.type === 'rc_input') {
        rcService.onInput(msg.axes, msg.buttons);
      } else if (msg.type === 'arm') {
        rcService.setArmed(msg.value);
      }
    } catch (e) {
      console.error('Invalid message:', e);
    }
  });

  ws.on('close', () => {
    rcService.onClientDisconnected();
  });
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', services: statusService.getState() });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
// Telemetry Service - MAVLink WebSocket subscriber
import { WebSocket } from 'ws';

const MAVLINK_WS_URL = process.env.MAVLINK_WS_URL || 'ws://192.168.2.2/mavlink2rest/ws/mavlink';

export class TelemetryService {
  constructor(statusService) {
    this.statusService = statusService;
    this.ws = null;
    this.connected = false;
    this.reconnectDelay = 1000;
  }

  start() {
    this.connect();
  }

  connect() {
    this.ws = new WebSocket(MAVLINK_WS_URL);

    this.ws.on('open', () => {
      this.connected = true;
      this.reconnectDelay = 1000;
      this.statusService.publish('telemetry', 'active');
      console.log('Telemetry: Connected to MAVLink');
    });

    this.ws.on('message', (data) => {
      try {
        const parsed = JSON.parse(data);
        this.handleMavMessage(parsed);
      } catch (e) {
        console.error('Telemetry: Parse error', e);
      }
    });

    this.ws.on('close', () => {
      this.connected = false;
      this.statusService.publish('telemetry', 'idle');
      console.log('Telemetry: Disconnected, reconnecting...');
      
      setTimeout(() => {
        this.reconnectDelay = Math.min(8000, this.reconnectDelay * 1.5);
        this.connect();
      }, this.reconnectDelay);
    });

    this.ws.on('error', (err) => {
      console.error('Telemetry: WebSocket error', err.message);
    });
  }

  handleMavMessage(parsed) {
    // Forward telemetry data to frontend via main WebSocket
    // This can be extended to decode specific MAVLink messages
  }

  stop() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
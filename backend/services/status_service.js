// Status Service - Pub/sub for aggregated connection state
export class StatusService {
  constructor() {
    this.state = {
      video: 'idle',
      telemetry: 'idle',
      rc: 'idle'
    };
    this.subscribers = new Set();
  }

  publish(channel, value) {
    this.state[channel] = value;
    const payload = JSON.stringify(this.state);
    for (const ws of this.subscribers) {
      if (ws.readyState === 1) { // WebSocket.OPEN
        ws.send(payload);
      }
    }
  }

  subscribe(ws) {
    this.subscribers.add(ws);
    // Send current state immediately
    ws.send(JSON.stringify(this.state));
  }

  unsubscribe(ws) {
    this.subscribers.delete(ws);
  }

  getState() {
    return { ...this.state };
  }
}
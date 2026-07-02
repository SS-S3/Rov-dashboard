// RC Service - State machine for RC control
const RC_STATE = {
  IDLE: 'idle',
  GAMEPAD_WAITING: 'gamepad_waiting',
  ACTIVE: 'active',
  STALE: 'stale',
  VEHICLE_UNREACHABLE: 'vehicle_unreachable'
};

const STALE_TIMEOUT_MS = 500;
const CONTROL_LOOP_HZ = 20;

export class RCService {
  constructor(statusService) {
    this.statusService = statusService;
    this.state = RC_STATE.IDLE;
    this.lastInputTs = 0;
    this.lastAxes = { x: 0, y: 0, z: 500, r: 0 };
    this.lastButtons = 0;
    this.armed = false;
    this.mavlinkClient = null;
    this.loopInterval = null;
    this.clientConnected = false;
  }

  start() {
    // Supervisor loop runs continuously - sends heartbeat + neutral input when idle
    this.loopInterval = setInterval(() => this.supervisorLoop(), 1000 / CONTROL_LOOP_HZ);
  }

  stop() {
    if (this.loopInterval) {
      clearInterval(this.loopInterval);
      this.loopInterval = null;
    }
  }

  supervisorLoop() {
    const now = Date.now();
    
    // Check for staleness
    if (now - this.lastInputTs > STALE_TIMEOUT_MS && this.state === RC_STATE.ACTIVE) {
      this.setState(RC_STATE.STALE);
      this.lastAxes = { x: 0, y: 0, z: 500, r: 0 };
    }

    // Send control command (would connect to mavlink2rest in production)
    this.sendManualControl(this.lastAxes, this.lastButtons);
  }

  async sendManualControl(axes, buttons) {
    // In production: send to mavlink2rest HTTP endpoint
    // For now, simulate vehicle connectivity
    const vehicleReachable = true; // Would check actual mavlink2rest connection
    
    if (!vehicleReachable && this.state !== RC_STATE.VEHICLE_UNREACHABLE) {
      this.setState(RC_STATE.VEHICLE_UNREACHABLE);
    } else if (vehicleReachable && this.state === RC_STATE.VEHICLE_UNREACHABLE) {
      this.setState(RC_STATE.STALE);
    }
  }

  onInput(axes, buttons) {
    this.lastAxes = axes;
    this.lastButtons = buttons;
    this.lastInputTs = Date.now();
    
    if (this.state === RC_STATE.STALE || this.state === RC_STATE.GAMEPAD_WAITING) {
      this.setState(RC_STATE.ACTIVE);
    }
  }

  onClientConnected() {
    this.clientConnected = true;
    if (this.state === RC_STATE.IDLE) {
      this.setState(RC_STATE.GAMEPAD_WAITING);
    }
  }

  onClientDisconnected() {
    this.clientConnected = false;
    this.lastAxes = { x: 0, y: 0, z: 500, r: 0 };
    this.setState(RC_STATE.IDLE);
  }

  async setArmed(value) {
    this.armed = value;
    // Send MAVLink command to arm/disarm vehicle
  }

  setState(newState) {
    if (newState !== this.state) {
      this.state = newState;
      this.statusService.publish('rc', newState);
    }
  }
}
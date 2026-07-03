// RC Service - State machine for RC control
import axios from 'axios';

const RC_STATE = {
  IDLE: 'idle',
  GAMEPAD_WAITING: 'gamepad_waiting',
  ACTIVE: 'active',
  STALE: 'stale',
  VEHICLE_UNREACHABLE: 'vehicle_unreachable'
};

const STALE_TIMEOUT_MS = 500;
const CONTROL_LOOP_HZ = 20;
const MAVLINK2REST_URL = process.env.MAVLINK2REST_URL || 'http://192.168.2.2:6040';
const SYSTEM_ID = 1;
const COMPONENT_ID = 1;

// Initialize axios for mavlink2rest
const mavClient = axios.create({
  baseURL: MAVLINK2REST_URL,
  timeout: 500,
  headers: { 'Content-Type': 'application/json' }
});

export class RCService {
  constructor(statusService) {
    this.statusService = statusService;
    this.state = RC_STATE.IDLE;
    this.lastInputTs = 0;
    this.lastAxes = { x: 0, y: 0, z: 500, r: 0 };
    this.lastButtons = 0;
    this.armed = false;
    this.vehicleReachable = false;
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
    
    // Check for staleness - no input for > 500ms
    if (now - this.lastInputTs > STALE_TIMEOUT_MS && this.state === RC_STATE.ACTIVE) {
      this.setState(RC_STATE.STALE);
      this.lastAxes = { x: 0, y: 0, z: 500, r: 0 };
    }

    // Send control command to vehicle
    this.sendManualControl(this.lastAxes, this.lastButtons);
  }

  async sendManualControl(axes, buttons) {
    try {
      // MAVLink MANUAL_CONTROL message
      // x, y, r: -1000 to 1000 (roll, pitch, yaw)
      // z: 0 to 1000 (throttle, 500 = center)
      const x = Math.round(axes.x * 1000);
      const y = Math.round(axes.y * 1000);
      const r = Math.round(axes.r * 1000);
      const z = Math.round(axes.z); // Already 0-1000 from gamepad

      const mavlinkMsg = {
        header: {
          system_id: SYSTEM_ID,
          component_id: COMPONENT_ID,
          sequence: 0
        },
        message: {
          type: 'MANUAL_CONTROL',
          target_system: 1,
          x: x,
          y: y,
          z: z,
          r: r,
          buttons: buttons
        }
      };

      await mavClient.post('/mavlink2rest/v1/mavlink', mavlinkMsg);
      
      this.vehicleReachable = true;
      
      // Update state based on vehicle reachability
      if (this.state === RC_STATE.VEHICLE_UNREACHABLE) {
        this.setState(RC_STATE.STALE);
      }
      
      return true;
    } catch (error) {
      this.vehicleReachable = false;
      
      if (this.state !== RC_STATE.VEHICLE_UNREACHABLE && this.state !== RC_STATE.IDLE) {
        this.setState(RC_STATE.VEHICLE_UNREACHABLE);
      }
      return false;
    }
  }

  // Arm/Disarm the vehicle using MAVLink COMMAND_LONG
  async setArmed(value) {
    try {
      const command = value ? 400 : 400; // MAV_CMD_COMPONENT_ARM_DISARM
      
      const mavlinkMsg = {
        header: {
          system_id: SYSTEM_ID,
          component_id: COMPONENT_ID,
          sequence: 0
        },
        message: {
          type: 'COMMAND_LONG',
          target_system: 1,
          target_component: 1,
          command: command,
          confirmation: 0,
          param1: value ? 1 : 0,  // arm=1, disarm=0
          param2: 0,
          param3: 0,
          param4: 0,
          param5: 0,
          param6: 0,
          param7: 0
        }
      };

      await mavClient.post('/mavlink2rest/v1/mavlink', mavlinkMsg);
      this.armed = value;
      return true;
    } catch (error) {
      console.error('Failed to set armed state:', error.message);
      return false;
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
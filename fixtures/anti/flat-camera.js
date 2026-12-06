import * as base from '../demo/choreography.demo.js';

export const META = base.META;
export const PALETTE = base.PALETTE;
export const EXPLORER_FILES = base.EXPLORER_FILES;
export const TERMINAL_LOGS = base.TERMINAL_LOGS;
export const ERROR_GLITCH_WINDOWS = base.ERROR_GLITCH_WINDOWS;
export const RACK_FOCUS_WINDOWS = base.RACK_FOCUS_WINDOWS;
export const LINES = base.LINES;
export const CAMERA_SHOTS = base.CAMERA_SHOTS.map((s) => ({
  ...s,
  dist: 240,
  yaw: 0.30,
  pitch: 0.00,
  roll: 0.00,
  panBiasX: 18,
}));
export const IMPACT_TIMES = base.IMPACT_TIMES.map((imp) => ({ ...imp, s: 1.20 }));

import * as base from '../demo/choreography.demo.js';

export const META = base.META;
export const PALETTE = base.PALETTE;
export const EXPLORER_FILES = base.EXPLORER_FILES;
export const TERMINAL_LOGS = base.TERMINAL_LOGS;
export const IMPACT_TIMES = base.IMPACT_TIMES;
export const ERROR_GLITCH_WINDOWS = base.ERROR_GLITCH_WINDOWS;
export const RACK_FOCUS_WINDOWS = base.RACK_FOCUS_WINDOWS;
export const CAMERA_SHOTS = base.CAMERA_SHOTS;
export const LINES = base.LINES.map((line) => ({
  ...line,
  tokens: (line.tokens || []).map((tk) => ({
    ...tk,
    text: /[a-z]/i.test(tk.text || '') ? 'banana' : tk.text,
  })),
}));

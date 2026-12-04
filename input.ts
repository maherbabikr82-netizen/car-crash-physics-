export interface TouchInput {
  steer: number;
  throttle: number;
  brake: number;
  handbrake: number;
}
/** Shared mutable touch input written by React controls, read by the game loop. */
export const sharedTouch: TouchInput = { steer: 0, throttle: 0, brake: 0, handbrake: 0 };

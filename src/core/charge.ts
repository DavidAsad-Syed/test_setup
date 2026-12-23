import type { PlayerInput } from './input';
import { CHARGE, POWER } from './tuning';

/** The power that a side gathers for its next stroke: `level` goes from 0 to 1. */
export type Charge = Readonly<{
  level: number;
  /** Seconds since it last grew. */
  idle: number;
}>;

export const NO_CHARGE: Charge = { level: 0, idle: 0 };

/** The charge after `dt` seconds: once it stops growing, it is kept for a while, then lost. */
export function nextCharge(charge: Charge, asked: PlayerInput['charge'], dt: number): Charge {
  if (asked === 'fill') return { level: Math.min(charge.level + dt / CHARGE.time, 1), idle: 0 };
  const idle = charge.idle + dt;
  if (asked === 'empty' || charge.level === 0 || idle > CHARGE.kept) return NO_CHARGE;
  return { ...charge, idle };
}

/** The power, on the scale of `POWER`, of a stroke played with this charge. */
export function powerOf({ level }: Charge): number {
  const { neutral, safe, full } = POWER;
  if (level <= CHARGE.safe) return neutral + (safe - neutral) * (level / CHARGE.safe);
  return safe + (full - safe) * ((level - CHARGE.safe) / (1 - CHARGE.safe));
}

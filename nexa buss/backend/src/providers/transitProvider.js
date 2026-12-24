import { config } from '../config/env.js';
import { DemoTransitProvider } from './demoProvider.js';
import { GtfsTransitProvider } from './gtfsProvider.js';

/**
 * Modular transit data provider factory.
 * Allows seamless swapping between DEMO simulation and authorized BMTC / GTFS-RT feeds.
 * @param {string} [overrideMode]
 */
export function createTransitProvider(overrideMode = null) {
  const mode = (overrideMode || config.transit.mode).toUpperCase();
  if (mode === 'GTFS_RT' || mode === 'BMTC_OFFICIAL') {
    return new GtfsTransitProvider(mode);
  }
  return new DemoTransitProvider();
}

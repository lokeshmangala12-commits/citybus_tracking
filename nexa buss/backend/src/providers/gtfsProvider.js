import { config } from '../config/env.js';

/**
 * Authorized BMTC / GTFS-Realtime Transit Provider Interface.
 * Requires valid official BMTC API credentials or GTFS-RT feed URLs in .env.
 */
export class GtfsTransitProvider {
  constructor(mode = 'GTFS_RT') {
    this.mode = mode;
    this.isSimulated = false;
  }

  isConfigured() {
    if (this.mode === 'BMTC_OFFICIAL') {
      return Boolean(config.transit.bmtcApiBaseUrl && config.transit.bmtcApiKey);
    }
    return Boolean(config.transit.gtfsRtVehicleUrl);
  }

  async getLiveVehicles() {
    if (!this.isConfigured()) {
      throw new Error(
        `Transit provider ${this.mode} is selected, but official feed URL/API key is not configured in environment variables.`
      );
    }
    // Integration hook: fetch GTFS-RT protobuf or official BMTC JSON feed here
    return [];
  }

  start() {
    // Poll authorized GTFS-RT / BMTC feed on interval when configured
  }

  stop() {}
}

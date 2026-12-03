const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Computes great-circle distance between two WGS-84 coordinates in meters.
 */
export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_METERS * c);
}

/**
 * Spatial grid index (~1.1 km per cell at the equator) to avoid O(N^2) pairwise checks.
 * When querying, we inspect the target cell plus its 8 neighbors and filter by exact Haversine radius.
 */
export class SpatialGridIndex<T extends { latitude: number; longitude: number }> {
  private readonly cellSizeDeg: number;
  private readonly buckets = new Map<string, T[]>();

  constructor(cellSizeDeg = 0.01) {
    this.cellSizeDeg = cellSizeDeg;
  }

  private cellKey(latIdx: number, lonIdx: number): string {
    return `${latIdx}:${lonIdx}`;
  }

  private toCell(lat: number, lon: number): [number, number] {
    return [Math.floor(lat / this.cellSizeDeg), Math.floor(lon / this.cellSizeDeg)];
  }

  insert(item: T): void {
    const [latIdx, lonIdx] = this.toCell(item.latitude, item.longitude);
    const key = this.cellKey(latIdx, lonIdx);
    const existing = this.buckets.get(key);
    if (existing) {
      existing.push(item);
    } else {
      this.buckets.set(key, [item]);
    }
  }

  queryRadius(
    latitude: number,
    longitude: number,
    radiusMeters: number
  ): Array<{ item: T; distanceMeters: number }> {
    const [baseLat, baseLon] = this.toCell(latitude, longitude);
    const matches: Array<{ item: T; distanceMeters: number }> = [];

    for (let dLat = -1; dLat <= 1; dLat++) {
      for (let dLon = -1; dLon <= 1; dLon++) {
        const bucket = this.buckets.get(this.cellKey(baseLat + dLat, baseLon + dLon));
        if (!bucket) continue;
        for (const item of bucket) {
          const distanceMeters = haversineMeters(latitude, longitude, item.latitude, item.longitude);
          if (distanceMeters <= radiusMeters) {
            matches.push({ item, distanceMeters });
          }
        }
      }
    }

    return matches.sort((a, b) => a.distanceMeters - b.distanceMeters);
  }
}

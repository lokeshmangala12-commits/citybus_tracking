/**
 * Bus capacity & occupancy classification service.
 * Uses observed occupancy count against vehicle seating/standing capacity.
 */
export function classifyCapacity(occupancyCount = 0, capacity = 45) {
  const safeCapacity = Math.max(1, Number(capacity) || 45);
  const safeOccupancy = Math.max(0, Math.min(safeCapacity, Number(occupancyCount) || 0));
  const ratio = safeOccupancy / safeCapacity;
  const occupancyPercent = Math.round(ratio * 100);
  const availableSeats = Math.max(0, safeCapacity - safeOccupancy);

  if (ratio >= 0.95) {
    return {
      status: 'FULL_BUS',
      label: 'Full bus',
      occupancyCount: safeOccupancy,
      capacity: safeCapacity,
      availableSeats,
      occupancyPercent,
    };
  }
  if (ratio >= 0.75) {
    return {
      status: 'NEARLY_FULL',
      label: 'Nearly full',
      occupancyCount: safeOccupancy,
      capacity: safeCapacity,
      availableSeats,
      occupancyPercent,
    };
  }
  if (ratio >= 0.4) {
    return {
      status: 'MODERATE_OCCUPANCY',
      label: 'Moderate occupancy',
      occupancyCount: safeOccupancy,
      capacity: safeCapacity,
      availableSeats,
      occupancyPercent,
    };
  }
  return {
    status: 'AVAILABLE_SEATS',
    label: 'Available seats',
    occupancyCount: safeOccupancy,
    capacity: safeCapacity,
    availableSeats,
    occupancyPercent,
  };
}

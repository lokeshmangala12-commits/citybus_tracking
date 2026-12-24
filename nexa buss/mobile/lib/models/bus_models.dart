enum GpsStatus { live, delayed, offline }

enum BusOperatingStatus { running, delayed, approaching, outOfService }

GpsStatus parseGpsStatus(String? raw) {
  switch ((raw ?? '').toUpperCase()) {
    case 'LIVE':
      return GpsStatus.live;
    case 'DELAYED':
      return GpsStatus.delayed;
    default:
      return GpsStatus.offline;
  }
}

BusOperatingStatus parseOperatingStatus(String? raw, GpsStatus gpsStatus, int? etaMinutes) {
  switch ((raw ?? '').toUpperCase()) {
    case 'APPROACHING':
      return BusOperatingStatus.approaching;
    case 'RUNNING':
      return BusOperatingStatus.running;
    case 'DELAYED':
      return BusOperatingStatus.delayed;
    case 'OUT_OF_SERVICE':
      return BusOperatingStatus.outOfService;
  }
  if (gpsStatus == GpsStatus.offline) return BusOperatingStatus.outOfService;
  if (etaMinutes != null && etaMinutes <= 5) return BusOperatingStatus.approaching;
  if (gpsStatus == GpsStatus.delayed) return BusOperatingStatus.delayed;
  return BusOperatingStatus.running;
}

class UpcomingStopEta {
  final String stopId;
  final String stopName;
  final int stopOrder;
  final double distanceKm;
  final int etaMinutes;
  final DateTime? estimatedArrivalTime;

  const UpcomingStopEta({
    required this.stopId,
    required this.stopName,
    required this.stopOrder,
    required this.distanceKm,
    required this.etaMinutes,
    this.estimatedArrivalTime,
  });

  factory UpcomingStopEta.fromJson(Map<String, dynamic> json) {
    return UpcomingStopEta(
      stopId: json['stopId']?.toString() ?? '',
      stopName: json['stopName']?.toString() ?? '',
      stopOrder: (json['stopOrder'] as num?)?.toInt() ?? 0,
      distanceKm: (json['distanceKm'] as num?)?.toDouble() ?? 0.0,
      etaMinutes: (json['etaMinutes'] as num?)?.toInt() ?? 1,
      estimatedArrivalTime: json['estimatedArrivalTime'] != null
          ? DateTime.tryParse(json['estimatedArrivalTime'].toString())
          : null,
    );
  }
}

class LiveBus {
  final String busId;
  final String fleetNumber;
  final String registrationNumber;
  final String? routeId;
  final String routeNumber;
  final String routeName;
  final String? originName;
  final String? destinationName;
  final String vehicleType;
  final double latitude;
  final double longitude;
  final double speedKmh;
  final double heading;
  final String? directionLabel;
  final DateTime? gpsTimestamp;
  final GpsStatus status;
  final bool isDemo;
  final String dataSource;
  final String? nextStopName;
  final int? etaMinutes;
  final DateTime? estimatedArrivalTime;
  final double? remainingDistanceKm;
  final double? distanceToNextStopKm;
  final int? remainingStopsCount;
  final int? routeProgressPercent;
  final List<UpcomingStopEta> upcomingStops;
  final bool isPrediction;
  final String? predictionNote;

  const LiveBus({
    required this.busId,
    required this.fleetNumber,
    required this.registrationNumber,
    this.routeId,
    required this.routeNumber,
    required this.routeName,
    this.originName,
    this.destinationName,
    required this.vehicleType,
    required this.latitude,
    required this.longitude,
    required this.speedKmh,
    required this.heading,
    this.directionLabel,
    this.gpsTimestamp,
    required this.status,
    required this.isDemo,
    required this.dataSource,
    this.nextStopName,
    this.etaMinutes,
    this.estimatedArrivalTime,
    this.remainingDistanceKm,
    this.distanceToNextStopKm,
    this.remainingStopsCount,
    this.routeProgressPercent,
    this.upcomingStops = const [],
    this.isPrediction = true,
    this.predictionNote,
  });

  String get busName => vehicleType;

  BusOperatingStatus get operatingStatus =>
      parseOperatingStatus(null, status, etaMinutes);

  LiveBus copyWith({
    GpsStatus? status,
    DateTime? gpsTimestamp,
  }) {
    return LiveBus(
      busId: busId,
      fleetNumber: fleetNumber,
      registrationNumber: registrationNumber,
      routeId: routeId,
      routeNumber: routeNumber,
      routeName: routeName,
      originName: originName,
      destinationName: destinationName,
      vehicleType: vehicleType,
      latitude: latitude,
      longitude: longitude,
      speedKmh: speedKmh,
      heading: heading,
      directionLabel: directionLabel,
      gpsTimestamp: gpsTimestamp ?? this.gpsTimestamp,
      status: status ?? this.status,
      isDemo: isDemo,
      dataSource: dataSource,
      nextStopName: nextStopName,
      etaMinutes: etaMinutes,
      estimatedArrivalTime: estimatedArrivalTime,
      remainingDistanceKm: remainingDistanceKm,
      distanceToNextStopKm: distanceToNextStopKm,
      remainingStopsCount: remainingStopsCount,
      routeProgressPercent: routeProgressPercent,
      upcomingStops: upcomingStops,
      isPrediction: isPrediction,
      predictionNote: predictionNote,
    );
  }

  factory LiveBus.fromJson(Map<String, dynamic> json) {
    final etaObj = json['eta'] as Map<String, dynamic>?;
    final nextStop = (etaObj?['nextStop'] ?? json['nextStop']) as Map<String, dynamic>?;
    final rawUpcoming = (etaObj?['upcomingStops'] ?? json['upcomingStops']) as List?;

    return LiveBus(
      busId: json['busId']?.toString() ?? json['id']?.toString() ?? '',
      fleetNumber: json['fleetNumber']?.toString() ?? json['fleet_number']?.toString() ?? 'Unknown',
      registrationNumber: json['registrationNumber']?.toString() ?? json['registration_number']?.toString() ?? '',
      routeId: json['routeId']?.toString() ?? json['route_id']?.toString(),
      routeNumber: json['routeNumber']?.toString() ?? json['route_number']?.toString() ?? 'N/A',
      routeName: json['routeName']?.toString() ?? json['route_name']?.toString() ?? '',
      originName: json['originName']?.toString() ?? json['origin_name']?.toString(),
      destinationName: json['destinationName']?.toString() ?? json['destination_name']?.toString(),
      vehicleType: json['vehicleType']?.toString() ?? json['vehicle_type']?.toString() ?? 'BMTC',
      latitude: (json['latitude'] as num?)?.toDouble() ?? 12.9716,
      longitude: (json['longitude'] as num?)?.toDouble() ?? 77.5946,
      speedKmh: (json['speedKmh'] as num?)?.toDouble() ?? (json['speed_kmh'] as num?)?.toDouble() ?? 0.0,
      heading: (json['heading'] as num?)?.toDouble() ?? 0.0,
      directionLabel: json['directionLabel']?.toString(),
      gpsTimestamp: json['gpsTimestamp'] != null
          ? DateTime.tryParse(json['gpsTimestamp'].toString())
          : (json['gps_timestamp'] != null ? DateTime.tryParse(json['gps_timestamp'].toString()) : null),
      status: parseGpsStatus(json['status']?.toString()),
      isDemo: json['isDemo'] == true || json['is_demo'] == true,
      dataSource: json['dataSource']?.toString() ?? json['source_type']?.toString() ?? 'DEMO_SIMULATION',
      nextStopName: nextStop?['name']?.toString() ?? json['nextStopName']?.toString(),
      etaMinutes: ((etaObj?['etaMinutes'] ?? json['etaMinutes']) as num?)?.toInt(),
      estimatedArrivalTime: (etaObj?['estimatedArrivalTime'] ?? json['estimatedArrivalTime']) != null
          ? DateTime.tryParse((etaObj?['estimatedArrivalTime'] ?? json['estimatedArrivalTime']).toString())
          : null,
      remainingDistanceKm: ((etaObj?['remainingDistanceKm'] ?? json['remainingDistanceKm']) as num?)?.toDouble(),
      distanceToNextStopKm: ((etaObj?['distanceToNextStopKm'] ?? json['distanceToNextStopKm']) as num?)?.toDouble(),
      remainingStopsCount: ((etaObj?['remainingStopsCount'] ?? json['remainingStopsCount']) as num?)?.toInt(),
      routeProgressPercent: ((etaObj?['routeProgressPercent'] ?? json['routeProgressPercent']) as num?)?.toInt(),
      upcomingStops: rawUpcoming
              ?.map((e) => UpcomingStopEta.fromJson(e as Map<String, dynamic>))
              .toList() ??
          const [],
      isPrediction: (etaObj?['isPrediction'] ?? json['isPrediction']) ?? true,
      predictionNote: (etaObj?['predictionNote'] ?? json['predictionNote'])?.toString(),
    );
  }
}

class BusRouteModel {
  final String id;
  final String routeNumber;
  final String routeName;
  final String originName;
  final String destinationName;
  final String serviceType;
  final double? totalDistanceKm;
  final int? estimatedDurationMin;
  final bool isDemo;

  const BusRouteModel({
    required this.id,
    required this.routeNumber,
    required this.routeName,
    required this.originName,
    required this.destinationName,
    required this.serviceType,
    this.totalDistanceKm,
    this.estimatedDurationMin,
    this.isDemo = true,
  });

  factory BusRouteModel.fromJson(Map<String, dynamic> json) {
    return BusRouteModel(
      id: json['id']?.toString() ?? '',
      routeNumber: json['route_number']?.toString() ?? '',
      routeName: json['route_name']?.toString() ?? '',
      originName: json['origin_name']?.toString() ?? '',
      destinationName: json['destination_name']?.toString() ?? '',
      serviceType: json['service_type']?.toString() ?? 'Ordinary',
      totalDistanceKm: double.tryParse(json['total_distance_km']?.toString() ?? ''),
      estimatedDurationMin: (json['estimated_duration_min'] as num?)?.toInt(),
      isDemo: json['is_demo'] == true,
    );
  }
}

class RouteStopModel {
  final String id;
  final String? stopCode;
  final String stopName;
  final int stopOrder;
  final double latitude;
  final double longitude;
  final double distanceFromStartKm;
  final bool isMajorHub;

  const RouteStopModel({
    required this.id,
    this.stopCode,
    required this.stopName,
    required this.stopOrder,
    required this.latitude,
    required this.longitude,
    required this.distanceFromStartKm,
    this.isMajorHub = false,
  });

  factory RouteStopModel.fromJson(Map<String, dynamic> json) {
    return RouteStopModel(
      id: json['id']?.toString() ?? '',
      stopCode: json['stop_code']?.toString(),
      stopName: json['stop_name']?.toString() ?? '',
      stopOrder: (json['stop_order'] as num?)?.toInt() ?? 0,
      latitude: (json['lat'] as num?)?.toDouble() ?? 12.9716,
      longitude: (json['lon'] as num?)?.toDouble() ?? 77.5946,
      distanceFromStartKm: double.tryParse(json['distance_from_start_km']?.toString() ?? '0') ?? 0,
      isMajorHub: json['is_major_hub'] == true,
    );
  }
}

class StopArrival {
  final String busId;
  final String busNumber;
  final String routeNumber;
  final String routeDestination;
  final int? expectedMinutes;
  final String? scheduledTime;
  final int delayMinutes;
  final BusOperatingStatus operatingStatus;
  final bool isPrediction;
  final DateTime? lastDataUpdate;

  const StopArrival({
    required this.busId,
    required this.busNumber,
    required this.routeNumber,
    required this.routeDestination,
    this.expectedMinutes,
    this.scheduledTime,
    this.delayMinutes = 0,
    required this.operatingStatus,
    this.isPrediction = true,
    this.lastDataUpdate,
  });

  factory StopArrival.fromJson(Map<String, dynamic> json) {
    final gpsStatus = parseGpsStatus(json['gpsStatus']?.toString());
    final expMin = (json['expectedMinutes'] as num?)?.toInt();
    return StopArrival(
      busId: json['busId']?.toString() ?? '',
      busNumber: json['busNumber']?.toString() ?? '',
      routeNumber: json['routeNumber']?.toString() ?? '',
      routeDestination: json['routeDestination']?.toString() ?? '',
      expectedMinutes: expMin,
      scheduledTime: json['scheduledTime']?.toString(),
      delayMinutes: (json['delayMinutes'] as num?)?.toInt() ?? 0,
      operatingStatus: parseOperatingStatus(json['operatingStatus']?.toString(), gpsStatus, expMin),
      isPrediction: json['isPrediction'] ?? true,
      lastDataUpdate: json['lastDataUpdate'] != null ? DateTime.tryParse(json['lastDataUpdate'].toString()) : null,
    );
  }
}

class JourneyLeg {
  final String mode; // BUS | METRO
  final String routeNumber;
  final String fromStop;
  final String toStop;
  final int stopsCount;

  const JourneyLeg({
    required this.mode,
    required this.routeNumber,
    required this.fromStop,
    required this.toStop,
    required this.stopsCount,
  });

  factory JourneyLeg.fromJson(Map<String, dynamic> json) {
    return JourneyLeg(
      mode: json['mode']?.toString() ?? 'BUS',
      routeNumber: json['routeNumber']?.toString() ?? '',
      fromStop: json['fromStop']?.toString() ?? '',
      toStop: json['toStop']?.toString() ?? '',
      stopsCount: (json['stopsCount'] as num?)?.toInt() ?? 1,
    );
  }
}

class JourneyOption {
  final String type; // DIRECT | TRANSFER | BUS_METRO
  final String label;
  final double totalDistanceKm;
  final int estimatedDurationMin;
  final int walkingDistanceMeters;
  final int totalStops;
  final int transfers;
  final List<String> transferLocations;
  final List<JourneyLeg> legs;
  final double? fare;
  final String fareNote;

  const JourneyOption({
    required this.type,
    required this.label,
    required this.totalDistanceKm,
    required this.estimatedDurationMin,
    required this.walkingDistanceMeters,
    required this.totalStops,
    required this.transfers,
    required this.transferLocations,
    required this.legs,
    this.fare,
    required this.fareNote,
  });

  factory JourneyOption.fromJson(Map<String, dynamic> json) {
    return JourneyOption(
      type: json['type']?.toString() ?? 'DIRECT',
      label: json['label']?.toString() ?? 'Direct Bus',
      totalDistanceKm: (json['totalDistanceKm'] as num?)?.toDouble() ?? 0.0,
      estimatedDurationMin: (json['estimatedDurationMin'] as num?)?.toInt() ?? 0,
      walkingDistanceMeters: (json['walkingDistanceMeters'] as num?)?.toInt() ?? 0,
      totalStops: (json['totalStops'] as num?)?.toInt() ?? 0,
      transfers: (json['transfers'] as num?)?.toInt() ?? 0,
      transferLocations: List<String>.from(json['transferLocations'] as List? ?? const []),
      legs: ((json['legs'] as List?) ?? const [])
          .map((e) => JourneyLeg.fromJson(e as Map<String, dynamic>))
          .toList(),
      fare: (json['fare'] as num?)?.toDouble(),
      fareNote: json['fareNote']?.toString() ?? 'Fare unavailable without verified tariff data.',
    );
  }
}

class LiveJourneySession {
  final BusRouteModel route;
  final RouteStopModel destinationStop;
  final DateTime startedAt;

  const LiveJourneySession({
    required this.route,
    required this.destinationStop,
    required this.startedAt,
  });
}


class CapacityInfo {
  final String status;
  final String label;
  final int occupancyCount;
  final int capacity;
  final int availableSeats;
  final int occupancyPercent;

  const CapacityInfo({
    required this.status,
    required this.label,
    required this.occupancyCount,
    required this.capacity,
    required this.availableSeats,
    required this.occupancyPercent,
  });

  factory CapacityInfo.fromJson(Map<String, dynamic> json) {
    return CapacityInfo(
      status: json['status']?.toString() ?? 'AVAILABLE_SEATS',
      label: json['label']?.toString() ?? 'Available seats',
      occupancyCount: (json['occupancyCount'] as num?)?.toInt() ?? 0,
      capacity: (json['capacity'] as num?)?.toInt() ?? 45,
      availableSeats: (json['availableSeats'] as num?)?.toInt() ?? 45,
      occupancyPercent: (json['occupancyPercent'] as num?)?.toInt() ?? 0,
    );
  }
}

class DigitalBusPass {
  final String id;
  final String passCode;
  final String passengerId;
  final String passengerName;
  final String passType;
  final String status;
  final String validFrom;
  final String validUntil;
  final int daysRemaining;
  final String qrToken;

  const DigitalBusPass({
    required this.id,
    required this.passCode,
    required this.passengerId,
    required this.passengerName,
    required this.passType,
    required this.status,
    required this.validFrom,
    required this.validUntil,
    required this.daysRemaining,
    required this.qrToken,
  });

  factory DigitalBusPass.fromJson(Map<String, dynamic> json) {
    return DigitalBusPass(
      id: json['id']?.toString() ?? '',
      passCode: json['passCode']?.toString() ?? '',
      passengerId: json['passengerId']?.toString() ?? '',
      passengerName: json['passengerName']?.toString() ?? '',
      passType: json['passType']?.toString() ?? 'MONTHLY_ALL_ROUTES',
      status: json['status']?.toString() ?? 'ACTIVE',
      validFrom: json['validFrom']?.toString() ?? '',
      validUntil: json['validUntil']?.toString() ?? '',
      daysRemaining: (json['daysRemaining'] as num?)?.toInt() ?? 0,
      qrToken: json['qrToken']?.toString() ?? '',
    );
  }
}

class DigitalTicket {
  final String id;
  final String ticketCode;
  final String routeNumber;
  final String fromStopName;
  final String toStopName;
  final num fareInr;
  final String paymentMode;
  final String status;
  final String qrToken;

  const DigitalTicket({
    required this.id,
    required this.ticketCode,
    required this.routeNumber,
    required this.fromStopName,
    required this.toStopName,
    required this.fareInr,
    required this.paymentMode,
    required this.status,
    required this.qrToken,
  });

  factory DigitalTicket.fromJson(Map<String, dynamic> json) {
    return DigitalTicket(
      id: json['id']?.toString() ?? '',
      ticketCode: json['ticket_code']?.toString() ?? json['ticketCode']?.toString() ?? '',
      routeNumber: json['route_number']?.toString() ?? json['routeNumber']?.toString() ?? '',
      fromStopName: json['from_stop_name']?.toString() ?? json['fromStopName']?.toString() ?? '',
      toStopName: json['to_stop_name']?.toString() ?? json['toStopName']?.toString() ?? '',
      fareInr: (json['fare_inr'] as num?) ?? (json['fareInr'] as num?) ?? 0,
      paymentMode: json['payment_mode']?.toString() ?? 'DEMO_PAYMENT',
      status: json['status']?.toString() ?? 'VALID',
      qrToken: json['qrToken']?.toString() ?? '',
    );
  }
}

import 'package:geolocator/geolocator.dart';

class LocationResult {
  final double latitude;
  final double longitude;
  final String label;
  final bool hasPermission;

  const LocationResult({
    required this.latitude,
    required this.longitude,
    required this.label,
    required this.hasPermission,
  });
}

class LocationService {
  /// Default Bengaluru Majestic coordinates used only when location permission is denied.
  static const double defaultLat = 12.9778;
  static const double defaultLng = 77.5713;

  Future<LocationResult> getCurrentLocation() async {
    try {
      final serviceEnabled = await Geolocator.isLocationServiceEnabled();
      if (!serviceEnabled) {
        return const LocationResult(
          latitude: defaultLat,
          longitude: defaultLng,
          label: 'Bengaluru (Location Off)',
          hasPermission: false,
        );
      }

      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }

      if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
        return const LocationResult(
          latitude: defaultLat,
          longitude: defaultLng,
          label: 'Bengaluru (Permission Needed)',
          hasPermission: false,
        );
      }

      final pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.balanced),
      );
      return LocationResult(
        latitude: pos.latitude,
        longitude: pos.longitude,
        label: 'Bengaluru, Karnataka',
        hasPermission: true,
      );
    } catch (_) {
      return const LocationResult(
        latitude: defaultLat,
        longitude: defaultLng,
        label: 'Bengaluru, Karnataka',
        hasPermission: false,
      );
    }
  }
}

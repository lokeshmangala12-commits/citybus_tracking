import 'package:flutter/material.dart';

class NexaBusColors {
  static const Color primaryBlue = Color(0xFF159BEF);
  static const Color secondaryBlue = Color(0xFF4263EB);
  static const Color purple = Color(0xFF5146E5);
  static const Color background = Color(0xFFFFFFFF);
  static const Color surfaceGrey = Color(0xFFF4F6FA);
  static const Color cardBorder = Color(0xFFE2E8F0);
  static const Color textPrimary = Color(0xFF0F172A);
  static const Color textSecondary = Color(0xFF64748B);

  static const Color statusLive = Color(0xFF10B981);
  static const Color statusDelayed = Color(0xFFF59E0B);
  static const Color statusOffline = Color(0xFFEF4444);

  static const LinearGradient brandGradient = LinearGradient(
    colors: [primaryBlue, secondaryBlue, purple],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );
}

class NexaBusTheme {
  static ThemeData get lightTheme {
    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      scaffoldBackgroundColor: NexaBusColors.background,
      colorScheme: ColorScheme.fromSeed(
        seedColor: NexaBusColors.primaryBlue,
        primary: NexaBusColors.primaryBlue,
        secondary: NexaBusColors.secondaryBlue,
        tertiary: NexaBusColors.purple,
        surface: NexaBusColors.background,
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: NexaBusColors.background,
        foregroundColor: NexaBusColors.textPrimary,
        elevation: 0,
        centerTitle: false,
      ),
      cardTheme: CardThemeData(
        color: NexaBusColors.background,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: NexaBusColors.cardBorder),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: NexaBusColors.surfaceGrey,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: BorderSide.none,
        ),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      ),
    );
  }
}

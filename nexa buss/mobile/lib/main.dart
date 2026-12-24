import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'providers/app_state.dart';
import 'screens/login_screen.dart';
import 'screens/main_shell.dart';
import 'screens/splash_screen.dart';
import 'theme/nexabus_theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(
    ChangeNotifierProvider(
      create: (_) => AppState()..initialize(),
      child: const NexaBusApp(),
    ),
  );
}

class NexaBusApp extends StatefulWidget {
  const NexaBusApp({super.key});

  @override
  State<NexaBusApp> createState() => _NexaBusAppState();
}

class _NexaBusAppState extends State<NexaBusApp> {
  bool _showSplash = true;

  @override
  Widget build(BuildContext context) {
    final isAuthenticated = context.select<AppState, bool>((s) => s.isAuthenticated);

    return MaterialApp(
      title: 'NexaBus',
      debugShowCheckedModeBanner: false,
      theme: NexaBusTheme.lightTheme,
      home: _showSplash
          ? SplashScreen(onFinished: () => setState(() => _showSplash = false))
          : (isAuthenticated ? const MainShell() : const LoginScreen()),
    );
  }
}

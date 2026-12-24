import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:nexabus/providers/app_state.dart';
import 'package:nexabus/screens/login_screen.dart';
import 'package:nexabus/screens/main_shell.dart';
import 'package:nexabus/screens/live_journey_screen.dart';
import 'package:nexabus/theme/nexabus_theme.dart';

void main() {
  testWidgets('NexaBus LoginScreen signs into MainShell with Journey Planner & Live Journey', (WidgetTester tester) async {
    final state = AppState();
    await tester.pumpWidget(
      ChangeNotifierProvider.value(
        value: state,
        child: MaterialApp(
          theme: NexaBusTheme.lightTheme,
          home: Consumer<AppState>(
            builder: (_, appState, __) => appState.isAuthenticated ? const MainShell() : const LoginScreen(),
          ),
        ),
      ),
    );

    expect(find.text('Welcome to NexaBus'), findsOneWidget);
    await tester.tap(find.text('Continue to NexaBus'));
    await tester.pumpAndSettle();

    expect(find.text('Journey Planner'), findsOneWidget);
    expect(find.text('Live Journey'), findsOneWidget);
    expect(find.text('Nearby Bus Stops & Arrival Boards'), findsOneWidget);
  });

  testWidgets('LiveJourneyScreen starts and stops a journey session', (WidgetTester tester) async {
    final state = AppState()..signInDemo(name: 'Test', email: 'test@nexabus.local');
    await tester.pumpWidget(
      ChangeNotifierProvider.value(
        value: state,
        child: MaterialApp(theme: NexaBusTheme.lightTheme, home: const LiveJourneyScreen()),
      ),
    );

    expect(find.text('Start Live Journey'), findsOneWidget);
    await tester.tap(find.text('Start Live Journey'));
    await tester.pumpAndSettle();

    expect(find.text('Stop Live Journey Mode'), findsOneWidget);
    await tester.tap(find.text('Stop Live Journey Mode'));
    await tester.pumpAndSettle();

    expect(find.text('Start Live Journey'), findsOneWidget);
  });
}

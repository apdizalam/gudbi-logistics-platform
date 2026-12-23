// Order 69: the full delivery lifecycle from the app, against the real backend and the demo
// data (`pnpm db:demo`). Run on the emulator with the backend on the host:
//
//   flutter test integration_test --dart-define=DEMO_PASSWORD=<from .env.demo>
//
// The customer sends a request, the company assigns it (through the API, as the dashboard
// does), the driver accepts and delivers it in the app, and the customer sees it delivered.
import 'package:dio/dio.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gaarsi/app.dart';
import 'package:gaarsi/core/config/env.dart';
import 'package:integration_test/integration_test.dart';
import 'package:material_ui/material_ui.dart' show AppBar;

const password = String.fromEnvironment('DEMO_PASSWORD');
const customerPhone = '+252639000101'; // Amina Abdillahi Robleh (demo)
const staffPhone =
    '+252639000012'; // Abdirahman Yusuf Elmi, Borama Express (demo)
const driverPhone = '+252639000041'; // Omar Abdi Hassan, Borama Express (demo)
const driverName = 'Omar Abdi Hassan';

Finder key(String k) => find.byKey(Key(k));

/// Pumps until [finder] shows (real network calls take a moment), up to [timeout].
Future<void> waitFor(
  WidgetTester tester,
  Finder finder, {
  Duration timeout = const Duration(seconds: 20),
}) async {
  final end = DateTime.now().add(timeout);
  while (DateTime.now().isBefore(end)) {
    await tester.pump(const Duration(milliseconds: 200));
    if (finder.evaluate().isNotEmpty) return;
  }
  throw TestFailure('Timed out waiting for $finder');
}

Future<void> tapWhenReady(WidgetTester tester, Finder finder) async {
  await waitFor(tester, finder);
  await tester.ensureVisible(finder.first);
  await tester.pump(const Duration(milliseconds: 300));
  await tester.tap(finder.first);
  await tester.pump(const Duration(milliseconds: 300));
}

Future<void> enter(WidgetTester tester, String k, String text) async {
  final field = find.descendant(
    of: key(k),
    matching: find.byType(EditableText),
  );
  await waitFor(tester, field);
  await tester.ensureVisible(field);
  await tester.enterText(field, text);
  await tester.pump();
}

Future<void> signIn(WidgetTester tester, String phone) async {
  await tapWhenReady(tester, key('welcome-login'));
  await enter(tester, 'login-phone', phone);
  await enter(tester, 'login-password', password);
  await tapWhenReady(tester, key('login-submit'));
}

Future<void> signOut(WidgetTester tester) async {
  await tapWhenReady(tester, key('nav-profile'));
  await tapWhenReady(tester, key('profile-logout'));
  await tapWhenReady(tester, key('logout-confirm'));
  await waitFor(tester, key('welcome-login'));
}

/// What the company dashboard does: the staff member assigns the delivery to the driver.
Future<void> assignAsCompany(String trackingCode) async {
  final dio = Dio(BaseOptions(baseUrl: Env.apiBaseUrl));
  final login = await dio.post<Map<String, dynamic>>(
    '/api/v1/auth/login',
    data: {'phone': staffPhone, 'password': password},
  );
  final body = login.data!;
  final token =
      (body['accessToken'] ??
              (body['tokens'] as Map<String, dynamic>?)?['accessToken'])
          as String;
  final auth = Options(headers: {'Authorization': 'Bearer $token'});
  final list = await dio.get<Map<String, dynamic>>(
    '/api/v1/company/deliveries',
    queryParameters: {'q': trackingCode},
    options: auth,
  );
  final id = ((list.data!['data'] as List).single as Map)['id'] as String;
  final eligible = await dio.get<Map<String, dynamic>>(
    '/api/v1/company/deliveries/$id/eligible-drivers',
    options: auth,
  );
  final omar = (eligible.data!['data'] as List)
      .cast<Map<String, dynamic>>()
      .firstWhere((d) => d['fullName'] == driverName);
  await dio.post<Map<String, dynamic>>(
    '/api/v1/company/deliveries/$id/assign',
    data: {'driverId': omar['id']},
    options: auth,
  );
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('a delivery goes from request to delivered', (tester) async {
    expect(
      password,
      isNotEmpty,
      reason: 'pass --dart-define=DEMO_PASSWORD=...',
    );
    await tester.pumpWidget(const ProviderScope(child: GaarsiApp()));

    // 1. Customer: a new request from the saved Home to the saved Work.
    await signIn(tester, customerPhone);
    await tapWhenReady(tester, key('new-delivery'));
    await tapWhenReady(tester, find.text('Borama Express Logistics'));
    await tapWhenReady(tester, key('step-next'));
    await tapWhenReady(tester, key('pickup-saved'));
    await tapWhenReady(tester, find.text('Home'));
    await tapWhenReady(tester, key('dropoff-saved'));
    await tapWhenReady(tester, find.text('Work'));
    await tapWhenReady(tester, key('step-next'));
    await enter(tester, 'recipient-name', 'Ayaan Warsame Nuur');
    await enter(tester, 'recipient-phone', '063 900 0102');
    await enter(tester, 'parcel-description', 'Integration test parcel');
    await tapWhenReady(tester, key('size-small'));
    await tapWhenReady(tester, key('step-next'));
    await waitFor(tester, key('review-fee'));
    await tapWhenReady(tester, key('review-send'));
    await waitFor(tester, key('delivery-detail'));
    await waitFor(tester, key('progress-card'));
    final appBar = tester.widget<Text>(
      find
          .descendant(of: find.byType(AppBar), matching: find.byType(Text))
          .first,
    );
    final code = appBar.data!;
    expect(code, matches(RegExp(r'^[A-Z0-9]{10,16}$')));
    expect(key('action-cancel'), findsOneWidget);

    // 2. Company: assign it to Omar.
    await assignAsCompany(code);

    // 3. Driver: accept, pick up, travel and deliver.
    await tester.pageBack();
    await tester.pump(const Duration(seconds: 1));
    await signOut(tester);
    await signIn(tester, driverPhone);
    await waitFor(tester, find.text(code));
    await tapWhenReady(tester, find.text(code));
    await tapWhenReady(tester, key('action-accept'));
    await tapWhenReady(tester, key('action-picked-up'));
    await tapWhenReady(tester, key('action-in-transit'));
    await tapWhenReady(tester, key('action-delivered'));
    await enter(tester, 'dialog-field', 'Ayaan');
    await tapWhenReady(tester, key('dialog-yes'));
    await waitFor(tester, key('progress-ended'));
    expect(key('action-delivered'), findsNothing);

    // 4. Customer: sees it delivered, with the driver's name.
    await tester.pageBack();
    await tester.pump(const Duration(seconds: 1));
    await signOut(tester);
    await signIn(tester, customerPhone);
    await tapWhenReady(tester, key('nav-deliveries'));
    await tapWhenReady(tester, find.text(code));
    await waitFor(tester, key('progress-ended'));
    expect(find.text(driverName), findsOneWidget);
    expect(key('action-cancel'), findsNothing);
  });
}

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Acceptance (task 48): every key exists in both ARB files, nothing is left empty and both
/// languages use the same placeholders.
void main() {
  Map<String, dynamic> load(String lang) =>
      jsonDecode(File('lib/l10n/app_$lang.arb').readAsStringSync())
          as Map<String, dynamic>;

  Set<String> keys(Map<String, dynamic> arb) =>
      arb.keys.where((k) => !k.startsWith('@')).toSet();

  Set<String> placeholders(String text) =>
      RegExp(r'\{(\w+)\}').allMatches(text).map((m) => m.group(1)!).toSet();

  final en = load('en');
  final so = load('so');

  test('the files declare their locale', () {
    expect(en['@@locale'], 'en');
    expect(so['@@locale'], 'so');
  });

  test('Somali and English have exactly the same keys', () {
    expect(
      keys(so).difference(keys(en)),
      isEmpty,
      reason: 'keys only in Somali',
    );
    expect(
      keys(en).difference(keys(so)),
      isEmpty,
      reason: 'keys only in English',
    );
  });

  test('no translation is empty', () {
    for (final arb in [en, so]) {
      for (final key in keys(arb)) {
        expect((arb[key] as String).trim(), isNotEmpty, reason: key);
      }
    }
  });

  test('both languages use the same placeholders', () {
    for (final key in keys(en)) {
      expect(
        placeholders(so[key] as String),
        placeholders(en[key] as String),
        reason: key,
      );
    }
  });

  test('every English key has a description for translators', () {
    for (final key in keys(en)) {
      final meta = en['@$key'] as Map<String, dynamic>?;
      expect(meta?['description'], isA<String>(), reason: key);
    }
  });

  test('Somali is translated, not copied from English', () {
    // Names that are the same in both languages on purpose.
    const same = {
      'appTitle',
      'languageSomali',
      'languageEnglish',
      'distanceKm', // "{km} km": the unit is the same in Somali.
    };
    final copied = keys(en)
        .where((k) => !same.contains(k) && en[k] == so[k])
        .toList();
    expect(copied, isEmpty);
  });
}

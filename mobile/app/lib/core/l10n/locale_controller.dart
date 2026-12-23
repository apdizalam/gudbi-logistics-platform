import 'dart:ui' show PlatformDispatcher;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'l10n.dart';

/// Where the chosen language is kept (not secret, so plain preferences).
abstract interface class LocaleStore {
  Future<String?> read();
  Future<void> write(String languageCode);
}

class PrefsLocaleStore implements LocaleStore {
  static const _key = 'gaarsi.language';

  @override
  Future<String?> read() async =>
      (await SharedPreferences.getInstance()).getString(_key);

  @override
  Future<void> write(String languageCode) async =>
      (await SharedPreferences.getInstance()).setString(_key, languageCode);
}

final localeStoreProvider = Provider<LocaleStore>((ref) => PrefsLocaleStore());

/// The device language when it is Somali or English, otherwise Somali.
Locale defaultLocale([List<Locale>? deviceLocales]) {
  for (final device in deviceLocales ?? PlatformDispatcher.instance.locales) {
    for (final supported in supportedLocales) {
      if (supported.languageCode == device.languageCode) return supported;
    }
  }
  return supportedLocales.first;
}

/// The app's current language: the saved choice, else [defaultLocale].
class LocaleController extends Notifier<Locale> {
  @override
  Locale build() {
    _restore();
    return defaultLocale();
  }

  Future<void> _restore() async {
    final saved = await ref.read(localeStoreProvider).read();
    final match = supportedLocales.where((l) => l.languageCode == saved);
    if (match.isNotEmpty && ref.mounted) state = match.first;
  }

  Future<void> select(Locale locale) async {
    state = locale;
    await ref.read(localeStoreProvider).write(locale.languageCode);
  }
}

final localeProvider = NotifierProvider<LocaleController, Locale>(
  LocaleController.new,
);

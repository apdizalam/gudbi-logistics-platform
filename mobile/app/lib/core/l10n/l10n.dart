import 'package:material_ui/material_ui.dart';

import '../../l10n/app_localizations.dart';

export '../../l10n/app_localizations.dart';

/// `context.l10n.someKey` for the current language's text.
extension L10nContext on BuildContext {
  AppLocalizations get l10n => AppLocalizations.of(this);
}

/// The app's languages: Somali first (the main market), then English.
const supportedLocales = [Locale('so'), Locale('en')];

/// Flutter ships no Somali text for its own widgets (tooltips, date pickers). For Somali those
/// widgets use English; every GAARSI string still comes from app_so.arb.
final localizationsDelegates = <LocalizationsDelegate<dynamic>>[
  AppLocalizations.delegate,
  for (final delegate in GlobalMaterialLocalizations.delegates)
    _EnglishFallback<dynamic>(delegate),
];

class _EnglishFallback<T> extends LocalizationsDelegate<T> {
  const _EnglishFallback(this._delegate);

  final LocalizationsDelegate<T> _delegate;

  @override
  Type get type => _delegate.type;

  @override
  bool isSupported(Locale locale) =>
      supportedLocales.any((l) => l.languageCode == locale.languageCode);

  @override
  Future<T> load(Locale locale) => _delegate.load(
    _delegate.isSupported(locale) ? locale : const Locale('en'),
  );

  @override
  bool shouldReload(_EnglishFallback<T> old) => false;
}

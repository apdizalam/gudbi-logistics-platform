import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../design/design_system.dart';
import 'l10n.dart';
import 'locale_controller.dart';

String languageName(AppLocalizations l10n, Locale locale) =>
    locale.languageCode == 'so' ? l10n.languageSomali : l10n.languageEnglish;

/// Two-way switch "Soomaali | English" for the welcome and profile screens.
class LanguageSwitch extends ConsumerWidget {
  const LanguageSwitch({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final current = ref.watch(localeProvider);
    final l10n = context.l10n;
    return Semantics(
      label: l10n.languageLabel,
      container: true,
      child: SegmentedButton<String>(
        key: const Key('language-switch'),
        showSelectedIcon: false,
        style: SegmentedButton.styleFrom(
          selectedBackgroundColor: GaarsiColors.navy,
          selectedForegroundColor: GaarsiColors.white,
          foregroundColor: GaarsiColors.navy,
          side: const BorderSide(color: GaarsiColors.slate200),
          minimumSize: const Size(0, GaarsiSizes.minTouchTarget),
          textStyle: GaarsiTypography.button,
        ),
        segments: [
          for (final locale in supportedLocales)
            ButtonSegment(
              value: locale.languageCode,
              label: Text(
                languageName(l10n, locale),
                key: Key('language-${locale.languageCode}'),
              ),
            ),
        ],
        selected: {current.languageCode},
        onSelectionChanged: (choice) => ref
            .read(localeProvider.notifier)
            .select(
              supportedLocales.firstWhere(
                (l) => l.languageCode == choice.single,
              ),
            ),
      ),
    );
  }
}

/// A language menu for app bars (forms and shells), so the language can change anywhere.
class LanguageMenuButton extends ConsumerWidget {
  const LanguageMenuButton({super.key, this.onDark = true});

  final bool onDark;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final current = ref.watch(localeProvider);
    return PopupMenuButton<Locale>(
      key: const Key('language-menu'),
      tooltip: l10n.languageLabel,
      icon: Icon(
        LucideIcons.languages,
        color: onDark ? GaarsiColors.white : GaarsiColors.navy,
      ),
      initialValue: current,
      onSelected: (locale) => ref.read(localeProvider.notifier).select(locale),
      itemBuilder: (context) => [
        for (final locale in supportedLocales)
          CheckedPopupMenuItem(
            key: Key('language-menu-${locale.languageCode}'),
            value: locale,
            checked: locale == current,
            child: Text(languageName(l10n, locale)),
          ),
      ],
    );
  }
}

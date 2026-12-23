import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/config/env.dart';
import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../../../core/l10n/language_switch.dart';
import '../../../core/router/routes.dart';
import '../../health/data/health_repository.dart';

/// Welcome screen for signed-out users: brand, log in or register, and a backend check.
class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    return Scaffold(
      body: ListView(
        padding: EdgeInsets.zero,
        children: [
          ColoredBox(
            color: GaarsiColors.navy,
            child: Padding(
              padding: EdgeInsets.fromLTRB(
                GaarsiSpacing.xl,
                MediaQuery.paddingOf(context).top + GaarsiSpacing.xxl,
                GaarsiSpacing.xl,
                GaarsiSpacing.xxl,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const GaarsiWordmark(onDark: true, size: 32),
                  const SizedBox(height: GaarsiSpacing.sm),
                  Text(
                    l10n.tagline,
                    style: GaarsiTypography.h4.copyWith(
                      color: GaarsiColors.white,
                    ),
                  ),
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(GaarsiSpacing.lg),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                GaarsiButton(
                  key: const Key('welcome-login'),
                  label: l10n.welcomeLogin,
                  onPressed: () => context.go(Routes.login),
                ),
                const SizedBox(height: GaarsiSpacing.sm),
                GaarsiButton(
                  key: const Key('welcome-register'),
                  label: l10n.welcomeRegister,
                  variant: GaarsiButtonVariant.secondary,
                  onPressed: () => context.go(Routes.register),
                ),
                const SizedBox(height: GaarsiSpacing.lg),
                Text(
                  l10n.welcomeDriverHint,
                  style: GaarsiTypography.bodyMedium.copyWith(
                    color: GaarsiColors.slate600,
                  ),
                ),
                const SizedBox(height: GaarsiSpacing.xl),
                const LanguageSwitch(),
                const SizedBox(height: GaarsiSpacing.xl),
                const _BackendStatusCard(),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _BackendStatusCard extends ConsumerWidget {
  const _BackendStatusCard();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final health = ref.watch(apiHealthProvider);
    final l10n = context.l10n;

    return GaarsiCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(l10n.backendTitle, style: GaarsiTypography.h4),
          const SizedBox(height: GaarsiSpacing.xs),
          Text(
            Env.apiBaseUrl,
            style: GaarsiTypography.bodySmall.copyWith(
              color: GaarsiColors.slate600,
            ),
          ),
          const SizedBox(height: GaarsiSpacing.lg),
          health.when(
            loading: () => Row(
              children: [
                SizedBox.square(
                  dimension: GaarsiSizes.iconMedium,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
                SizedBox(width: GaarsiSpacing.md),
                Text(l10n.backendChecking),
              ],
            ),
            data: (h) => _StatusRow(
              icon: h.isOk ? LucideIcons.circleCheck : LucideIcons.circleAlert,
              color: h.isOk ? GaarsiColors.successText : GaarsiColors.errorText,
              label: h.isOk
                  ? l10n.backendConnected(h.version)
                  : l10n.backendReported(h.status),
            ),
            error: (_, _) => _StatusRow(
              icon: LucideIcons.cloudOff,
              color: GaarsiColors.errorText,
              label: l10n.backendUnreachable,
            ),
          ),
          const SizedBox(height: GaarsiSpacing.lg),
          GaarsiButton(
            label: l10n.checkAgain,
            icon: LucideIcons.refreshCw,
            variant: GaarsiButtonVariant.secondary,
            onPressed: health.isLoading
                ? null
                : () => ref.invalidate(apiHealthProvider),
          ),
        ],
      ),
    );
  }
}

class _StatusRow extends StatelessWidget {
  const _StatusRow({
    required this.icon,
    required this.color,
    required this.label,
  });

  final IconData icon;
  final Color color;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Icon(icon, color: color, size: GaarsiSizes.iconLarge),
        const SizedBox(width: GaarsiSpacing.md),
        Expanded(child: Text(label)),
      ],
    );
  }
}

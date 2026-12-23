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
            color: GudbiColors.navy,
            child: Padding(
              padding: EdgeInsets.fromLTRB(
                GudbiSpacing.xl,
                MediaQuery.paddingOf(context).top + GudbiSpacing.xxl,
                GudbiSpacing.xl,
                GudbiSpacing.xxl,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const GudbiWordmark(onDark: true, size: 32),
                  const SizedBox(height: GudbiSpacing.sm),
                  Text(
                    l10n.tagline,
                    style: GudbiTypography.h4.copyWith(
                      color: GudbiColors.white,
                    ),
                  ),
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(GudbiSpacing.lg),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                GudbiButton(
                  key: const Key('welcome-login'),
                  label: l10n.welcomeLogin,
                  onPressed: () => context.go(Routes.login),
                ),
                const SizedBox(height: GudbiSpacing.sm),
                GudbiButton(
                  key: const Key('welcome-register'),
                  label: l10n.welcomeRegister,
                  variant: GudbiButtonVariant.secondary,
                  onPressed: () => context.go(Routes.register),
                ),
                const SizedBox(height: GudbiSpacing.lg),
                Text(
                  l10n.welcomeDriverHint,
                  style: GudbiTypography.bodyMedium.copyWith(
                    color: GudbiColors.slate600,
                  ),
                ),
                const SizedBox(height: GudbiSpacing.xl),
                const LanguageSwitch(),
                const SizedBox(height: GudbiSpacing.xl),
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

    return GudbiCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(l10n.backendTitle, style: GudbiTypography.h4),
          const SizedBox(height: GudbiSpacing.xs),
          Text(
            Env.apiBaseUrl,
            style: GudbiTypography.bodySmall.copyWith(
              color: GudbiColors.slate600,
            ),
          ),
          const SizedBox(height: GudbiSpacing.lg),
          health.when(
            loading: () => Row(
              children: [
                SizedBox.square(
                  dimension: GudbiSizes.iconMedium,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
                SizedBox(width: GudbiSpacing.md),
                Text(l10n.backendChecking),
              ],
            ),
            data: (h) => _StatusRow(
              icon: h.isOk ? LucideIcons.circleCheck : LucideIcons.circleAlert,
              color: h.isOk ? GudbiColors.successText : GudbiColors.errorText,
              label: h.isOk
                  ? l10n.backendConnected(h.version)
                  : l10n.backendReported(h.status),
            ),
            error: (_, _) => _StatusRow(
              icon: LucideIcons.cloudOff,
              color: GudbiColors.errorText,
              label: l10n.backendUnreachable,
            ),
          ),
          const SizedBox(height: GudbiSpacing.lg),
          GudbiButton(
            label: l10n.checkAgain,
            icon: LucideIcons.refreshCw,
            variant: GudbiButtonVariant.secondary,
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
        Icon(icon, color: color, size: GudbiSizes.iconLarge),
        const SizedBox(width: GudbiSpacing.md),
        Expanded(child: Text(label)),
      ],
    );
  }
}

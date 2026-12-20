import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/config/env.dart';
import '../../../core/design/design_system.dart';
import '../../../core/design/gudbi_motion.dart';
import '../../../core/l10n/l10n.dart';
import '../../../core/router/routes.dart';
import '../../health/data/health_repository.dart';

/// Onboarding for signed-out users: three brand scenes (request, follow, delivered) that can
/// be swiped, stepped through or skipped, then Create account or Log in. Drivers log in with
/// the account their company created. Signed-in users never see it (see authRedirect).
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  final _pages = PageController();
  int _page = 0;

  static const _scenes = [
    GudbiScene.send,
    GudbiScene.track,
    GudbiScene.arrival,
  ];

  bool get _last => _page == _scenes.length - 1;

  void _go(int index) {
    if (MediaQuery.disableAnimationsOf(context)) {
      _pages.jumpToPage(index);
    } else {
      _pages.animateToPage(
        index,
        duration: GudbiMotion.page,
        curve: Curves.easeOutCubic,
      );
    }
  }

  void _about() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (context) => SingleChildScrollView(
        key: const Key('about-sheet'),
        padding: const EdgeInsets.all(GudbiSpacing.xl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const GudbiWordmark(size: 28),
            const SizedBox(height: GudbiSpacing.xs),
            Text(context.l10n.tagline, style: GudbiTypography.h4),
            const SizedBox(height: GudbiSpacing.md),
            Text(
              context.l10n.aboutBody,
              style: GudbiTypography.bodyMedium.copyWith(
                color: GudbiColors.slate600,
              ),
            ),
            const SizedBox(height: GudbiSpacing.md),
            Text(
              context.l10n.welcomeDriverHint,
              style: GudbiTypography.bodyMedium.copyWith(
                color: GudbiColors.slate600,
              ),
            ),
            const SizedBox(height: GudbiSpacing.lg),
            const _BackendStatusCard(),
          ],
        ),
      ),
    );
  }

  @override
  void dispose() {
    _pages.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final copy = [
      (l10n.onboardingSendTitle, l10n.onboardingSendBody),
      (l10n.onboardingTrackTitle, l10n.onboardingTrackBody),
      (l10n.onboardingArrivalTitle, l10n.onboardingArrivalBody),
    ];
    final top = MediaQuery.paddingOf(context).top;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: sceneOverlayStyle,
      // System back steps back through the pages before leaving the app.
      child: PopScope(
        canPop: _page == 0,
        onPopInvokedWithResult: (didPop, _) {
          if (!didPop && _page > 0) _go(_page - 1);
        },
        child: Scaffold(
          key: const Key('welcome'),
          backgroundColor: GudbiColors.night,
          body: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 540),
              child: Column(
                children: [
                  Expanded(
                    child: Stack(
                      children: [
                        PageView.builder(
                          controller: _pages,
                          itemCount: _scenes.length,
                          onPageChanged: (index) =>
                              setState(() => _page = index),
                          itemBuilder: (context, i) => SingleChildScrollView(
                            key: PageStorageKey('intro-$i'),
                            child: Column(
                              children: [
                                SizedBox(
                                  height: (top - 32).clamp(0, 100).toDouble(),
                                ),
                                DeliveryScene(_scenes[i], active: i == _page),
                                PageMarks(i, _scenes.length),
                                Padding(
                                  padding: const EdgeInsets.fromLTRB(
                                    GudbiSpacing.lg,
                                    GudbiSpacing.xl,
                                    GudbiSpacing.lg,
                                    GudbiSpacing.md,
                                  ),
                                  child: Semantics(
                                    header: true,
                                    child: Text(
                                      copy[i].$1,
                                      key: Key('welcome-title-$i'),
                                      textAlign: TextAlign.center,
                                      style: GudbiTypography.h1.copyWith(
                                        color: GudbiColors.white,
                                        letterSpacing: -0.5,
                                      ),
                                    ),
                                  ),
                                ),
                                Padding(
                                  padding: const EdgeInsets.fromLTRB(
                                    GudbiSpacing.xl,
                                    0,
                                    GudbiSpacing.xl,
                                    GudbiSpacing.xl,
                                  ),
                                  child: Text(
                                    copy[i].$2,
                                    textAlign: TextAlign.center,
                                    style: GudbiTypography.bodyMedium.copyWith(
                                      color: GudbiColors.onNightMuted,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        Positioned(
                          top: top + GudbiSpacing.xs,
                          left: 0,
                          right: 0,
                          child: GudbiSceneHeader(
                            onInfo: _about,
                            onSkip: _last
                                ? null
                                : () => _go(_scenes.length - 1),
                          ),
                        ),
                      ],
                    ),
                  ),
                  SafeArea(
                    top: false,
                    minimum: const EdgeInsets.fromLTRB(
                      GudbiSpacing.xl,
                      GudbiSpacing.sm,
                      GudbiSpacing.xl,
                      GudbiSpacing.md,
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Row(
                          children: [
                            if (_page > 0) ...[
                              IconButton.outlined(
                                key: const Key('welcome-back'),
                                tooltip: l10n.back,
                                onPressed: () => _go(_page - 1),
                                style: IconButton.styleFrom(
                                  side: const BorderSide(
                                    color: GudbiColors.onNightMuted,
                                  ),
                                  minimumSize: const Size.square(
                                    GudbiSizes.controlLarge,
                                  ),
                                ),
                                icon: const Icon(
                                  LucideIcons.arrowLeft,
                                  color: GudbiColors.white,
                                ),
                              ),
                              const SizedBox(width: GudbiSpacing.md),
                            ],
                            Expanded(
                              child: GudbiButton(
                                key: Key(
                                  _last ? 'welcome-register' : 'welcome-next',
                                ),
                                label: _last
                                    ? l10n.welcomeRegister
                                    : l10n.continueAction,
                                icon: _last
                                    ? LucideIcons.userPlus
                                    : LucideIcons.arrowRight,
                                onPressed: _last
                                    ? () => context.go(Routes.register)
                                    : () => _go(_page + 1),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: GudbiSpacing.sm),
                        TextButton(
                          key: const Key('welcome-login'),
                          onPressed: () => context.go(Routes.login),
                          style: TextButton.styleFrom(
                            minimumSize: const Size.fromHeight(
                              GudbiSizes.minTouchTarget,
                            ),
                          ),
                          child: Text.rich(
                            TextSpan(
                              text: '${l10n.welcomeHaveAccount}  ',
                              style: GudbiTypography.bodySmall.copyWith(
                                color: GudbiColors.onNightMuted,
                              ),
                              children: [
                                TextSpan(
                                  text: l10n.welcomeLogin,
                                  style: GudbiTypography.button.copyWith(
                                    color: GudbiColors.orange,
                                  ),
                                ),
                              ],
                            ),
                            textAlign: TextAlign.center,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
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

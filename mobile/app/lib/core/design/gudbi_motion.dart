import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:video_player/video_player.dart';

import '../l10n/l10n.dart';
import '../l10n/language_switch.dart';
import 'design_system.dart';

/// Light status-bar icons over the night-sky brand scenes.
const sceneOverlayStyle = SystemUiOverlayStyle(
  statusBarColor: Colors.transparent,
  statusBarIconBrightness: Brightness.light,
  statusBarBrightness: Brightness.dark,
);

/// The brand scenes shipped in assets/gudbi: a looping muted video and its still frame.
enum GudbiScene {
  send(1000 / 1276),
  track(1000 / 1276),
  arrival(1000 / 1276),
  home(1);

  const GudbiScene(this.aspectRatio);
  final double aspectRatio;

  String get video => 'assets/gudbi/$name.mp4';
  String get still => 'assets/gudbi/$name.jpg';
}

/// The top row over a brand scene: the official wordmark, the one language control of the
/// screen and, while onboarding, Skip.
class GudbiSceneHeader extends StatelessWidget {
  const GudbiSceneHeader({super.key, this.onSkip, this.onInfo});

  final VoidCallback? onSkip;

  /// Tapping the wordmark opens "about this app" (onboarding only).
  final VoidCallback? onInfo;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    const wordmark = Align(
      alignment: AlignmentDirectional.centerStart,
      child: FittedBox(
        fit: BoxFit.scaleDown,
        child: GudbiWordmark(onDark: true, size: 26),
      ),
    );
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: GudbiSpacing.lg),
      child: Row(
        children: [
          Expanded(
            child: onInfo == null
                ? wordmark
                : Semantics(
                    button: true,
                    label: l10n.aboutGudbi,
                    child: GestureDetector(
                      key: const Key('welcome-info'),
                      onTap: onInfo,
                      behavior: HitTestBehavior.opaque,
                      child: const SizedBox(
                        height: GudbiSizes.minTouchTarget,
                        child: wordmark,
                      ),
                    ),
                  ),
          ),
          const DecoratedBox(
            decoration: BoxDecoration(
              color: GudbiColors.onNightFill,
              shape: BoxShape.circle,
              border: Border.fromBorderSide(
                BorderSide(color: GudbiColors.onNightLine),
              ),
            ),
            child: LanguageMenuButton(),
          ),
          if (onSkip != null)
            TextButton(
              key: const Key('welcome-skip'),
              onPressed: onSkip,
              style: TextButton.styleFrom(
                foregroundColor: GudbiColors.white,
                minimumSize: const Size(
                  GudbiSizes.minTouchTarget,
                  GudbiSizes.minTouchTarget,
                ),
              ),
              child: Text(l10n.onboardingSkip),
            ),
        ],
      ),
    );
  }
}

/// A brand scene: its still frame at once, then the looping muted video over it while the
/// scene is on screen, the app is in the foreground and the user has not asked for reduced
/// motion. A video that cannot start leaves the still frame. Hidden scenes release their
/// player.
class DeliveryScene extends StatefulWidget {
  const DeliveryScene(this.scene, {super.key, this.active = true});

  final GudbiScene scene;

  /// False for a scene that is off screen, such as a neighbouring onboarding page.
  final bool active;

  @override
  State<DeliveryScene> createState() => _DeliverySceneState();
}

class _DeliverySceneState extends State<DeliveryScene>
    with WidgetsBindingObserver {
  VideoPlayerController? _video;
  bool _ready = false;
  bool _foreground = true;
  bool _visible = false;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final route = ModalRoute.of(context);
    _visible =
        (route?.isCurrent ?? true) &&
        TickerMode.valuesOf(context).enabled &&
        !MediaQuery.disableAnimationsOf(context);
    _sync();
  }

  @override
  void didUpdateWidget(DeliveryScene oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.scene != widget.scene) {
      _release();
      _failed = false;
    }
    _sync();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _foreground = state == AppLifecycleState.resumed;
    _sync();
  }

  void _release() {
    final old = _video;
    _video = null;
    _ready = false;
    if (old != null) unawaited(old.dispose());
  }

  void _sync() {
    if (!_visible || !widget.active || !_foreground || _failed) {
      if (_video != null) {
        _release();
        if (mounted) setState(() {});
      }
      return;
    }
    if (_video == null) unawaited(_load());
  }

  Future<void> _load() async {
    final controller = VideoPlayerController.asset(
      widget.scene.video,
      videoPlayerOptions: VideoPlayerOptions(mixWithOthers: true),
    );
    _video = controller;
    try {
      await controller.initialize();
      if (_video != controller) return;
      await controller.setVolume(0);
      if (_video != controller) return;
      await controller.setLooping(true);
      if (_video != controller) return;
      await controller.play();
      if (_video == controller && mounted) setState(() => _ready = true);
    } catch (_) {
      // No player on this device, or the file cannot be decoded: keep the still frame.
      if (_video == controller) {
        _failed = true;
        _release();
        if (mounted) setState(() {});
      }
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _release();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final video = _video;
    return ExcludeSemantics(
      child: AspectRatio(
        aspectRatio: widget.scene.aspectRatio,
        child: Stack(
          fit: StackFit.expand,
          children: [
            Image.asset(
              widget.scene.still,
              key: Key('scene-still-${widget.scene.name}'),
              fit: BoxFit.cover,
              errorBuilder: (_, _, _) =>
                  const ColoredBox(color: GudbiColors.night),
            ),
            if (_ready && video != null && _visible && widget.active)
              VideoPlayer(video, key: Key('scene-video-${widget.scene.name}')),
          ],
        ),
      ),
    );
  }
}

/// Which page of a carousel is showing: dots up to seven pages, "Page 3 of 9" beyond.
class PageMarks extends StatelessWidget {
  const PageMarks(this.page, this.length, {super.key, this.onDark = true});

  final int page;
  final int length;
  final bool onDark;

  @override
  Widget build(BuildContext context) {
    if (length <= 1) return const SizedBox.shrink();
    final label = context.l10n.pageOf(page + 1, length);
    if (length > 7) {
      return Center(
        child: Text(
          label,
          style: GudbiTypography.caption.copyWith(
            color: onDark ? GudbiColors.white : GudbiColors.navy,
          ),
        ),
      );
    }
    final reduced = MediaQuery.disableAnimationsOf(context);
    return Semantics(
      label: label,
      container: true,
      child: ExcludeSemantics(
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            for (var i = 0; i < length; i++)
              AnimatedContainer(
                duration: reduced ? Duration.zero : GudbiMotion.slow,
                margin: const EdgeInsets.symmetric(horizontal: 3),
                width: page == i ? 24 : 7,
                height: 7,
                decoration: BoxDecoration(
                  color: page == i
                      ? GudbiColors.orange
                      : onDark
                      ? GudbiColors.onNightSubtle
                      : GudbiColors.slate200,
                  borderRadius: BorderRadius.circular(GudbiRadius.full),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

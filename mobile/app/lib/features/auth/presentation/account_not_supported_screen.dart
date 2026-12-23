import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../application/auth_controller.dart';
import 'widgets/auth_form.dart';

/// Company admins, staff and Super Admins work in the web dashboards, not in this app.
class AccountNotSupportedScreen extends ConsumerWidget {
  const AccountNotSupportedScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return AuthFormScaffold(
      title: context.l10n.notSupportedTitle,
      subtitle: context.l10n.notSupportedBody,
      children: [
        GaarsiButton(
          key: const Key('not-supported-logout'),
          label: context.l10n.logOut,
          variant: GaarsiButtonVariant.secondary,
          onPressed: () => ref.read(authControllerProvider.notifier).signOut(),
        ),
      ],
    );
  }
}

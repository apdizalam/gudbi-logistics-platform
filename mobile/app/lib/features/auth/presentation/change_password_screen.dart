import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../application/auth_controller.dart';
import 'widgets/auth_form.dart';

/// FR-AUTH-03: a driver's first login. Nothing else opens until the temporary password is replaced.
class ChangePasswordScreen extends ConsumerStatefulWidget {
  const ChangePasswordScreen({super.key});

  @override
  ConsumerState<ChangePasswordScreen> createState() =>
      _ChangePasswordScreenState();
}

class _ChangePasswordScreenState extends ConsumerState<ChangePasswordScreen> {
  final _form = GlobalKey<FormState>();
  final _current = TextEditingController();
  final _next = TextEditingController();
  final _confirm = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _current.dispose();
    _next.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(authControllerProvider.notifier)
          .changePassword(_current.text, _next.text);
    } catch (e) {
      if (mounted) setState(() => _error = messageFor(context.l10n, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return AuthFormScaffold(
      title: l10n.changeTitle,
      subtitle: l10n.changeSubtitle,
      children: [
        Form(
          key: _form,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              GaarsiTextField(
                key: const Key('change-current'),
                controller: _current,
                password: true,
                label: l10n.currentTempLabel,
                validator: requireText(l10n),
              ),
              const SizedBox(height: GaarsiSpacing.lg),
              GaarsiTextField(
                key: const Key('change-new'),
                controller: _next,
                password: true,
                label: l10n.newPasswordLabel,
                validator: requirePassword(l10n),
              ),
              const SizedBox(height: GaarsiSpacing.lg),
              GaarsiTextField(
                key: const Key('change-confirm'),
                controller: _confirm,
                password: true,
                label: l10n.repeatPasswordLabel,
                validator: (v) =>
                    v == _next.text ? null : l10n.passwordsDontMatch,
              ),
              const SizedBox(height: GaarsiSpacing.xl),
              FormErrorText(_error),
              GaarsiButton(
                key: const Key('change-submit'),
                label: l10n.changeSubmit,
                loading: _busy,
                onPressed: _submit,
              ),
              TextButton(
                onPressed: () =>
                    ref.read(authControllerProvider.notifier).signOut(),
                child: Text(l10n.logOut),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

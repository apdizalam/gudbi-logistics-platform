import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/router/routes.dart';
import '../../../core/design/design_system.dart';
import '../../../core/l10n/l10n.dart';
import '../application/auth_controller.dart';
import 'widgets/auth_form.dart';

/// One sign-in for customers and drivers; the server's answer decides which shell opens.
class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _form = GlobalKey<FormState>();
  final _phone = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _phone.dispose();
    _password.dispose();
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
          .signIn(_phone.text.trim(), _password.text);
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
      title: l10n.loginTitle,
      subtitle: l10n.loginSubtitle,
      children: [
        Form(
          key: _form,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              GaarsiTextField(
                key: const Key('login-phone'),
                controller: _phone,
                keyboardType: TextInputType.phone,
                label: l10n.phoneLabel,
                validator: requireText(l10n),
              ),
              const SizedBox(height: GaarsiSpacing.lg),
              GaarsiTextField(
                key: const Key('login-password'),
                controller: _password,
                password: true,
                label: l10n.passwordLabel,
                validator: requireText(l10n),
                onSubmitted: (_) => _submit(),
              ),
              const SizedBox(height: GaarsiSpacing.xl),
              FormErrorText(_error),
              GaarsiButton(
                key: const Key('login-submit'),
                label: l10n.loginSubmit,
                loading: _busy,
                onPressed: _submit,
              ),
              const SizedBox(height: GaarsiSpacing.sm),
              TextButton(
                onPressed: () => context.go(Routes.register),
                child: Text(l10n.loginToRegister),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

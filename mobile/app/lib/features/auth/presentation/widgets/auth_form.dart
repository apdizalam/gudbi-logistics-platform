import 'package:material_ui/material_ui.dart';

import '../../../../core/design/design_system.dart';
import '../../../../core/l10n/l10n.dart';
import '../../../../core/l10n/language_switch.dart';
import '../../domain/auth_models.dart';

/// Shared layout for the sign-in, register and change-password screens.
class AuthFormScaffold extends StatelessWidget {
  const AuthFormScaffold({
    super.key,
    required this.title,
    this.subtitle,
    required this.children,
  });

  final String title;
  final String? subtitle;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(
        title: Text(context.l10n.appTitle),
        actions: const [LanguageMenuButton()],
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(GaarsiSpacing.xl),
          children: [
            Text(title, style: text.headlineSmall),
            if (subtitle != null) ...[
              const SizedBox(height: GaarsiSpacing.sm),
              Text(
                subtitle!,
                style: text.bodyMedium?.copyWith(color: GaarsiColors.slate600),
              ),
            ],
            const SizedBox(height: GaarsiSpacing.xl),
            ...children,
          ],
        ),
      ),
    );
  }
}

/// The server's message, shown under a form.
class FormErrorText extends StatelessWidget {
  const FormErrorText(this.message, {super.key});

  final String? message;

  @override
  Widget build(BuildContext context) {
    if (message == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: GaarsiSpacing.lg),
      child: Text(
        message!,
        key: const Key('form-error'),
        style: GaarsiTypography.bodySmall.copyWith(
          color: GaarsiColors.errorText,
        ),
      ),
    );
  }
}

/// Turns any failure into a sentence for the user, in their language.
///
/// The API's own messages are English only, so known error codes are translated here and
/// anything else gets a general message.
String messageFor(AppLocalizations l10n, Object error) {
  if (error is! ApiException) return l10n.errorGeneric;
  return switch (error.code) {
    'NETWORK' => l10n.errorNetwork,
    'INVALID_CREDENTIALS' => l10n.errorInvalidCredentials,
    'PHONE_IN_USE' => l10n.errorPhoneInUse,
    'RATE_LIMITED' => l10n.errorRateLimited,
    'VALIDATION_ERROR' => l10n.errorValidation,
    'COMPANY_SUSPENDED' => l10n.errorCompanyInactive,
    'UNAUTHENTICATED' => l10n.errorSessionEnded,
    'FORBIDDEN' => l10n.errorForbidden,
    _ => l10n.errorGeneric,
  };
}

FormFieldValidator<String> requirePassword(AppLocalizations l10n) =>
    (value) => (value ?? '').length < 8 ? l10n.passwordTooShort : null;

FormFieldValidator<String> requireText(AppLocalizations l10n) =>
    (value) => (value ?? '').trim().isEmpty ? l10n.required : null;

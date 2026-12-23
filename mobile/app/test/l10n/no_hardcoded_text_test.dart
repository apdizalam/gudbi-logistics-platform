import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// NFR-03: no hard-coded UI text. Text a user can see or hear (Text widgets, labels, titles,
/// tooltips, hints, semantics) must come from the ARB files.
void main() {
  test('screens and widgets take their text from the ARB files', () {
    final literal = RegExp(
      r'''(\bText\(\s*|\b(label|title|subtitle|tooltip|hintText|helperText|labelText|errorText|semanticLabel|semanticsLabel|message):\s*)(const\s+)?(['"])''',
    );
    final comment = RegExp(r'^\s*//.*$', multiLine: true);
    // The brand wordmark is the same word in every language.
    const allowed = {'lib/core/design/widgets/gaarsi_wordmark.dart'};
    final offenders = <String>[];
    for (final file in Directory('lib').listSync(recursive: true)) {
      if (file is! File || !file.path.endsWith('.dart')) continue;
      final path = file.path.replaceAll(r'\', '/');
      if (path.startsWith('lib/l10n/') || allowed.contains(path)) continue;
      // Whole file, so a string the formatter moved to the next line is still found.
      final source = file.readAsStringSync().replaceAll(comment, '');
      for (final match in literal.allMatches(source)) {
        final before = source.substring(0, match.start);
        final line = '\n'.allMatches(before).length + 1;
        offenders.add('$path:$line: ${match.group(0)!.trim()}');
      }
    }
    expect(
      offenders,
      isEmpty,
      reason: 'Move these strings into lib/l10n/*.arb',
    );
  });
}

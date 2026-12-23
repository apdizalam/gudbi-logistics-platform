import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Acceptance: no raw colours outside the tokens file.
void main() {
  test('colour values only appear in core/design/tokens.dart', () {
    final raw = RegExp(
      r'Color\(\s*0x|Color\.from(ARGB|RGBO)\(|\bColors\.(?!transparent\b)\w+',
    );
    final offenders = <String>[];
    for (final file in Directory('lib').listSync(recursive: true)) {
      if (file is! File || !file.path.endsWith('.dart')) continue;
      final path = file.path.replaceAll(r'\', '/');
      if (path.endsWith('lib/core/design/tokens.dart')) continue;
      final lines = file.readAsLinesSync();
      for (var i = 0; i < lines.length; i++) {
        if (raw.hasMatch(lines[i])) {
          offenders.add('$path:${i + 1}: ${lines[i].trim()}');
        }
      }
    }
    expect(offenders, isEmpty, reason: 'Use GaarsiColors tokens instead');
  });
}

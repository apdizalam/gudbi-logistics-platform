import 'package:flutter_test/flutter_test.dart';
import 'package:gudbi/core/realtime/socket_realtime.dart';

void main() {
  test('a refreshed token opens a new socket that carries it', () {
    const server = 'http://10.0.2.2:4000';
    final first = openSocket(server, 'token-1');
    first.dispose();
    final second = openSocket(server, 'token-2');
    addTearDown(second.dispose);

    expect(identical(first, second), isFalse);
    expect(second.auth, {'token': 'token-2'});
  });
}

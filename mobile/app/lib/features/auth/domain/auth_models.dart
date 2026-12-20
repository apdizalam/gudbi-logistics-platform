/// The three kinds of mobile user. Company admins, staff and Super Admins use the web dashboards.
enum AppRole { customer, driver, unsupported }

class Membership {
  const Membership({
    required this.companyId,
    required this.companyName,
    required this.role,
    required this.companyStatus,
  });

  final String companyId;
  final String companyName;
  final String role;
  final String companyStatus;

  factory Membership.fromJson(Map<String, dynamic> json) => Membership(
    companyId: json['companyId'] as String,
    companyName: json['companyName'] as String,
    role: json['role'] as String,
    companyStatus: json['companyStatus'] as String,
  );
}

/// The signed-in user as the backend's GET /api/v1/me describes them.
class AppUser {
  const AppUser({
    required this.id,
    required this.fullName,
    required this.phone,
    required this.platformRole,
    required this.mustChangePassword,
    this.memberships = const [],
  });

  final String id;
  final String fullName;
  final String phone;
  final String platformRole;
  final bool mustChangePassword;
  final List<Membership> memberships;

  /// Which shell this user gets. Decided from the server's answer, never from local input.
  AppRole get role {
    if (platformRole == 'CUSTOMER') return AppRole.customer;
    final drives = memberships.any(
      (m) => m.role == 'DRIVER' && m.companyStatus == 'ACTIVE',
    );
    if (platformRole == 'NONE' && drives) return AppRole.driver;
    return AppRole.unsupported;
  }

  factory AppUser.fromMe(Map<String, dynamic> json) {
    final user = json['user'] as Map<String, dynamic>;
    final memberships = (json['memberships'] as List<dynamic>? ?? const [])
        .map((m) => Membership.fromJson(m as Map<String, dynamic>))
        .toList();
    return AppUser(
      id: user['id'] as String,
      fullName: user['fullName'] as String,
      phone: user['phone'] as String,
      platformRole: user['platformRole'] as String,
      mustChangePassword: user['mustChangePassword'] as bool? ?? false,
      memberships: memberships,
    );
  }
}

/// A token pair from login, register, refresh or change-password.
class AuthTokens {
  const AuthTokens({
    required this.accessToken,
    required this.refreshToken,
    this.accessTokenLifetime,
  });

  final String accessToken;
  final String refreshToken;

  /// How long [accessToken] is accepted (FR-AUTH-02: 15 minutes), when the server says.
  final Duration? accessTokenLifetime;

  factory AuthTokens.fromJson(Map<String, dynamic> json) {
    final seconds = json['accessTokenExpiresIn'];
    return AuthTokens(
      accessToken: json['accessToken'] as String,
      refreshToken: json['refreshToken'] as String,
      accessTokenLifetime: seconds is num && seconds > 0
          ? Duration(seconds: seconds.round())
          : null,
    );
  }
}

/// An error from the backend ({ error: { code, message } }) or the network.
class ApiException implements Exception {
  const ApiException({
    this.statusCode,
    required this.code,
    required this.message,
  });

  const ApiException.network()
    : statusCode = null,
      code = 'NETWORK',
      message = 'Could not reach GUDBI. Check your connection and try again.';

  final int? statusCode;
  final String code;
  final String message;

  bool get isUnauthenticated => statusCode == 401;

  @override
  String toString() => 'ApiException($statusCode, $code): $message';
}

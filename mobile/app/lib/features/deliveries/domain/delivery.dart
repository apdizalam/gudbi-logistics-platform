import 'package:latlong2/latlong.dart';

import '../../../core/design/widgets/status_pill.dart';

LatLng? _point(Object? json) {
  if (json is! Map<String, dynamic>) return null;
  final lat = json['lat'];
  final lng = json['lng'];
  if (lat is! num || lng is! num) return null;
  return LatLng(lat.toDouble(), lng.toDouble());
}

DateTime? _time(Object? value) =>
    value is String ? DateTime.tryParse(value) : null;

/// The driver on a delivery, as the customer, the company and the driver see them.
class DeliveryDriver {
  const DeliveryDriver({
    required this.id,
    required this.fullName,
    this.phone,
    this.vehicleType,
    this.plateNumber,
  });

  factory DeliveryDriver.fromJson(Map<String, dynamic> json) => DeliveryDriver(
    id: json['id'] as String,
    fullName: json['fullName'] as String? ?? '',
    phone: json['phone'] as String?,
    vehicleType: json['vehicleType'] as String?,
    plateNumber: json['plateNumber'] as String?,
  );

  final String id;
  final String fullName;
  final String? phone;
  final String? vehicleType;
  final String? plateNumber;
}

/// A delivery as the backend returns it (doc 12; `DeliveryView`). Lists and the detail use
/// the same shape; fields a list may leave out are nullable.
class Delivery {
  const Delivery({
    required this.id,
    required this.trackingCode,
    required this.status,
    required this.pickupText,
    required this.dropoffText,
    required this.createdAt,
    this.companyName,
    this.recipientName,
    this.recipientPhone,
    this.feeAmount,
    this.currency,
    this.pickupPoint,
    this.dropoffPoint,
    this.pickupLandmark,
    this.dropoffLandmark,
    this.customerName,
    this.customerPhone,
    this.driver,
    this.parcelDescription,
    this.sizeCategory,
    this.notes,
    this.distanceM,
    this.failureReason,
    this.cancelledBy,
    this.updatedAt,
    this.isDemo = false,
  });

  factory Delivery.fromJson(Map<String, dynamic> json) {
    final customer = json['customer'];
    final driver = json['driver'];
    return Delivery(
      id: json['id'] as String,
      trackingCode: json['trackingCode'] as String,
      status: DeliveryStatus.fromApi(json['status'] as String),
      pickupText: json['pickupText'] as String? ?? '',
      dropoffText: json['dropoffText'] as String? ?? '',
      createdAt: DateTime.parse(json['createdAt'] as String),
      companyName:
          (json['company'] as Map<String, dynamic>?)?['name'] as String?,
      recipientName: json['recipientName'] as String?,
      recipientPhone: json['recipientPhone'] as String?,
      feeAmount: json['feeAmount'] == null
          ? null
          : num.parse(json['feeAmount'].toString()),
      currency: json['currency'] as String?,
      pickupPoint: _point(json['pickup']),
      dropoffPoint: _point(json['dropoff']),
      pickupLandmark: json['pickupLandmark'] as String?,
      dropoffLandmark: json['dropoffLandmark'] as String?,
      customerName: customer is Map<String, dynamic>
          ? customer['fullName'] as String?
          : null,
      customerPhone: customer is Map<String, dynamic>
          ? customer['phone'] as String?
          : null,
      driver: driver is Map<String, dynamic>
          ? DeliveryDriver.fromJson(driver)
          : null,
      parcelDescription: json['parcelDescription'] as String?,
      sizeCategory: json['sizeCategory'] as String?,
      notes: json['notes'] as String?,
      distanceM: (json['distanceM'] as num?)?.toInt(),
      failureReason: json['failureReason'] as String?,
      cancelledBy: json['cancelledBy'] as String?,
      updatedAt: _time(json['updatedAt']),
      isDemo: json['isDemo'] == true,
    );
  }

  final String id;
  final String trackingCode;
  final DeliveryStatus status;
  final String pickupText;
  final String dropoffText;
  final DateTime createdAt;
  final String? companyName;
  final String? recipientName;
  final String? recipientPhone;
  final num? feeAmount;
  final String? currency;
  final LatLng? pickupPoint;
  final LatLng? dropoffPoint;
  final String? pickupLandmark;
  final String? dropoffLandmark;
  final String? customerName;
  final String? customerPhone;
  final DeliveryDriver? driver;
  final String? parcelDescription;
  final String? sizeCategory;
  final String? notes;
  final int? distanceM;
  final String? failureReason;
  final String? cancelledBy;
  final DateTime? updatedAt;

  /// A demonstration record (portfolio demo data), never real activity.
  final bool isDemo;

  /// Still moving through the lifecycle: not delivered, failed or cancelled.
  bool get isActive => status.isActive;

  /// BR-07: the statuses during which the driver's position is shared and shown.
  bool get isTracked => switch (status) {
    DeliveryStatus.accepted ||
    DeliveryStatus.pickedUp ||
    DeliveryStatus.inTransit => true,
    _ => false,
  };

  /// BR-06: the customer may cancel until the parcel is picked up.
  bool get customerCanCancel => switch (status) {
    DeliveryStatus.pending ||
    DeliveryStatus.assigned ||
    DeliveryStatus.accepted => true,
    _ => false,
  };
}

extension DeliveryStatusPhase on DeliveryStatus {
  bool get isActive => switch (this) {
    DeliveryStatus.delivered ||
    DeliveryStatus.failed ||
    DeliveryStatus.cancelled => false,
    _ => true,
  };

  /// The happy path in order (BR-01), for the progress tracker.
  static const path = [
    DeliveryStatus.pending,
    DeliveryStatus.assigned,
    DeliveryStatus.accepted,
    DeliveryStatus.pickedUp,
    DeliveryStatus.inTransit,
    DeliveryStatus.delivered,
  ];
}

/// One change in a delivery's timeline (`GET /deliveries/{id}/events`).
class DeliveryEvent {
  const DeliveryEvent({
    required this.id,
    required this.toStatus,
    required this.createdAt,
    this.fromStatus,
    this.actorName,
    this.actorRole,
    this.note,
  });

  factory DeliveryEvent.fromJson(Map<String, dynamic> json) {
    final actor = json['actor'];
    final from = json['fromStatus'];
    return DeliveryEvent(
      id: json['id'] as String,
      fromStatus: from is String ? DeliveryStatus.fromApi(from) : null,
      toStatus: DeliveryStatus.fromApi(json['toStatus'] as String),
      createdAt: DateTime.parse(json['createdAt'] as String),
      actorName: actor is Map<String, dynamic>
          ? actor['fullName'] as String?
          : null,
      actorRole: actor is Map<String, dynamic>
          ? actor['role'] as String?
          : null,
      note: json['note'] as String?,
    );
  }

  final String id;
  final DeliveryStatus? fromStatus;
  final DeliveryStatus toStatus;
  final DateTime createdAt;
  final String? actorName;
  final String? actorRole;
  final String? note;
}

/// The price the backend computed for a trip (BR-08).
class Quote {
  const Quote({
    required this.distanceM,
    required this.feeAmount,
    required this.currency,
  });

  factory Quote.fromJson(Map<String, dynamic> json) => Quote(
    distanceM: (json['distanceM'] as num).toInt(),
    feeAmount: num.parse(json['feeAmount'].toString()),
    currency: json['currency'] as String,
  );

  final int distanceM;
  final num feeAmount;
  final String currency;
}

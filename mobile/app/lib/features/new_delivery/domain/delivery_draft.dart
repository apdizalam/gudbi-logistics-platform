import 'package:latlong2/latlong.dart';

/// A point as "9.56240, 44.07700": numbers only, the same in every language.
String formatPoint(LatLng p) =>
    '${p.latitude.toStringAsFixed(5)}, ${p.longitude.toStringAsFixed(5)}';

/// A company the customer can send with (`GET /api/v1/companies/available`).
class AvailableCompany {
  const AvailableCompany({required this.id, required this.name, this.area});

  factory AvailableCompany.fromJson(Map<String, dynamic> json) =>
      AvailableCompany(
        id: json['id'] as String,
        name: json['name'] as String,
        area: json['serviceArea'] as String?,
      );

  final String id;
  final String name;

  /// Where the company works, in words ("Hargeisa"), when it says.
  final String? area;
}

/// A place the customer saved (FR-CUS-09; `saved_places`: label, point, address_text, landmark).
class SavedPlace {
  const SavedPlace({
    required this.id,
    required this.label,
    required this.point,
    this.addressText,
    this.landmark,
  });

  factory SavedPlace.fromJson(Map<String, dynamic> json) => SavedPlace(
    id: json['id'] as String,
    label: json['label'] as String,
    point: LatLng(
      (json['lat'] as num).toDouble(),
      (json['lng'] as num).toDouble(),
    ),
    addressText: json['addressText'] as String?,
    landmark: json['landmark'] as String?,
  );

  final String id;
  final String label;
  final LatLng point;
  final String? addressText;
  final String? landmark;
}

/// One end of the delivery: a map pin (picked or from a saved place) and/or a landmark
/// description. Either is enough (FR-CUS-01); the driver gets both when there are both.
class PlaceChoice {
  const PlaceChoice({this.point, this.savedPlace, this.landmark = ''});

  final LatLng? point;

  /// Set when the point came from a saved place.
  final SavedPlace? savedPlace;

  /// "Behind the central market, blue gate".
  final String landmark;

  bool get hasPin => point != null;
  bool get isEmpty => point == null && landmark.trim().isEmpty;

  PlaceChoice withPin(LatLng p) => PlaceChoice(point: p, landmark: landmark);

  PlaceChoice withSaved(SavedPlace s) => PlaceChoice(
    point: s.point,
    savedPlace: s,
    landmark: landmark.trim().isEmpty ? (s.landmark ?? '') : landmark,
  );

  PlaceChoice withLandmark(String text) =>
      PlaceChoice(point: point, savedPlace: savedPlace, landmark: text);

  PlaceChoice withoutPin() => PlaceChoice(landmark: landmark);
}

/// Parcel sizes (`deliveries.size_category`).
enum ParcelSize {
  small('SMALL'),
  medium('MEDIUM'),
  large('LARGE');

  const ParcelSize(this.apiValue);
  final String apiValue;
}

/// Everything the customer has filled in so far.
class DeliveryDraft {
  const DeliveryDraft({
    this.company,
    this.pickup = const PlaceChoice(),
    this.dropoff = const PlaceChoice(),
    this.recipientName = '',
    this.recipientPhone = '',
    this.parcelDescription = '',
    this.size,
    this.notes = '',
  });

  final AvailableCompany? company;
  final PlaceChoice pickup;
  final PlaceChoice dropoff;
  final String recipientName;
  final String recipientPhone;
  final String parcelDescription;
  final ParcelSize? size;
  final String notes;

  DeliveryDraft copyWith({
    AvailableCompany? company,
    PlaceChoice? pickup,
    PlaceChoice? dropoff,
    String? recipientName,
    String? recipientPhone,
    String? parcelDescription,
    ParcelSize? size,
    String? notes,
  }) => DeliveryDraft(
    company: company ?? this.company,
    pickup: pickup ?? this.pickup,
    dropoff: dropoff ?? this.dropoff,
    recipientName: recipientName ?? this.recipientName,
    recipientPhone: recipientPhone ?? this.recipientPhone,
    parcelDescription: parcelDescription ?? this.parcelDescription,
    size: size ?? this.size,
    notes: notes ?? this.notes,
  );
}

/// The limits the form checks before the backend sees anything.
abstract final class DraftRules {
  static const landmarkMin = 5;
  static const landmarkMax = 200;
  static const nameMax = 100;
  static const parcelMax = 200;
  static const notesMax = 500;
  static const placeLabelMax = 40;

  /// "+252 63 4000001", "0634000001": optional +, then 7 to 15 digits (spaces and dashes
  /// allowed between them).
  static final phone = RegExp(r'^\+?[0-9][0-9 \-]{5,18}[0-9]$');

  static bool validPhone(String value) {
    final v = value.trim();
    final digits = v.replaceAll(RegExp(r'[^0-9]'), '').length;
    return phone.hasMatch(v) && digits >= 7 && digits <= 15;
  }
}

/// A phone number as the backend wants it: "+252634000001". Local Somaliland numbers
/// ("0634000001", "634000001") get the +252 country code.
String toInternationalPhone(String value) {
  final digits = value.replaceAll(RegExp(r'[^0-9+]'), '');
  if (digits.startsWith('+')) return digits;
  if (digits.startsWith('00')) return '+${digits.substring(2)}';
  if (digits.startsWith('252')) return '+$digits';
  if (digits.startsWith('0')) return '+252${digits.substring(1)}';
  return '+252$digits';
}

/// One end of the trip as `POST /deliveries` takes it. Needs a pin.
Map<String, dynamic> placeBody(PlaceChoice p) {
  final landmark = p.landmark.trim();
  final text =
      p.savedPlace?.addressText ??
      p.savedPlace?.label ??
      (landmark.isEmpty ? formatPoint(p.point!) : null);
  return {
    'lat': p.point!.latitude,
    'lng': p.point!.longitude,
    'text': ?text,
    if (landmark.isNotEmpty) 'landmark': landmark,
  };
}

extension DraftRequest on DeliveryDraft {
  /// The request body for `POST /api/v1/deliveries` (FR-CUS-01). The fee is never sent
  /// (BR-08). Call only once the form is valid (company, both pins, size).
  Map<String, dynamic> toRequest() => {
    'companyId': company!.id,
    'pickup': placeBody(pickup),
    'dropoff': placeBody(dropoff),
    'recipientName': recipientName.trim(),
    'recipientPhone': toInternationalPhone(recipientPhone.trim()),
    'parcelDescription': parcelDescription.trim(),
    'sizeCategory': size!.apiValue,
    if (notes.trim().isNotEmpty) 'notes': notes.trim(),
  };
}

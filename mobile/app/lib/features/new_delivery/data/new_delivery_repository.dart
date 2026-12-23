import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_errors.dart';
import '../../auth/domain/auth_models.dart';
import '../domain/delivery_draft.dart';

/// Companies and saved places for the delivery form (doc 12, "Customer"). Every method
/// throws [ApiException].
class NewDeliveryRepository {
  NewDeliveryRepository(this._dio);

  final Dio _dio;

  /// Active companies; with [near], only those serving that point.
  Future<List<AvailableCompany>> companies(
    String accessToken, {
    LatLng? near,
  }) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/api/v1/companies/available',
        queryParameters: near == null
            ? null
            : {'lat': near.latitude, 'lng': near.longitude},
        options: bearer(accessToken),
      );
      return [
        for (final c in _list(res.data, 'companies'))
          AvailableCompany.fromJson(c),
      ];
    } on DioException catch (e) {
      throw apiExceptionFrom(e);
    }
  }

  Future<List<SavedPlace>> places(String accessToken) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/api/v1/me/places',
        options: bearer(accessToken),
      );
      return [
        for (final p in _list(res.data, 'places')) SavedPlace.fromJson(p),
      ];
    } on DioException catch (e) {
      throw apiExceptionFrom(e);
    }
  }

  Future<SavedPlace> savePlace(
    String accessToken, {
    required String label,
    required LatLng point,
    String? landmark,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/api/v1/me/places',
        data: {
          'label': label,
          'lat': point.latitude,
          'lng': point.longitude,
          'landmark': ?landmark,
        },
        options: bearer(accessToken),
      );
      final place = res.data?['place'];
      if (place is! Map<String, dynamic>) {
        throw const FormatException('No place in the response');
      }
      return SavedPlace.fromJson(place);
    } on DioException catch (e) {
      throw apiExceptionFrom(e);
    }
  }

  List<Map<String, dynamic>> _list(Map<String, dynamic>? body, String key) {
    final items = body?[key];
    if (items is! List) throw FormatException('No $key list');
    return items.cast<Map<String, dynamic>>();
  }
}

final newDeliveryRepositoryProvider = Provider<NewDeliveryRepository>(
  (ref) => NewDeliveryRepository(ref.watch(dioProvider)),
);

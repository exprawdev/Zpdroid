
import '../../../core/network/api_client.dart';
import '../../../core/storage/secure_storage_service.dart';

class AuthRepository {
  AuthRepository({
    required ApiClient apiClient,
    required SecureStorageService storage,
  })  : _apiClient = apiClient,
        _storage = storage;

  final ApiClient _apiClient;
  final SecureStorageService _storage;

  static const String _authPrefix = '/api/v1/auth';

  Future<void> login({
    required String email,
    required String password,
  }) async {
    final response = await _apiClient.post<Map<String, dynamic>>(
      '$_authPrefix/login',
      data: {
        'email': email,
        'password': password,
      },
    );

    final body = response.data;
    final data = body?['data'];

    if (body?['success'] != true || data is! Map<String, dynamic>) {
      throw Exception('Respons login tidak valid.');
    }

    final accessToken = data['accessToken'] as String?;
    final refreshToken = data['refreshToken'] as String?;

    if (accessToken == null || accessToken.isEmpty) {
      throw Exception('Access token tidak ditemukan.');
    }

    if (refreshToken == null || refreshToken.isEmpty) {
      throw Exception('Refresh token tidak ditemukan.');
    }

    await _storage.saveAccessToken(accessToken);
    await _storage.saveRefreshToken(refreshToken);

    _apiClient.setAccessToken(accessToken);
  }

  Future<Map<String, dynamic>> getCurrentUser() async {
    final accessToken = await _storage.getAccessToken();

    if (accessToken == null || accessToken.isEmpty) {
      throw Exception('Access token tidak tersedia.');
    }

    _apiClient.setAccessToken(accessToken);

    final response = await _apiClient.get<Map<String, dynamic>>(
      '$_authPrefix/me',
    );

    final body = response.data;
    final data = body?['data'];

    if (body?['success'] != true ||
        data is! Map<String, dynamic> ||
        data['user'] is! Map<String, dynamic>) {
      throw Exception('Validasi sesi tidak berhasil.');
    }

    return data['user'] as Map<String, dynamic>;
  }

  Future<void> logout() async {
    try {
      await _apiClient.post<Map<String, dynamic>>(
        '$_authPrefix/logout',
      );
    } catch (_) {
      // Logout lokal tetap dilakukan jika server tidak tersedia.
    } finally {
      _apiClient.clearAccessToken();
      await _storage.clearTokens();
    }
  }

  Future<String?> getAccessToken() {
    return _storage.getAccessToken();
  }

  Future<String?> getRefreshToken() {
    return _storage.getRefreshToken();
  }
}

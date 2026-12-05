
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

  Future<void> login({
    required String email,
    required String password,
  }) async {
    final response = await _apiClient.post<Map<String, dynamic>>(
      '/auth/login',
      data: {
        'email': email,
        'password': password,
      },
    );

    final data = response.data;

    if (data == null) {
      throw Exception('Respons login kosong.');
    }

    final accessToken = data['accessToken'] as String?;
    final refreshToken = data['refreshToken'] as String?;

    if (accessToken == null || accessToken.isEmpty) {
      throw Exception('Access token tidak ditemukan.');
    }

    await _storage.saveAccessToken(accessToken);

    if (refreshToken != null && refreshToken.isNotEmpty) {
      await _storage.saveRefreshToken(refreshToken);
    }

    _apiClient.setAccessToken(accessToken);
  }

  Future<void> logout() async {
    _apiClient.clearAccessToken();
    await _storage.clearTokens();
  }

  Future<String?> getAccessToken() {
    return _storage.getAccessToken();
  }
}

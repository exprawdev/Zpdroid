
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_client.dart';
import '../../../../core/storage/secure_storage_service.dart';
import '../../data/auth_repository.dart';

final apiClientProvider = Provider<ApiClient>((ref) {
  return ApiClient();
});

final secureStorageProvider = Provider<SecureStorageService>((ref) {
  return SecureStorageService();
});

final authRepositoryProvider = Provider<AuthRepository>((ref) {
  return AuthRepository(
    apiClient: ref.watch(apiClientProvider),
    storage: ref.watch(secureStorageProvider),
  );
});

final authProvider =
    AsyncNotifierProvider<AuthNotifier, bool>(AuthNotifier.new);

class AuthNotifier extends AsyncNotifier<bool> {
  @override
  Future<bool> build() async {
    final repository = ref.read(authRepositoryProvider);
    final apiClient = ref.read(apiClientProvider);
    final storage = ref.read(secureStorageProvider);

    final token = await repository.getAccessToken();

    if (token == null || token.isEmpty) {
      return false;
    }

    try {
      await repository.getCurrentUser();
      return true;
    } on DioException catch (error) {
      if (error.response?.statusCode == 401) {
        apiClient.clearAccessToken();
        await storage.clearTokens();
        return false;
      }

      rethrow;
    }
  }

  Future<void> login({
    required String email,
    required String password,
  }) async {
    state = const AsyncLoading();

    state = await AsyncValue.guard(() async {
      final repository = ref.read(authRepositoryProvider);

      await repository.login(
        email: email,
        password: password,
      );

      try {
        await repository.getCurrentUser();
      } catch (_) {
        try {
          await repository.logout();
        } catch (_) {
          // Token lokal tetap dibersihkan oleh repository.logout().
        }
        rethrow;
      }

      return true;
    });
  }

  Future<void> logout() async {
    state = const AsyncLoading();

    state = await AsyncValue.guard(() async {
      await ref.read(authRepositoryProvider).logout();
      return false;
    });
  }
}

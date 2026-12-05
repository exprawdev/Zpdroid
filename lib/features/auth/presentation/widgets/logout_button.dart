
import 'package:flutter/material.dart';

import '../../auth/presentation/widgets/logout_button.dart';

class SettingsPage extends StatelessWidget {
  const SettingsPage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Pengaturan'),
      ),
      body: ListView(
        children: [
          const ListTile(
            leading: Icon(Icons.person_outline),
            title: Text('Akun'),
            subtitle: Text('Pengaturan profil akun'),
          ),
          const Divider(),
          const ListTile(
            leading: Icon(Icons.security_outlined),
            title: Text('Keamanan'),
            subtitle: Text('Pengaturan keamanan aplikasi'),
          ),
          const ListTile(
            leading: Icon(Icons.notifications_outlined),
            title: Text('Notifikasi'),
            subtitle: Text('Pengaturan pemberitahuan'),
          ),
          const ListTile(
            leading: Icon(Icons.dns_outlined),
            title: Text('Server'),
            subtitle: Text('Konfigurasi koneksi server'),
          ),
          const ListTile(
            leading: Icon(Icons.info_outline),
            title: Text('Tentang ZPDROID'),
            subtitle: Text('Informasi aplikasi'),
          ),
          const Divider(),
          const LogoutButton(),
        ],
      ),
    );
  }
}


import 'package:flutter/material.dart';
import 'core/theme/app_theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const ZPDROIDApp());
}

class ZPDROIDApp extends StatelessWidget {
  const ZPDROIDApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'ZPDROID',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.dark,
      home: const ZPDROIDHome(),
    );
  }
}

class ZPDROIDHome extends StatefulWidget {
  const ZPDROIDHome({super.key});

  @override
  State<ZPDROIDHome> createState() => _ZPDROIDHomeState();
}

class _ZPDROIDHomeState extends State<ZPDROIDHome> {
  int selectedIndex = 0;

  static const pages = [
    'Dashboard',
    'Devices',
    'Activity',
    'Settings',
  ];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text(
          'ZPDROID',
          style: TextStyle(fontWeight: FontWeight.w800),
        ),
      ),
      body: Center(
        child: Text(
          pages[selectedIndex],
          style: const TextStyle(
            fontSize: 24,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: selectedIndex,
        onDestinationSelected: (index) {
          setState(() => selectedIndex = index);
        },
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.dashboard_outlined),
            selectedIcon: Icon(Icons.dashboard),
            label: 'Home',
          ),
          NavigationDestination(
            icon: Icon(Icons.devices_outlined),
            selectedIcon: Icon(Icons.devices),
            label: 'Devices',
          ),
          NavigationDestination(
            icon: Icon(Icons.history),
            label: 'Activity',
          ),
          NavigationDestination(
            icon: Icon(Icons.settings_outlined),
            label: 'Settings',
          ),
        ],
      ),
    );
  }
}

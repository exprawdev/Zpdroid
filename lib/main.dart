
import 'package:flutter/material.dart';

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
      theme: ThemeData(
        brightness: Brightness.dark,
        scaffoldBackgroundColor: const Color(0xFF07111F),
        colorScheme: const ColorScheme.dark(
          primary: Color(0xFF168BFF),
          secondary: Color(0xFF00C8FF),
          surface: Color(0xFF101F33),
        ),
        useMaterial3: true,
      ),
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

  static const List<String> pageTitles = [
    'Dashboard',
    'Devices',
    'Activity',
    'Settings',
  ];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        backgroundColor: const Color(0xFF07111F),
        titleSpacing: 20,
        title: const Row(
          children: [
            Icon(
              Icons.bolt_rounded,
              color: Color(0xFF168BFF),
              size: 29,
            ),
            SizedBox(width: 9),
            Text(
              'ZPDROID',
              style: TextStyle(
                fontWeight: FontWeight.w800,
                letterSpacing: 1.5,
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            onPressed: () {},
            icon: const Icon(Icons.notifications_none_rounded),
          ),
          const SizedBox(width: 8),
        ],
      ),
      body: SafeArea(
        child: selectedIndex == 0
            ? const DashboardPage()
            : Center(
                child: Text(
                  pageTitles[selectedIndex],
                  style: const TextStyle(
                    fontSize: 22,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
      ),
      bottomNavigationBar: NavigationBar(
        backgroundColor: const Color(0xFF101F33),
        indicatorColor: const Color(0xFF168BFF).withValues(alpha: 0.2),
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
            icon: Icon(Icons.history_rounded),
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

class DashboardPage extends StatelessWidget {
  const DashboardPage({super.key});

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(18),
      children: [
        const Text(
          'Device Overview',
          style: TextStyle(
            fontSize: 23,
            fontWeight: FontWeight.bold,
          ),
        ),
        const SizedBox(height: 5),
        Text(
          'Manage your connected devices',
          style: TextStyle(
            color: Colors.blueGrey.shade200,
            fontSize: 13,
          ),
        ),
        const SizedBox(height: 20),
        Container(
          height: 220,
          decoration: BoxDecoration(
            color: const Color(0xFF10243B),
            borderRadius: BorderRadius.circular(18),
            border: Border.all(
              color: const Color(0xFF168BFF).withValues(alpha: 0.35),
            ),
          ),
          child: const Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                Icons.map_outlined,
                size: 48,
                color: Color(0xFF168BFF),
              ),
              SizedBox(height: 12),
              Text(
                'Live Location Map',
                style: TextStyle(
                  fontSize: 17,
                  fontWeight: FontWeight.bold,
                ),
              ),
              SizedBox(height: 5),
              Text(
                'Map integration will be added next',
                style: TextStyle(
                  color: Colors.white60,
                  fontSize: 12,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 20),
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            color: const Color(0xFF10243B),
            borderRadius: BorderRadius.circular(18),
          ),
          child: const Row(
            children: [
              CircleAvatar(
                backgroundColor: Color(0xFF173D5D),
                child: Icon(
                  Icons.smartphone_rounded,
                  color: Color(0xFF00C8FF),
                ),
              ),
              SizedBox(width: 13),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Connected Device',
                      style: TextStyle(fontWeight: FontWeight.bold),
                    ),
                    SizedBox(height: 5),
                    Text(
                      'No device paired yet',
                      style: TextStyle(
                        color: Colors.white60,
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
              ),
              Icon(
                Icons.circle,
                color: Colors.grey,
                size: 10,
              ),
            ],
          ),
        ),
      ],
    );
  }
}

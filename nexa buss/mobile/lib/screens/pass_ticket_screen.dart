import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/bus_models.dart';
import '../providers/app_state.dart';

class PassTicketScreen extends StatefulWidget {
  const PassTicketScreen({super.key});

  @override
  State<PassTicketScreen> createState() => _PassTicketScreenState();
}

class _PassTicketScreenState extends State<PassTicketScreen> {
  DigitalBusPass? _pass;
  List<DigitalTicket> _tickets = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  Future<void> _loadData() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final api = context.read<AppState>().apiService;
      final pass = await api.fetchMyPass();
      final tickets = await api.fetchTicketHistory();
      if (!mounted) return;
      setState(() {
        _pass = pass;
        _tickets = tickets;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  Future<void> _renewPass() async {
    try {
      final api = context.read<AppState>().apiService;
      final renewed = await api.renewMyPass();
      if (!mounted) return;
      setState(() => _pass = renewed);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Digital Bus Pass renewed successfully!')),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Renewal failed: $e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('Unable to load Pass & Tickets:\n$_error', textAlign: TextAlign.center),
              const SizedBox(height: 12),
              ElevatedButton(onPressed: _loadData, child: const Text('Retry')),
            ],
          ),
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: _loadData,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_pass != null)
            Card(
              elevation: 2,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text('My Digital Bus Pass', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
                        Chip(
                          label: Text(_pass!.status),
                          backgroundColor: _pass!.status == 'ACTIVE' ? Colors.green.shade100 : Colors.red.shade100,
                        ),
                      ],
                    ),
                    const Divider(),
                    Text('Passenger: ${_pass!.passengerName}'),
                    Text('Passenger ID: ${_pass!.passengerId}'),
                    Text('Pass ID: ${_pass!.passCode}', style: const TextStyle(fontWeight: FontWeight.w600)),
                    Text('Type: ${_pass!.passType}'),
                    Text('Days Remaining: ${_pass!.daysRemaining}'),
                    const SizedBox(height: 8),
                    SelectableText(
                      'QR Token: ${_pass!.qrToken}',
                      style: const TextStyle(fontSize: 11, color: Colors.blueGrey),
                    ),
                    const SizedBox(height: 12),
                    ElevatedButton.icon(
                      onPressed: _renewPass,
                      icon: const Icon(Icons.autorenew),
                      label: const Text('Renew Pass (30 Days)'),
                    ),
                  ],
                ),
              ),
            ),
          const SizedBox(height: 16),
          const Text('My Digital Tickets (Demo Payment)', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          if (_tickets.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: Text('No digital tickets booked yet.'),
              ),
            )
          else
            ..._tickets.map(
              (t) => Card(
                child: ListTile(
                  leading: const Icon(Icons.confirmation_number_outlined),
                  title: Text('${t.ticketCode} • Route ${t.routeNumber}'),
                  subtitle: Text('${t.fromStopName} → ${t.toStopName}\n₹${t.fareInr} (${t.paymentMode})'),
                  trailing: Chip(label: Text(t.status)),
                  isThreeLine: true,
                ),
              ),
            ),
        ],
      ),
    );
  }
}

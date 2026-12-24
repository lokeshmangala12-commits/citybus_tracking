🚌 NexaBus --- Live Transit, Simulated in Real Time
<p align="center">
<strong>{=html}See the journey. Track the fleet. Keep the city
moving.</strong>{=html}`
`{=html} A zero-dependency Python
simulation server for a BMTC-inspired bus experience.
</p>
<p align="center">
<img alt="Python 3" src="https://img.shields.io/badge/Python-3.x-3776AB?logo=python&logoColor=white">{=html}
<img alt="Dependencies" src="https://img.shields.io/badge/Dependencies-Zero-brightgreen">{=html}
<img alt="Mode" src="https://img.shields.io/badge/Transit%20Mode-DEMO-orange">{=html}
<img alt="Runtime" src="https://img.shields.io/badge/Runtime-Local%20Simulation-blue">{=html}
</p>
🌆 Welcome aboard
NexaBus is a local, real-time-style public transit simulation built
with Python's standard library. It models Bengaluru BMTC-inspired bus
routes and vehicle movement, then exposes that simulated transit data
through a JSON API and serves the web and admin interfaces.

It is designed for demonstrations, UI development, testing, and
learning. It does not connect to live BMTC systems, real GPS devices,
or real payment services.
✨ What's on board?
  Module                              What it demonstrates
  🛰️ Live fleet simulation            Bus positions, speed, heading,
movement status, traffic notes, and
next-stop estimates

  🗺️ Routes & stops                   Three sample routes, route paths,
stop details, and stop search

  💺 Occupancy insights               Passenger count, capacity,
available seats, and occupancy
category

  🎫 Digital ticketing                Fare estimates, demo ticket
booking, ticket history, and QR
ticket data

  🪪 Digital bus pass                 Demo monthly pass, renewal,
validity, and QR pass data

  📷 QR validation                    Signed QR-token verification,
manual-code validation, and
duplicate-ticket scan handling

  🧑‍✈️ Driver tools                     Driver dashboard, service status,
occupancy updates, and service
reports

  🛠️ Admin data                       Simulation status, fleet/route
statistics, users, drivers, passes,
tickets, scans, and reports
🔔 Notifications                    Demo alerts for bus arrivals,
delays, ticket confirmations, and
service reports
🧭 Sample routes
The server starts with three illustrative Bengaluru routes:
  Route       Journey              Service        Distance       Estimated
duration
  500-D   Hebbal →            Vajra AC         24.5 km          65 min
Central Silk
Board                                        

  335-E   Majestic →          Vajra AC         21.8 km          60 min
Whitefield
TTMC                                         
356-C   Majestic →          Ordinary         19.4 km          55 min
Electronic
City Phase 1
These are demo route records and paths, not a live timetable or
official service feed.
⚡ Get started
Requirements
- Python 3
- No third-party Python packages required
- The project's web/ and admin/ folders for the browser interfaces
1. Get the project files
Place simulate_nexabus.py in your project root. The expected layout
is:
nexabus/
├── simulate_nexabus.py
├── web/
│   └── index.html
└── admin/
    └── index.html
The server looks for the web/ and admin/ folders beside the Python
file. Add your frontend assets to those folders.
2. Start the server
Windows PowerShell
python .\simulate_nexabus.py
macOS / Linux
python3 simulate_nexabus.py
3. Open NexaBus
- Passenger/web portal: http://localhost:8080/
- Admin portal: http://localhost:8080/admin/
- Health check: http://localhost:8080/health
The default port is 8080. To use another port:

Windows PowerShell
$env:PORT = "9000"
python .\simulate_nexabus.py
macOS / Linux
PORT=9000 python3 simulate_nexabus.py
Then open the portal at http://localhost:9000/.
🔌 API map
All API routes use the /api/v1/ prefix and return JSON.
Public / passenger endpoints
  Method                  Endpoint                                Purpose
  GET                   /health                               Server health and
demo-mode indicator

  GET                   /api/v1/live/buses                    Current simulated bus
positions and
live-style fleet data

  GET                   /api/v1/routes                        List configured routes

  GET                   /api/v1/routes/{routeId}              Route, stops, and road
path

  GET                   /api/v1/stops/search?q={query}        Search stops by name

  GET                   /api/v1/stops/{stopId}                Stop details and
available routes;
optional lat and
lng

  GET                   /api/v1/stops/{stopId}/arrivals       Demo arrival
information

  GET                   /api/v1/passes/me                     Current demo user's bus
pass

  POST                  /api/v1/passes/renew                  Renew the demo pass

  GET                   /api/v1/tickets/estimate              Estimate journey
distance and fare

  POST                  /api/v1/tickets/book                  Create a demo ticket

  GET                   /api/v1/tickets/history               List tickets created in
this server session

  GET                   /api/v1/tickets/{ticketId}            Fetch a ticket

  GET                   /api/v1/profile                       Current demo profile

  PATCH                 /api/v1/profile                       Update demo profile
fields

  GET                   /api/v1/profile/journey-history       Journey history derived
from demo tickets

  GET                   /api/v1/favourites                    Sample favourite routes
and stops

  GET                   /api/v1/notifications                 List demo
notifications; optional
type filter
POST                  /api/v1/notifications/mark-all-read   Mark all notifications
as read
Driver / scanner endpoints
These endpoints expect a driver or admin role where the handler enforces
it.
  Method                  Endpoint                     Purpose
  GET                   /api/v1/driver/dashboard   Driver, assigned bus,
stops, scans, and
reports

  POST                  /api/v1/driver/status      Update driver service
status and optional
occupancy

  POST                  /api/v1/driver/report      Submit a demo service
report

  GET                   /api/v1/qr/history         Read scan history
POST                  /api/v1/qr/validate        Validate a QR token or
manual pass/ticket code
Admin endpoints
  Method                  Endpoint                             Purpose
  GET                   /api/v1/admin/status               Demo database/provider
status

  GET                   /api/v1/admin/stats                Fleet, route, stop,
pass, ticket, scan, and
report counts

  GET                   /api/v1/admin/users                Demo users

  GET                   /api/v1/admin/drivers              Demo driver records

  GET                   /api/v1/admin/passes               Demo passes

  GET                   /api/v1/admin/tickets              Demo tickets

  GET                   /api/v1/admin/qr-scans             QR scan records

  GET                   /api/v1/admin/reports              Service reports

  PATCH                 /api/v1/admin/reports/{reportId}   Update a service report
GET                   /api/v1/admin/provider-mode        Confirm demo provider
mode
🧪 Try the API
Check the health endpoint:
curl http://localhost:8080/health
Fetch the simulated fleet:
curl http://localhost:8080/api/v1/live/buses
Search for a stop:
curl "http://localhost:8080/api/v1/stops/search?q=Hebbal"
Book a demo ticket (JSON body):
curl -X POST http://localhost:8080/api/v1/tickets/book \
  -H "Content-Type: application/json" \
  -d '{
    "routeId": "11111111-1111-1111-1111-111111111101",
    "fromStopId": "22222222-2222-2222-2222-222222220101",
    "toStopId": "22222222-2222-2222-2222-222222220105"
  }'
👥 Demo identities
The backend selects a demo user using request headers. If no user header
is supplied, it defaults to the passenger identity.

  Role        x-demo-user        x-demo-role
  Passenger   demo-passenger-1   passenger
Driver      demo-driver-1      driver
Admin       demo-admin-1       admin

Example driver request:
curl http://localhost:8080/api/v1/driver/dashboard \
  -H "x-demo-user: demo-driver-1" \
  -H "x-demo-role: driver"
Example admin request:
curl http://localhost:8080/api/v1/admin/stats \
  -H "x-demo-user: demo-admin-1" \
  -H "x-demo-role: admin"
These headers are only a demo identity switch. They are not
authentication and must not be treated as a security boundary.

⚙️ How the simulation works
1. A background thread advances the bus fleet approximately every 1.2
   seconds.
2. Each bus follows the configured route's coordinate path.
3. The simulation calculates position, heading, speed, and distance to
   the nearest configured stop.
4. Congestion is represented with reduced speed and a delayed movement
   status.
5. Buses pause briefly when they reach configured stops.
6. API handlers read and update shared in-memory state under a thread
   lock.
The server uses Python's built-in http.server, threading, json,
datetime, hashlib, hmac, and other standard-library modules. There
is no package installation step.
🗂️ Project structure
nexabus/
├── simulate_nexabus.py   # Simulation engine, QR utilities, HTTP API, static-file server
├── web/                  # Passenger-facing frontend assets
└── admin/                # Admin frontend assets
⚠️ Demo limitations & security notes
NexaBus is a simulation, not a production transit backend.
- Bus locations, traffic conditions, occupancy, users, passes, and
  routes are sample/demo data.
- Tickets, pass renewals, and fares use demo behavior. The code
  explicitly indicates that no real money is charged.
- State is held in memory. Tickets, scans, reports, and updates are
  lost when the server process restarts.
- The QR signing secret is hard-coded for this demo. Replace it with a
  securely managed secret before any real deployment.
- Demo user/role headers are not real authentication or authorization.
- The server binds to 127.0.0.1 by default, so it listens on the
  local machine.
- CORS responses allow *; review this before exposing the service.
- Use a production-grade server, persistent database, real
  authentication, secret management, validation, and security review
  before deployment.
🧰 Troubleshooting
Port already in use

Set a different PORT value and restart the app.

Portal returns "File not found"

Confirm that web/ and admin/ exist beside simulate_nexabus.py and
contain the expected frontend files. The Python file serves those
folders; it does not generate the frontend assets.

Driver or scanner endpoint returns 403

Send both the appropriate x-demo-user and x-demo-role headers. For
example, use demo-driver-1 with role driver.

My changes disappear after restart

That is expected: this implementation stores application state in memory
and initializes demo data at startup.
<p align="center">
<strong>{=html}🚌 NexaBus`</strong>`{=html}`
`{=html}
<em>{=html}A smarter-looking city ride, powered by a local Python
simulation.</em>{=html}
</p>

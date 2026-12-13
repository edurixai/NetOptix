<div align="center">

<img src="NetOptix.jpeg" alt="NetOptix Banner" width="720" />

# NetOptix

**Real-Time Uptime, Network & Industrial Protocol Monitoring Platform**

[![Node.js](https://img.shields.io/badge/Node.js-Express%20%2B%20WebSocket-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-18%20%2B%20Vite-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Protocols](https://img.shields.io/badge/Protocols-HTTP%20%7C%20Ping%20%7C%20TCP%20%7C%20MQTT%20%7C%20Modbus%20%7C%20EtherNet%2FIP-0ea5e9?style=for-the-badge)](#supported-monitors)

</div>

---

## Overview

**NetOptix** is a full-stack monitoring and observability dashboard built for tracking websites, APIs, network hosts, and industrial/IoT endpoints in real time. It pairs a Node.js + WebSocket monitoring engine with a responsive React dashboard, customizable public status pages, role-based access control, and multi-channel incident notifications.

---

## Key Features

- **Real-Time Dashboard**: Live monitor status, latency metrics, uptime percentages, and incident feeds pushed over WebSockets.
- **SSL/TLS Certificate Inspection**: Automatically tracks certificate validity, issuer, and days remaining on HTTPS endpoints.
- **Multi-Protocol & Plugin Engine**: Supports web, network, and industrial protocols out of the box, plus extensible custom plugins in `backend/plugins/`.
- **Public Status Page & Editor**: Dedicated `/status` view for external stakeholders and `/status/edit` for curating which monitors appear publicly.
- **Comparison & Diagnostics**: Side-by-side monitor comparison (`CompareView`) and built-in internet diagnostics (`InternetDiagnosticsPanel`).
- **Reporting & Exports**: Export monitoring data to Excel (`.xlsx` via `exceljs` / `xlsx`) and send automated daily summary reports.
- **Multi-Channel Alerting**: Instant down/recovery alerts and daily reports via **Email (SMTP)**, **Telegram**, **WhatsApp**, and **Webhooks**.
- **Role-Based Access Control (RBAC)**: Token-authenticated sessions with configurable roles, screen permissions, monitor scopes, and read/write access levels.
- **Adaptive Theme**: Dark and light modes with automatic OS color-scheme detection.

---

## Supported Monitors

| Type | Details |
| :--- | :--- |
| **HTTP / HTTPS** | Custom methods, headers, expected status codes, latency, and SSL/TLS cert monitoring |
| **ICMP Ping** | Host reachability, round-trip latency, packet loss, and jitter statistics |
| **TCP** | Port connectivity and response time checks |
| **MQTT** | Broker connectivity verification |
| **Modbus** | Industrial Modbus TCP endpoint monitoring |
| **EtherNet/IP** | Industrial EtherNet/IP device reachability |
| **Plugins** | Extensible custom checks (includes `backend/plugins/sample-dns.js`) |

---

## Tech Stack

- **Backend**: Node.js, Express (`:6789`), `ws` (WebSockets), `axios`, `mqtt`, `jsmodbus`, `nodemailer`, `cors`
- **Frontend**: React 18, Vite (`:4321` in dev), React Router v6, `lucide-react`, `exceljs`, `xlsx`
- **Persistence**: Local JSON store (`backend/data.json`, auto-bootstrapped on first run)

---

## Quick Start

### Prerequisites

- [Node.js](https://nodejs.org/) (v18+ recommended)
- npm

### 1. Install Dependencies

```bash
# Install backend dependencies
cd backend
npm install

# Install frontend dependencies
cd ../frontend
npm install
```

### 2. Run the Application

#### Option A: Windows Batch Scripts

- **Development mode** (Backend on `:6789` + Vite Frontend on `:4321`):
  ```bat
  start-dev.bat
  ```
- **Production mode** (serves built frontend + API on `:6789`):
  ```bat
  start.bat
  ```

#### Option B: Manual Commands

```bash
# Terminal 1 — Backend (http://localhost:6789)
cd backend
npm start

# Terminal 2 — Frontend Dev Server (http://localhost:4321)
cd frontend
npm run dev
```

To create a production frontend build:

```bash
cd frontend
npm run build
```

---

## Default Credentials

On first startup, if `backend/data.json` does not exist, NetOptix automatically creates a default administrator account:

- **Username**: `admin`
- **Password**: `admin`

> **Note:** Change the default password after your first login in **Settings**.

---

## Project Structure

```text
NetStat/
├── backend/
│   ├── plugins/            # Custom monitor plugins (e.g. sample-dns.js)
│   ├── banner.js           # Startup CLI banner
│   ├── monitor-engine.js   # HTTP, Ping, TCP, MQTT, Modbus, EtherNet/IP & plugin checks
│   ├── notifications.js    # Email, Telegram, WhatsApp & daily report formatting
│   ├── plugin-manager.js   # Dynamic plugin loader
│   ├── scheduler.js        # Interval-based check scheduler
│   ├── server.js           # Express API, auth/RBAC middleware & WebSocket server
│   └── store.js            # JSON state persistence & default auth bootstrap
├── frontend/
│   ├── public/             # Static assets (logo.png)
│   ├── src/
│   │   ├── components/     # Dashboard, MonitorDetail, MonitorForm, CompareView,
│   │   │                   # StatusPage, StatusEditor, SettingsView, Login, etc.
│   │   ├── context/        # AuthContext
│   │   ├── App.jsx         # Routing, theme & WebSocket state
│   │   └── main.jsx
│   ├── index.html
│   └── vite.config.js
├── NetOptix.jpeg           # Project banner
├── start.bat               # Windows production launcher
└── start-dev.bat           # Windows development launcher
```

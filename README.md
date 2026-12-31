# LifeLink: Blood Bank Management System

LifeLink runs a blood bank from the donor's arm to the patient's bed. It checks donors, holds blood back until its tests are clear, finds safe bags for each hospital request, and warns before blood expires.

**Demo:** https://lifelink-hp.vercel.app (every visitor gets a private copy with made-up data)

| Demo role | User ID | Password |
|---|---|---|
| Admin | `admin` | `admin123` |
| Lab staff | `lab` | `lab123` |
| Hospital | `hospital` | `hospital123` |
| Donor | `donor` | `donor123` |

![Dashboard with stock levels for each blood group](docs/dashboard.png)

## What it does

| Area | Details |
|---|---|
| **Donors** | Registration, donation history, and an eligibility check for age, weight, haemoglobin and the days since the last donation |
| **Testing** | Five screening tests for each donation. Nothing enters the stock while a test is open, and reactive blood is discarded |
| **Components** | One donation becomes red cells, platelets and plasma, each with its own shelf life and storage |
| **Stock** | Bag numbers with printable Code 39 barcodes, minimum levels, expiry warnings and the full path of every bag |
| **Requests** | Hospitals ask for blood. The system suggests safe groups only, the soonest expiry first, and staff confirm the cross-match before issue |
| **Shortages** | When the stock is not enough, it lists the donors who are eligible today and safe for that patient |
| **Camps** | Plan donation camps. Donors can join them |
| **Reports** | Monthly flow, wastage by component, hospital demand, and CSV downloads |
| **History** | Every change with the time and the person who made it |

There are four roles: admin, lab staff, hospital and donor. Each one sees only its own pages, and the server checks this again on every call.

| Request with suggested bags | Bag label and history |
|---|---|
| ![Request page](docs/request.png) | ![Bag page](docs/bag.png) |

## Built with

- **Backend:** Python, Flask, SQLite
- **Frontend:** React, TypeScript, Vite
- **Delivery:** Docker, Jenkins, GitHub Actions, Vercel

The backend needs one package, Flask. The charts, blood bag drawings and barcodes are plain SVG, without a chart library.

## Run it

You need Python 3.12 or newer and Node.js 22 or newer.

```bash
git clone https://github.com/Harsh1Prajapati/blood-bank-management.git
cd blood-bank-management
pip install -r requirements.txt
cd frontend && npm ci && npm run build && cd ..
```

**With sample data.** Every visitor gets a private copy, and no account is needed:

```bash
DEMO_MODE=1 python wsgi.py
```

**As a real installation.** Choose a password of at least 8 characters for the first admin, then log in as `admin`:

```bash
ADMIN_PASSWORD=choose-a-password python wsgi.py
```

Open http://127.0.0.1:5000. In PowerShell, set a variable first with `$env:DEMO_MODE = "1"`.

**With Docker:**

```bash
docker build -t lifelink .
docker run -p 5000:5000 -v lifelink-data:/data -e ADMIN_PASSWORD=choose-a-password lifelink
```

### Settings

| Variable | Use |
|---|---|
| `DATABASE_PATH` | Place of the SQLite file. `data/lifelink.db` if not set |
| `ADMIN_PASSWORD` | Password of the first admin, made when there is none |
| `ADMIN_USERNAME` | User ID of the first admin. `admin` if not set |
| `DEMO_MODE` | `1` gives each visitor a private copy with sample data |

## How it is organised

```
lifelink/          Backend
  rules.py         Medical rules: who can receive from whom, eligibility, which bag first
  stock.py         Stock levels and expiry
  routes/          One file for each area of the API
  schema.sql       Tables and constraints
  demo.py          Private copies for the public demo
frontend/src/
  pages/           One file for each page
  parts/           Blood bags, charts, barcode, dialogs
tests/             Rules, every role and the demo
```

Some decisions worth knowing:

- **The rules stand alone.** `rules.py` does not touch the database or the web, so the tests cover every pair of blood groups.
- **Two people cannot take one bag.** Reserving happens in one database transaction that checks the bag again.
- **Logins are kept on the server.** The browser holds a random token in an HttpOnly cookie, and the database stores only its hash. Passwords are hashed too.
- **The demo needs no database server.** Vercel does not keep files, so the visitor's browser holds a compressed copy of their data and gives it back when needed.

## Tests

```bash
pip install -r requirements-dev.txt
ruff check . && pytest
cd frontend && npm run lint && npm test
```

GitHub Actions runs these on every push, then builds the Docker image and starts it. Vercel builds the demo from the main branch, so a push there updates it.

## Limits

This is a software project, not a certified medical system. The rules follow common blood bank practice, but a real blood bank must check them with its own doctors. The names, hospitals and numbers in the demo are invented.

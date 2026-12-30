# LifeLink Blood Bank Management

A Flask web app where people register as blood donors or ask for blood, and an admin reviews every entry.

## Features

**Users**
- Sign up and log in
- Register as a donor
- Ask for blood for a patient or a hospital
- See the latest notice, such as a donation camp

**Admin**
- Approve or delete donors and requests
- See donors by blood group
- Manage users and the notice
- Send an email when an entry is approved (optional)

## Built with

Python, Flask, SQLite, HTML, CSS and JavaScript. A Dockerfile and a Jenkins pipeline are included.

## Run it

```bash
git clone https://github.com/Harsh1Prajapati/blood-bank-management.git
cd blood-bank-management
pip install -r requirements.txt
python app.py
```

Open http://127.0.0.1:5000. The database is created on the first start.

With Docker:

```bash
docker build -t bloodbank-app .
docker run -p 5000:5000 -e ADMIN_PASSWORD=choose-a-password bloodbank-app
```

## Settings

Set these as environment variables. Never write passwords in the code.

| Name | Use |
|---|---|
| `ADMIN_USERNAME` | Admin login name, `admin` if not set |
| `ADMIN_PASSWORD` | Admin password. If not set, a new one is printed at every start |
| `SECRET_KEY` | Keeps logins valid after a restart |
| `SENDER_EMAIL`, `SENDER_PASSWORD` | Gmail address and app password for approval emails |

To run the tests: `pip install pytest`, then `pytest`.

## Credits

Built by [Harsh Prajapati](https://github.com/Harsh1Prajapati) and [Souvik Routh](https://github.com/Souvik-Routh) as a learning project.

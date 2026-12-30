"""Optional emails. Nothing is sent unless SMTP_HOST and SMTP_FROM are set, and never in the demo."""

import os
import smtplib
from email.message import EmailMessage

from flask import current_app

from .db import rows


def hospital(request: dict, subject: str, text: str):
    host, sender = os.environ.get("SMTP_HOST"), os.environ.get("SMTP_FROM")
    if current_app.config["DEMO"] or not host or not sender:
        return
    people = [u["email"] for u in rows("SELECT email FROM users WHERE hospital_id = ? AND active = 1", request["hospital_id"])]
    if not people:
        return
    message = EmailMessage()
    message["Subject"], message["From"], message["To"] = f"LifeLink: {subject}", sender, ", ".join(people)
    message.set_content(f"{text}\n\nRequest R-{request['id']:04d}")
    try:
        with smtplib.SMTP(host, int(os.environ.get("SMTP_PORT", "587")), timeout=10) as server:
            server.starttls()
            if os.environ.get("SMTP_PASSWORD"):
                server.login(os.environ.get("SMTP_USER", sender), os.environ["SMTP_PASSWORD"])
            server.send_message(message)
    except (OSError, smtplib.SMTPException) as error:
        # The blood was already issued. A failed email must not undo that.
        current_app.logger.warning("Email not sent: %s", error)

"""Sending email for Mbunie AI (verification and password-reset codes) through SMTP.

Settings live in config.json under "smtp" (Hostinger: smtp.hostinger.com, port 465, SSL).
The password is never stored in config.json: it is read from the MBUNIE_SMTP_PASSWORD environment
variable or from server/.smtp-password (created by `python3 server/mbunie_server.py --set-smtp-password`).
"""

import os
import smtplib
import ssl
import time
from email.message import EmailMessage
from email.utils import formataddr, make_msgid
from pathlib import Path

HERE = Path(__file__).resolve().parent
PASSWORD_FILE = HERE / ".smtp-password"


class MailError(Exception):
    pass


class Mailer:
    def __init__(self, cfg):
        self.cfg = cfg or {}
        self.debug_file = os.environ.get("MBUNIE_MAIL_DEBUG")  # tests: write emails to a file instead

    def password(self):
        if os.environ.get("MBUNIE_SMTP_PASSWORD"):
            return os.environ["MBUNIE_SMTP_PASSWORD"]
        try:
            return PASSWORD_FILE.read_text().strip()
        except OSError:
            return ""

    @property
    def enabled(self):
        return bool(self.debug_file) or bool(self.cfg.get("host") and self.cfg.get("user") and self.password())

    def send(self, to, subject, text, html=None):
        msg = EmailMessage()
        msg["From"] = formataddr((self.cfg.get("from_name") or "Mbunie AI", self.cfg.get("user") or "noreply@localhost"))
        msg["To"] = to
        msg["Subject"] = subject
        msg["Message-ID"] = make_msgid(domain=(self.cfg.get("user") or "localhost").split("@")[-1])
        msg.set_content(text)
        if html:
            msg.add_alternative(html, subtype="html")
        if self.debug_file:
            with open(self.debug_file, "a", encoding="utf-8") as f:
                f.write(f"--- {time.ctime()} to {to}: {subject}\n{text}\n")
            return
        host, port = self.cfg.get("host"), int(self.cfg.get("port") or 465)
        try:
            ctx = ssl.create_default_context()
            if port == 465:
                with smtplib.SMTP_SSL(host, port, context=ctx, timeout=20) as s:
                    s.login(self.cfg["user"], self.password())
                    s.send_message(msg)
            else:
                with smtplib.SMTP(host, port, timeout=20) as s:
                    s.starttls(context=ctx)
                    s.login(self.cfg["user"], self.password())
                    s.send_message(msg)
        except smtplib.SMTPAuthenticationError:
            raise MailError("The email server rejected the SMTP username or password.")
        except (smtplib.SMTPException, OSError) as e:
            raise MailError(f"Could not send email: {e}")

    def send_code(self, to, code, purpose):
        what = {"verify": ("Confirm your email", "Use this code to confirm your Mbunie AI account:"),
                "reset": ("Reset your password", "Use this code to reset your Mbunie AI password:")}[purpose]
        text = (f"{what[1]}\n\n    {code}\n\nThe code expires in 15 minutes. If you did not ask for it, ignore this email.\n\n"
                "Mbunie AI · Mbunietech")
        html = f"""<div style="font-family:system-ui,Segoe UI,sans-serif;max-width:460px;margin:auto;padding:24px;color:#0b0b0f">
  <h2 style="margin:0 0 8px">{what[0]}</h2><p style="color:#52525b">{what[1]}</p>
  <p style="font-size:30px;font-weight:700;letter-spacing:8px;margin:20px 0;color:#1d4ed8">{code}</p>
  <p style="color:#8b8b95;font-size:13px">The code expires in 15 minutes. If you did not ask for it, ignore this email.</p>
  <p style="color:#8b8b95;font-size:13px">Mbunie AI · Mbunietech</p></div>"""
        self.send(to, f"{code} is your Mbunie AI code", text, html)

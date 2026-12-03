"""Accounts, sessions and token balances for Mbunie AI (SQLite, Python stdlib only).

* Passwords are hashed with scrypt and a per-user salt.
* Sessions are random 256-bit tokens; only their SHA-256 is stored.
* Superadmins are the emails listed in config.json ("superadmins", at most 5). They never spend
  tokens and can use every feature.
* When email (SMTP) is set up, every new account confirms its email with a 6-digit code, and
  forgotten passwords are reset by code. Superadmins can then register on the website too, because
  only the owner of the inbox receives the code. Without email, superadmin passwords are set on the
  server with `python3 server/mbunie_server.py --set-password EMAIL`.
"""

import datetime
import hashlib
import hmac
import re
import secrets
import sqlite3
import threading
import time
import zoneinfo

EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,255}\.[A-Za-z]{2,}$")
SESSION_DAYS = 30
MAX_SUPERADMINS = 5


WINDOW_HOURS = 5
WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
CODE_MINUTES = 15
CODES_PER_HOUR = 5


class AuthError(Exception):
    """A problem to show to the user (wrong password, email taken, no tokens left, ...)."""

    def __init__(self, message, status=400, **extra):
        super().__init__(message)
        self.status = status
        self.extra = extra


def _hash_password(password, salt=None):
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2 ** 14, r=8, p=1, dklen=32)
    return f"scrypt$16384$8$1${salt.hex()}${digest.hex()}"


def _check_password(password, stored):
    try:
        _, n, r, p, salt, digest = stored.split("$")
        test = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=int(n), r=int(r), p=int(p), dklen=32)
        return hmac.compare_digest(test.hex(), digest)
    except (ValueError, TypeError):
        return False


def _sha(token):
    return hashlib.sha256(token.encode()).hexdigest()


class Auth:
    def __init__(self, path, superadmins, signup_tokens, mailer=None, plans=None, limits=None):
        """`plans`: [{id, five_hour, weekly}, ...]. `limits`: {plan, timezone, weekly_reset_day}."""
        self.mailer = mailer
        self.plans = {p["id"]: p for p in (plans or [])}
        self.limits = {"plan": "free", "timezone": "Africa/Dar_es_Salaam", "weekly_reset_day": "tuesday", **(limits or {})}
        self.tz = zoneinfo.ZoneInfo(self.limits["timezone"])
        self.reset_weekday = WEEKDAYS.index(self.limits["weekly_reset_day"].lower())
        self.superadmins = [e.strip().lower() for e in superadmins if e.strip()][:MAX_SUPERADMINS]
        self.signup_tokens = int(signup_tokens)
        self.lock = threading.Lock()
        self.failures = {}  # ip -> [timestamps] of failed logins
        path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("""
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
                password TEXT NOT NULL, tokens INTEGER NOT NULL DEFAULT 0, disabled INTEGER NOT NULL DEFAULT 0,
                created REAL NOT NULL, last_login REAL);
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                created REAL NOT NULL, expires REAL NOT NULL, agent TEXT);
            CREATE TABLE IF NOT EXISTS usage (
                id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                kind TEXT NOT NULL, model TEXT, tokens INTEGER NOT NULL, charged INTEGER NOT NULL, created REAL NOT NULL);
            CREATE INDEX IF NOT EXISTS usage_user ON usage(user_id, created);
            CREATE TABLE IF NOT EXISTS codes (
                email TEXT NOT NULL, purpose TEXT NOT NULL, code_hash TEXT NOT NULL,
                created REAL NOT NULL, expires REAL NOT NULL, attempts INTEGER NOT NULL DEFAULT 0);
        """)
        cols = [r[1] for r in self.db.execute("PRAGMA table_info(users)")]
        if "verified" not in cols:  # accounts created before email verification count as verified
            self.db.execute("ALTER TABLE users ADD COLUMN verified INTEGER NOT NULL DEFAULT 1")
        for col, kind in (("plan", "TEXT"), ("five_hour_limit", "INTEGER"), ("weekly_limit", "INTEGER"),
                          ("window_start", "REAL"), ("usage_reset_at", "REAL")):
            if col not in cols:  # usage limits: a 5-hour window and a weekly allowance
                self.db.execute(f"ALTER TABLE users ADD COLUMN {col} {kind}")
        self.db.commit()
        self.db.execute("PRAGMA foreign_keys=ON")

    # ------------------------------------------------------------ helpers --
    def is_superadmin(self, user):
        return bool(user) and user["email"] in self.superadmins

    def public(self, row):
        """The user as the browser may see it (never the password hash)."""
        if row is None:
            return None
        u = dict(row)
        u.pop("password", None)
        u["role"] = "superadmin" if self.is_superadmin(u) else "user"
        u["unlimited"] = u["role"] == "superadmin"
        u["disabled"] = bool(u["disabled"])
        u["verified"] = bool(u.get("verified", 1))
        return u

    @property
    def email_enabled(self):
        return bool(self.mailer and self.mailer.enabled)

    def _user(self, **where):
        key, value = next(iter(where.items()))
        return self.db.execute(f"SELECT * FROM users WHERE {key} = ?", (value,)).fetchone()

    @staticmethod
    def _clean_email(email):
        email = (email or "").strip().lower()
        if not EMAIL_RE.match(email):
            raise AuthError("Enter a valid email address.")
        return email

    @staticmethod
    def _check_new_password(password):
        if not isinstance(password, str) or len(password) < 8:
            raise AuthError("The password must have at least 8 characters.")
        if len(password) > 200:
            raise AuthError("The password is too long.")

    # ----------------------------------------------------------- accounts --
    def register(self, email, name, password):
        """Creates the account. Returns True when an email code must be entered before signing in."""
        email = self._clean_email(email)
        name = (name or "").strip()[:80] or email.split("@")[0]
        verify = self.email_enabled
        if email in self.superadmins and not verify:
            raise AuthError("This email is reserved. Its password is set on the server.", 403)
        self._check_new_password(password)
        with self.lock:
            row = self._user(email=email)
            if row and row["verified"]:
                raise AuthError("An account with this email already exists. Sign in instead.", 409)
            if row:  # unconfirmed sign-up: whoever proves the inbox owns the account
                self.db.execute("UPDATE users SET name = ?, password = ? WHERE id = ?",
                                (name, _hash_password(password), row["id"]))
            else:
                self.db.execute("INSERT INTO users (email, name, password, tokens, created, verified) VALUES (?, ?, ?, ?, ?, ?)",
                                (email, name, _hash_password(password), self.signup_tokens, time.time(), 0 if verify else 1))
            self.db.commit()
        if verify:
            self.send_code(email, "verify")
        return verify

    # -------------------------------------------------------------- codes --
    def send_code(self, email, purpose):
        email = self._clean_email(email)
        now = time.time()
        with self.lock:
            sent = self.db.execute("SELECT COUNT(*) FROM codes WHERE email = ? AND created > ?", (email, now - 3600)).fetchone()[0]
            if sent >= CODES_PER_HOUR:
                raise AuthError("Too many codes sent to this email. Try again in an hour.", 429)
            code = f"{secrets.randbelow(10 ** 6):06d}"
            self.db.execute("DELETE FROM codes WHERE email = ? AND purpose = ? AND expires < ?", (email, purpose, now + CODE_MINUTES * 60))
            self.db.execute("INSERT INTO codes VALUES (?, ?, ?, ?, ?, 0)",
                            (email, purpose, _sha(code), now, now + CODE_MINUTES * 60))
            self.db.commit()
        try:
            self.mailer.send_code(email, code, purpose)
        except Exception as e:  # MailError or network trouble
            raise AuthError(str(e), 502)

    def _use_code(self, email, purpose, code):
        email = (email or "").strip().lower()
        code = re.sub(r"\D", "", code or "")
        with self.lock:
            row = self.db.execute("SELECT rowid, * FROM codes WHERE email = ? AND purpose = ? AND expires > ? "
                                  "ORDER BY created DESC LIMIT 1", (email, purpose, time.time())).fetchone()
            if not row:
                raise AuthError("The code has expired. Ask for a new one.", 400)
            if row["attempts"] >= 5:
                raise AuthError("Too many wrong codes. Ask for a new one.", 429)
            if not hmac.compare_digest(_sha(code), row["code_hash"]):
                self.db.execute("UPDATE codes SET attempts = attempts + 1 WHERE rowid = ?", (row["rowid"],))
                self.db.commit()
                raise AuthError("That code is not correct.", 400)
            self.db.execute("DELETE FROM codes WHERE email = ? AND purpose = ?", (email, purpose))
            self.db.commit()
        return email

    def verify_email(self, email, code, agent=""):
        email = self._use_code(email, "verify", code)
        with self.lock:
            self.db.execute("UPDATE users SET verified = 1 WHERE email = ?", (email,))
            self.db.commit()
        return self._new_session(self._user(email=email), agent)

    def request_reset(self, email):
        """Sends a reset code when the account exists; says nothing either way (no account probing)."""
        email = self._clean_email(email)
        if not self.email_enabled:
            raise AuthError("Password reset by email is not set up on this server. Ask the administrator.", 503)
        if self._user(email=email):
            self.send_code(email, "reset")

    def reset_with_code(self, email, code, password, agent=""):
        self._check_new_password(password)
        email = self._use_code(email, "reset", code)
        with self.lock:
            self.db.execute("UPDATE users SET password = ?, verified = 1 WHERE email = ?", (_hash_password(password), email))
            self.db.execute("DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = ?)", (email,))
            self.db.commit()
        return self._new_session(self._user(email=email), agent)

    def set_password(self, email, password, name=None):
        """Server-side (CLI): create or update an account, including superadmins."""
        email = self._clean_email(email)
        self._check_new_password(password)
        with self.lock:
            if self._user(email=email):
                self.db.execute("UPDATE users SET password = ?, disabled = 0, verified = 1 WHERE email = ?", (_hash_password(password), email))
            else:
                self.db.execute("INSERT INTO users (email, name, password, tokens, created, verified) VALUES (?, ?, ?, ?, ?, 1)",
                                (email, name or email.split("@")[0], _hash_password(password), self.signup_tokens, time.time()))
            self.db.execute("DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = ?)", (email,))
            self.db.commit()
        return self.public(self._user(email=email))

    def login(self, email, password, ip, agent=""):
        now = time.time()
        recent = [t for t in self.failures.get(ip, []) if now - t < 600]
        if len(recent) >= 8:
            raise AuthError("Too many failed attempts. Wait 10 minutes and try again.", 429)
        email = (email or "").strip().lower()
        row = self._user(email=email) if email else None
        if not row or not _check_password(password or "", row["password"]):
            self.failures[ip] = recent + [now]
            raise AuthError("Wrong email or password.", 401)
        if row["disabled"]:
            raise AuthError("This account has been disabled. Contact the administrator.", 403)
        if not row["verified"]:
            raise AuthError("Confirm your email first: enter the code we sent you.", 403, needs_verification=True)
        self.failures.pop(ip, None)
        return self._new_session(row, agent)

    def _new_session(self, row, agent=""):
        if row["disabled"]:
            raise AuthError("This account has been disabled. Contact the administrator.", 403)
        now = time.time()
        token = secrets.token_urlsafe(32)
        with self.lock:
            self.db.execute("INSERT INTO sessions VALUES (?, ?, ?, ?, ?)",
                            (_sha(token), row["id"], now, now + SESSION_DAYS * 86400, (agent or "")[:200]))
            self.db.execute("UPDATE users SET last_login = ? WHERE id = ?", (now, row["id"]))
            self.db.execute("DELETE FROM sessions WHERE expires < ?", (now,))
            self.db.commit()
        return token, self.public(self._user(id=row["id"]))

    def logout(self, token):
        with self.lock:
            self.db.execute("DELETE FROM sessions WHERE token_hash = ?", (_sha(token or ""),))
            self.db.commit()

    def user_for_session(self, token):
        if not token:
            return None
        row = self.db.execute(
            "SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id "
            "WHERE sessions.token_hash = ? AND sessions.expires > ? AND users.disabled = 0 AND users.verified = 1",
            (_sha(token), time.time())).fetchone()
        return self.public(row)

    # ------------------------------------------------------------- tokens --
    # A 5-hour window starts with the first request after the previous window ended; a weekly allowance
    # resets every week on `weekly_reset_day` at 00:00 local time. Superadmins have no limits.
    def week_start(self, now):
        local = datetime.datetime.fromtimestamp(now, self.tz)
        start = (local - datetime.timedelta(days=(local.weekday() - self.reset_weekday) % 7)).replace(
            hour=0, minute=0, second=0, microsecond=0)
        return start.timestamp()

    def plan_of(self, row):
        return self.plans.get(row["plan"] or self.limits["plan"]) or next(iter(self.plans.values()), {})

    def _used_since(self, user_id, since):
        return self.db.execute("SELECT COALESCE(SUM(charged), 0) FROM usage WHERE user_id = ? AND created >= ?",
                               (user_id, since)).fetchone()[0]

    def usage(self, user, now=None):
        """{unlimited, plan, five_hour: {used, limit, resets_at}, weekly: {...}}; resets_at are Unix times."""
        now = now or time.time()
        row = self._user(id=user["id"])
        plan = self.plan_of(row)
        if self.is_superadmin(user):
            return {"unlimited": True, "plan": "Superadmin"}
        floor = row["usage_reset_at"] or 0
        ws = row["window_start"]
        active = ws is not None and now < ws + WINDOW_HOURS * 3600
        week = self.week_start(now)
        return {
            "unlimited": False,
            "timezone": self.limits["timezone"],
            "plan": plan.get("name", row["plan"] or self.limits["plan"]),
            "plan_id": row["plan"] or self.limits["plan"],
            "five_hour": {"used": self._used_since(row["id"], max(ws, floor)) if active else 0,
                          "limit": row["five_hour_limit"] or plan.get("five_hour", 0),
                          "resets_at": ws + WINDOW_HOURS * 3600 if active else None},
            "weekly": {"used": self._used_since(row["id"], max(week, floor)),
                       "limit": row["weekly_limit"] or plan.get("weekly", 0),
                       "resets_at": week + 7 * 86400},
        }

    def _when(self, ts):
        local = datetime.datetime.fromtimestamp(ts, self.tz)
        today = datetime.datetime.now(self.tz).date()
        day = "today" if local.date() == today else "tomorrow" if local.date() == today + datetime.timedelta(days=1) \
            else local.strftime("%A")
        return f"{day} at {local.strftime('%H:%M')}"

    def require_tokens(self, user):
        if self.is_superadmin(user):
            return
        u = self.usage(user)
        if u["weekly"]["limit"] and u["weekly"]["used"] >= u["weekly"]["limit"]:
            raise AuthError(f"You have used your weekly limit. It resets {self._when(u['weekly']['resets_at'])}.",
                            402, usage=u)
        if u["five_hour"]["limit"] and u["five_hour"]["used"] >= u["five_hour"]["limit"]:
            raise AuthError(f"You have reached your 5-hour limit. It resets {self._when(u['five_hour']['resets_at'])}.",
                            402, usage=u)

    def charge(self, user, tokens, kind, model, started=None):
        """Record usage (superadmins are recorded but not charged) and return the new usage status."""
        tokens = max(0, int(tokens or 0))
        unlimited = self.is_superadmin(user)
        now = time.time()
        with self.lock:
            row = self._user(id=user["id"])
            if not unlimited and (row["window_start"] is None or now >= row["window_start"] + WINDOW_HOURS * 3600):
                # first use after the last window ended: a new 5-hour window starts when this request began
                self.db.execute("UPDATE users SET window_start = ? WHERE id = ?", (min(started or now, now), user["id"]))
            self.db.execute("INSERT INTO usage (user_id, kind, model, tokens, charged, created) VALUES (?, ?, ?, ?, ?, ?)",
                            (user["id"], kind, model, tokens, 0 if unlimited else tokens, now))
            self.db.commit()
        return self.usage(user)

    # -------------------------------------------------------------- admin --
    def list_users(self):
        rows = self.db.execute("""
            SELECT users.*, COALESCE(SUM(usage.tokens), 0) AS used, COUNT(usage.id) AS requests
            FROM users LEFT JOIN usage ON usage.user_id = users.id
            GROUP BY users.id ORDER BY users.created DESC""").fetchall()
        out = []
        for r in rows:
            u = self.public(r)
            u["usage"] = self.usage(u)
            out.append(u)
        return out

    def update_user(self, admin, user_id, disabled=None, name=None, plan=None, five_hour_limit=None,
                    weekly_limit=None, reset_usage=False):
        row = self._user(id=int(user_id))
        if not row:
            raise AuthError("User not found.", 404)
        with self.lock:
            if plan is not None:
                if plan not in self.plans:
                    raise AuthError("Unknown plan.", 400)
                self.db.execute("UPDATE users SET plan = ? WHERE id = ?", (plan, row["id"]))
            if five_hour_limit is not None:  # 0 or empty = use the plan's limit
                self.db.execute("UPDATE users SET five_hour_limit = ? WHERE id = ?", (int(five_hour_limit) or None, row["id"]))
            if weekly_limit is not None:
                self.db.execute("UPDATE users SET weekly_limit = ? WHERE id = ?", (int(weekly_limit) or None, row["id"]))
            if reset_usage:
                self.db.execute("UPDATE users SET usage_reset_at = ?, window_start = NULL WHERE id = ?", (time.time(), row["id"]))
            if disabled is not None:
                if disabled and row["email"] in self.superadmins:
                    raise AuthError("A superadmin cannot be disabled from the website.", 403)
                self.db.execute("UPDATE users SET disabled = ? WHERE id = ?", (1 if disabled else 0, row["id"]))
                if disabled:
                    self.db.execute("DELETE FROM sessions WHERE user_id = ?", (row["id"],))
            if name is not None:
                self.db.execute("UPDATE users SET name = ? WHERE id = ?", (str(name).strip()[:80] or row["name"], row["id"]))
            self.db.commit()
        return self.public(self._user(id=row["id"]))

    def reset_password(self, user_id):
        row = self._user(id=int(user_id))
        if not row:
            raise AuthError("User not found.", 404)
        if row["email"] in self.superadmins:
            raise AuthError("Superadmin passwords are changed on the server only.", 403)
        temp = secrets.token_urlsafe(9)
        with self.lock:
            self.db.execute("UPDATE users SET password = ? WHERE id = ?", (_hash_password(temp), row["id"]))
            self.db.execute("DELETE FROM sessions WHERE user_id = ?", (row["id"],))
            self.db.commit()
        return temp

    def delete_user(self, user_id):
        row = self._user(id=int(user_id))
        if not row:
            raise AuthError("User not found.", 404)
        if row["email"] in self.superadmins:
            raise AuthError("A superadmin cannot be deleted from the website.", 403)
        with self.lock:
            self.db.execute("DELETE FROM users WHERE id = ?", (row["id"],))
            self.db.commit()

    def change_password(self, user, old, new):
        row = self._user(id=user["id"])
        if not _check_password(old or "", row["password"]):
            raise AuthError("The current password is not correct.", 401)
        self._check_new_password(new)
        with self.lock:
            self.db.execute("UPDATE users SET password = ? WHERE id = ?", (_hash_password(new), row["id"]))
            self.db.commit()

    def stats(self):
        day = time.time() - 86400
        q = lambda sql, *a: self.db.execute(sql, a).fetchone()[0]
        return {
            "users": q("SELECT COUNT(*) FROM users"),
            "active_today": q("SELECT COUNT(DISTINCT user_id) FROM usage WHERE created > ?", day),
            "tokens_today": q("SELECT COALESCE(SUM(tokens), 0) FROM usage WHERE created > ?", day),
            "tokens_total": q("SELECT COALESCE(SUM(tokens), 0) FROM usage"),
            "superadmins": self.superadmins,
        }

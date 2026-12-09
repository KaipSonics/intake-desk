"""KaipSonics Intake Desk. Python 3.10+, standard library."""
import argparse
import json
import os
import re
import sqlite3
import sys
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import Request, urlopen

LIVE = os.environ.get("DESK_MODE", "mock")
if LIVE not in {"mock", "live"}:
    raise SystemExit("DESK_MODE must be mock or live")
DB = os.environ.get("DESK_DB", f"desk-{LIVE}.sqlite")
CATEGORIES = {"sales", "support", "other"}


def connect():
    db = sqlite3.connect(DB, timeout=15)
    db.row_factory = sqlite3.Row
    db.execute("""CREATE TABLE IF NOT EXISTS leads (
        id INTEGER PRIMARY KEY, email TEXT UNIQUE, message TEXT, category TEXT,
        state TEXT, crm_id TEXT, mode TEXT)""")
    return db


def post(url, payload, headers=None):
    if not url.startswith("https://"):
        raise ValueError("HTTPS required")
    request = Request(url, json.dumps(payload).encode(),
                      {"Content-Type": "application/json", **(headers or {})})
    with urlopen(request, timeout=15) as response:
        return json.load(response)


def classify(message):
    if LIVE == "mock":
        return ("sales", .95) if "смет" in message.lower() else ("other", .4)
    result = post(os.environ["LLM_URL"], {
        "model": os.environ["LLM_MODEL"],
        "messages": [{"role": "system", "content": "Classify the user text. Return JSON with category sales, support or other and numeric confidence 0..1."},
                     {"role": "user", "content": message}],
        "response_format": {"type": "json_object"}
    }, {"Authorization": "Bearer " + os.environ["LLM_KEY"]})
    data = json.loads(result["choices"][0]["message"]["content"])
    category, score = data["category"], float(data["confidence"])
    if category not in CATEGORIES or not 0 <= score <= 1:
        raise ValueError("Invalid classification")
    return category, score


def intake(data):
    email = data["email"].strip().lower()
    message = data["message"].strip()
    if len(email) > 254 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) or not 1 <= len(message) <= 3000:
        raise ValueError("Invalid email or message")
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        old = db.execute("SELECT id,mode FROM leads WHERE email=?", (email,)).fetchone()
        if old:
            if old["mode"] != LIVE:
                raise ValueError("Use a separate database per mode")
            return {"state": "duplicate", "id": old["id"]}
        try:
            category, confidence = classify(message)
        except Exception:
            category, confidence = "other", 0
        state = "draft" if confidence >= .8 else "review"
        lead = db.execute("INSERT INTO leads(email,message,category,state,mode) VALUES(?,?,?,?,?)",
                          (email, message, category, state, LIVE)).lastrowid
        return {"id": lead, "state": state, "category": category}


def approve(lead, correction=None, simulate=False):
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT * FROM leads WHERE id=? AND mode=?", (lead, LIVE)).fetchone()
        if row is None:
            raise ValueError("Unknown lead")
        if row["state"] not in {"draft", "review", "crm_error"}:
            return {"state": row["state"], "crm_id": row["crm_id"]}
        if row["state"] == "review" and correction not in CATEGORIES:
            raise ValueError("Select a category after reviewing the message")
        category = correction or row["category"]
        if category not in CATEGORIES:
            raise ValueError("Invalid category")
        fields = {"TITLE": f"Intake #{lead} · {category}", "COMMENTS": row["message"],
                  "EMAIL": [{"VALUE": row["email"], "VALUE_TYPE": "WORK"}]}
        # Commit before sending. An interrupted or ambiguous write requires reconciliation.
        db.execute("UPDATE leads SET state='reconcile', category=? WHERE id=?", (category, lead))
        db.commit()
        crm_id = None
        if LIVE == "mock":
            state = "crm_error" if simulate else "sent"
            crm_id = None if simulate else f"MOCK-{lead}"
        else:
            state = "reconcile"
            try:
                response = post(os.environ["BITRIX_WEBHOOK"].rstrip("/") + "/crm.lead.add.json", {"fields": fields})
                if response.get("error"):
                    state = "crm_error"
                elif str(response.get("result", "")).isdigit():
                    state, crm_id = "sent", str(response["result"])
            except Exception:
                pass
        db.execute("UPDATE leads SET state=?,crm_id=? WHERE id=?", (state, crm_id, lead))
        return {"state": state, "crm_id": crm_id}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        if self.path != "/intake":
            return self.send_error(404)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 1 <= length <= 20000:
                raise ValueError()
            result = intake(json.loads(self.rfile.read(length)))
            code = 200
        except (KeyError, ValueError, TypeError, AttributeError):
            code, result = 400, {"error": "Expected email and message"}
        except sqlite3.Error:
            code, result = 503, {"error": "Database unavailable"}
        body = json.dumps(result).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("serve")
    sub.add_parser("list")
    p = sub.add_parser("approve")
    p.add_argument("id", type=int)
    p.add_argument("--category", choices=sorted(CATEGORIES))
    p.add_argument("--simulate-failure", action="store_true")
    args = parser.parse_args()
    if args.cmd == "serve":
        ThreadingHTTPServer((os.getenv("DESK_BIND", "127.0.0.1"), 8765), Handler).serve_forever()
    elif args.cmd == "list":
        with closing(connect()) as db:
            print(json.dumps([dict(r) for r in db.execute("SELECT * FROM leads WHERE mode=? ORDER BY id", (LIVE,))], ensure_ascii=False, indent=2))
    else:
        try:
            print(json.dumps(approve(args.id, args.category, args.simulate_failure)))
        except ValueError as error:
            sys.exit(str(error))


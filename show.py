"""Run the isolated mock walkthrough and check its observable results."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
from urllib.request import Request, urlopen
from http.server import ThreadingHTTPServer

def run():
    with tempfile.TemporaryDirectory() as work:
        os.environ.update(DESK_DB=str(Path(work) / "demo.sqlite"), DESK_MODE="mock")
        import desk
        with ThreadingHTTPServer(("127.0.0.1", 0), desk.Handler) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            def submit(email, message):
                req = Request(f"http://127.0.0.1:{server.server_port}/intake",
                              json.dumps(dict(email=email, message=message)).encode(),
                              {"Content-Type": "application/json"})
                with urlopen(req) as response:
                    return json.load(response)
            def operator(*args, ok=True):
                cmd = [sys.executable, str(Path(__file__).with_name("desk.py")), *args]
                result = subprocess.run(cmd, capture_output=True, text=True)
                if not ok:
                    assert result.returncode and "Select a category" in result.stderr
                    return
                result.check_returncode()
                return json.loads(result.stdout)
            try:
                first = submit("studio@example.test", "Нужна смета на ремонт студии")
                assert first["state"] == "draft"
                print("01  Смета на ремонт → черновик", first)
                duplicate = submit("Studio@example.test", "Повтор запроса")
                assert duplicate == {"state":"duplicate","id":first["id"]}
                print("02  Повторное письмо → существующая заявка", duplicate)
                review = submit("orbit@example.test", "Можно подробнее?")
                assert review["state"] == "review"
                print("03  Неясное обращение → выбор категории", review)
                operator("approve","2",ok=False)
                assert all(r["crm_id"] is None for r in operator("list"))
                confirmed = operator("approve","2","--category","support")
                assert confirmed["state"] == "sent"
                print("04  Оператор выбрал support → подтверждено", confirmed)
                failed = operator("approve","1","--simulate-failure")
                assert failed["state"] == "crm_error"
                print("05  Имитатор CRM отклонил запись", failed)
                sent = operator("approve","1")
                assert sent["state"] == "sent" and sent == operator("approve","1")
                print("06  Повтор после отказа → одна карточка", sent)
            finally:
                server.shutdown()
                thread.join()

if __name__ == "__main__":
    run()


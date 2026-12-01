"""Serve browser fixtures on loopback with room for concurrent asset connections."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
import threading
import urllib.parse
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class DeferredMedia:
    def __init__(self, manifest, directory):
        config = json.loads(Path(manifest).read_text())
        self.base = config["baseUrl"].rstrip("/")
        source = urllib.parse.urlsplit(self.base)
        if source.username or source.password or not (
            source.scheme == "https" or
            (source.scheme == "http" and source.hostname in {"127.0.0.1", "localhost"})
        ):
            raise ValueError("Unsafe media origin")
        self.objects = config["objects"]
        if any(not path.startswith("/games/media/") or ".." in Path(path).parts or
               not re.fullmatch(r"[0-9a-f]{40}", oid)
               for path, oid in self.objects.items()):
            raise ValueError("Unsafe media manifest")
        self.directory = Path(directory).resolve()
        self.locks = {path: threading.Lock() for path in self.objects}
        self.verified = set()

    def ensure(self, path):
        if path not in self.objects:
            return
        target = (self.directory / path.lstrip("/")).resolve()
        if not target.is_relative_to(self.directory):
            raise ValueError("Media path escaped its directory")
        with self.locks[path]:
            if path in self.verified:
                return
            existing = target.is_file()
            if existing:
                data = target.read_bytes()
            else:
                url = self.base + urllib.parse.quote(path, safe="/")
                with urllib.request.urlopen(url, timeout=30) as response:
                    data = response.read()
            payload = b"blob " + str(len(data)).encode() + b"\0" + data
            if hashlib.sha1(payload).hexdigest() != self.objects[path]:
                raise ValueError("Media did not match the tested Git tree")
            if existing:
                self.verified.add(path)
                return
            target.parent.mkdir(parents=True, exist_ok=True)
            temporary = None
            try:
                with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as output:
                    temporary = output.name
                    output.write(data)
                os.replace(temporary, target)
                temporary = None
                self.verified.add(path)
            finally:
                if temporary is not None:
                    os.unlink(temporary)


class FixtureServer(ThreadingHTTPServer):
    request_queue_size = 128


class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    # Headers and small module bodies are separate writes. Send both immediately
    # instead of waiting for the peer's delayed ACK on persistent connections.
    disable_nagle_algorithm = True

    def send_head(self):
        if self.server.media is not None:
            try:
                self.server.media.ensure(urllib.parse.unquote(urllib.parse.urlsplit(self.path).path))
            except Exception as error:
                self.log_error("Verified media request failed: %s", error)
                self.send_error(502, "Fixture media unavailable")
                return None
        return super().send_head()


parser = argparse.ArgumentParser()
parser.add_argument("port", type=int)
parser.add_argument("--directory", default="dist")
args = parser.parse_args()
with FixtureServer(("127.0.0.1", args.port), partial(Handler, directory=args.directory)) as server:
    manifest = os.environ.get("CI_MEDIA_MANIFEST")
    server.media = DeferredMedia(manifest, args.directory) if manifest else None
    print(f"http://127.0.0.1:{server.server_port}", flush=True)
    print(f"Fixture backlog={FixtureServer.request_queue_size}; standard backlog={ThreadingHTTPServer.request_queue_size}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass

"""Serve only one static beta candidate from loopback. Opaque frames require public-static CORS."""
import argparse,functools
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit,unquote
p=argparse.ArgumentParser();p.add_argument('--dir',type=Path,required=True);p.add_argument('--port',type=int,default=18839);a=p.parse_args()
base=a.dir.resolve()
assert (base/'version.json').is_file() and (base/'reader-template.json').is_file()
class Handler(SimpleHTTPRequestHandler):
 def _allowed(self):
    s=unquote(urlsplit(self.path).path)
    if not s.startswith('/beta/') or self.headers.get('Host')!=f'127.0.0.1:{a.port}':return False
    f=(base/s[len('/beta/'):]).resolve()
    return f.is_relative_to(base) and (f.is_file() or (f==base and s=='/beta/'))
 def do_GET(self):
    if not self._allowed():self.send_error(404);return
    super().do_GET()
 def do_HEAD(self):
    if not self._allowed():self.send_error(404);return
    super().do_HEAD()
 def translate_path(self,url):
    return str((base/unquote(urlsplit(url).path)[len('/beta/'):]).resolve())
 def end_headers(self):
    self.send_header('Access-Control-Allow-Origin','*');self.send_header('Cache-Control','no-store');super().end_headers()
print(f'http://127.0.0.1:{a.port}/beta/',flush=True)
ThreadingHTTPServer(('127.0.0.1',a.port),Handler).serve_forever()

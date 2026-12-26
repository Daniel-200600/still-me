"""Shows the site on this computer: python tools/serve.py [port] [folder], then open http://localhost:8000
Like "python -m http.server", but it sends the headers written in site/_headers, as a host such as Cloudflare Pages does. They let the browser use several cores, and they refuse every connection to other sites, except to load the engine and the fonts."""
import fnmatch, functools, http.server, pathlib, sys

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000; folder = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else pathlib.Path(__file__).resolve().parent.parent / "site"
def read_rules(file):
    rules, pattern = [], None                                                     # [(path pattern, header, value)]
    for line in file.read_text().splitlines():
        if line.startswith("/"): pattern = line.strip()
        elif ":" in line: rules.append((pattern, *(part.strip() for part in line.split(":", 1))))
    return rules

class Site(http.server.SimpleHTTPRequestHandler):
    rules = []
    def headers_for(self, path): return [(name, value) for pattern, name, value in self.rules if fnmatch.fnmatch(path, pattern)]
    def end_headers(self):
        for name, value in self.headers_for(self.path.split("?")[0]): self.send_header(name, value)
        super().end_headers()

def serve(handler): print(f"http://localhost:{port}", flush=True); http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(handler, directory=str(folder))).serve_forever()
if __name__ == "__main__": Site.rules = read_rules(folder / "_headers"); serve(Site)

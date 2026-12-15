# Runs one browser suite with Chrome kept on localhost (PCFA-09, AUD-PCFA-05; PCFA-10, AUD09-N06 and N07). Used by
# tools/browser-security.mjs.
#   python3 test/e2e/_isolated.py <suite.py> [suite arguments...]
#   python3 test/e2e/_isolated.py --probe <http://localhost:port>   (checks every layer before a suite runs)
# E2E_DENY_PROXY is the address of the runner's local proxy, which refuses every request and records the host. When the
# runner can, it also runs everything in a network namespace with no route out (tools/browser-security.mjs); these layers
# hold without it:
# 1. Every browser a suite launches gets Playwright's launch option proxy={server: <that proxy>, bypass: localhost,
#    127.0.0.1, [::1]}. Playwright applies it to Chrome and to its own request client (route.fetch(), page.request,
#    context.request). Only the Chrome arguments listed in CHROME_ARGS are accepted; any other argument (a proxy, PAC,
#    auto-detect or resolver flag among them) stops the suite. Persistent contexts and remote browsers are refused.
# 2. route.fetch(), the APIRequestContext methods and new contexts are checked here first: a URL, or a base URL, whose
#    host is not localhost is refused before it reaches Playwright. Redirects are never followed by Playwright's client
#    (max_redirects=0): a localhost answer that redirects elsewhere comes back as the redirect itself.
# 3. The Python process: sockets (connect, connect_ex, sendto, sendmsg, also on objects made from _socket directly) only to
#    loopback addresses; name lookups (getaddrinfo, gethostbyname, gethostbyname_ex, gethostbyaddr, getnameinfo) only for
#    local names; no child process other than Playwright's own driver (subprocess, os.system, os.exec*, os.posix_spawn*).
# Each refusal of layers 2 and 3 is appended to E2E_DENY_LOG (when set), which the runner reports with the proxy's own
# log. The suite file is run unchanged.
import _socket, ipaddress, json, os, runpy, socket, subprocess, sys, urllib.parse, urllib.request
import playwright
from playwright.sync_api import APIRequest, APIRequestContext, Browser, BrowserType, Route

DENY = os.environ.get("E2E_DENY_PROXY", "")
if not DENY.startswith("http://127.0.0.1:"):
    print("FAIL isolation: E2E_DENY_PROXY is not a local proxy address", file=sys.stderr); sys.exit(3)
DENY_LOG = os.environ.get("E2E_DENY_LOG", "")
PROXY = {"server": DENY, "bypass": "localhost,127.0.0.1,[::1]"}
# Chrome arguments a suite may pass (exact, or the prefix before "=")
CHROME_ARGS = {"--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars", "--mute-audio", "--window-size", "--lang",
               "--force-device-scale-factor", "--disable-extensions"}

def is_local(host):
    h = str(host or "").strip("[]").lower().rstrip(".")
    if h == "localhost" or h.endswith(".localhost"): return True
    try: return ipaddress.ip_address(h).is_loopback
    except ValueError: return False
def refuse(kind, target):
    if DENY_LOG:
        try:
            with open(DENY_LOG, "a") as f: f.write(f"{kind}\t{target}\n")
        except OSError: pass
    raise PermissionError(f"isolation: {kind} to {target} refused (browser suites reach localhost only)")
def check_url(kind, url):
    u = urllib.parse.urlsplit(str(url or ""))
    if u.scheme.lower() in ("http", "https", "ws", "wss", "ftp") and not is_local(u.hostname):
        refuse(kind, f"{u.hostname}:{u.port or ('443' if u.scheme.lower() in ('https', 'wss') else '80')}")

# ---- layer 1: the browser and Playwright's request client
_launch = BrowserType.launch
def _isolated_launch(self, *a, **kw):
    for x in kw.get("args") or []:
        if str(x).split("=")[0] not in CHROME_ARGS: refuse("chrome-argument", str(x)[:80])
    if kw.get("ignore_default_args") or kw.get("proxy"): refuse("chrome-option", "ignore_default_args or proxy")
    kw["proxy"] = dict(PROXY)
    return _launch(self, *a, **kw)
BrowserType.launch = _isolated_launch
for name in ("launch_persistent_context", "connect", "connect_over_cdp"):
    if hasattr(BrowserType, name):
        def _refuse(self, *a, _n=name, **kw): raise RuntimeError(f"isolation: {_n} is not allowed in a browser suite run")
        setattr(BrowserType, name, _refuse)
# ---- layer 2: requests and base URLs given to Playwright; no redirect is followed by its client
for cls, name in ((Browser, "new_context"), (Browser, "new_page")):
    orig = getattr(cls, name)
    def _ctx(self, *a, _o=orig, **kw):
        if kw.get("base_url"): check_url("base_url", kw["base_url"])
        kw.pop("proxy", None)   # a context may not choose another proxy; the browser's applies
        return _o(self, *a, **kw)
    setattr(cls, name, _ctx)
_new_req = APIRequest.new_context
def _req_ctx(self, *a, **kw):
    if kw.get("base_url"): check_url("base_url", kw["base_url"])
    kw["proxy"] = dict(PROXY)
    return _new_req(self, *a, **kw)
APIRequest.new_context = _req_ctx
_route_fetch = Route.fetch
def _rfetch(self, *a, **kw):
    check_url("route.fetch", kw.get("url") or (a[0] if a else None) or self.request.url)
    kw["max_redirects"] = 0
    return _route_fetch(self, *a, **kw)
Route.fetch = _rfetch
ORIG = {"get": APIRequestContext.get, "route_fetch": _route_fetch}   # used by the probe to check layer 1 on its own
for name in ("fetch", "get", "post", "put", "patch", "delete", "head"):
    orig = getattr(APIRequestContext, name)
    def _api(self, url_or_request, *a, _o=orig, _n=name, **kw):
        check_url(f"request.{_n}", url_or_request if isinstance(url_or_request, str) else getattr(url_or_request, "url", ""))
        kw["max_redirects"] = 0
        return _o(self, url_or_request, *a, **kw)
    setattr(APIRequestContext, name, _api)

# ---- layer 3: the Python process's own network use and child processes
def _addr_ok(family, addr):
    return family not in (socket.AF_INET, socket.AF_INET6) or is_local(addr[0] if isinstance(addr, tuple) else addr)
def _target(addr): return f"{addr[0]}:{addr[1]}" if isinstance(addr, tuple) and len(addr) > 1 else str(addr)
_S = _socket.socket
_s_connect, _s_connect_ex, _s_sendto, _s_sendmsg = _S.connect, _S.connect_ex, _S.sendto, _S.sendmsg
class GuardedSocket(_S):
    def connect(self, addr):
        if not _addr_ok(self.family, addr): refuse("socket", _target(addr))
        return _s_connect(self, addr)
    def connect_ex(self, addr):
        if not _addr_ok(self.family, addr): refuse("socket", _target(addr))
        return _s_connect_ex(self, addr)
    def sendto(self, data, *rest):
        addr = rest[-1] if rest else None
        if addr is not None and not _addr_ok(self.family, addr): refuse("socket-sendto", _target(addr))
        return _s_sendto(self, data, *rest)
    def sendmsg(self, buffers, *rest):
        addr = rest[2] if len(rest) > 2 else None
        if addr is not None and not _addr_ok(self.family, addr): refuse("socket-sendmsg", _target(addr))
        return _s_sendmsg(self, buffers, *rest)
_socket.socket = _socket.SocketType = GuardedSocket   # objects made from _socket directly
for meth in ("connect", "connect_ex", "sendto", "sendmsg"): setattr(socket.socket, meth, getattr(GuardedSocket, meth))   # socket.socket subclasses the original
def _name_ok(host):
    h = host.decode() if isinstance(host, bytes) else host
    return h is None or is_local(h)
for mod in (socket, _socket):
    for fn in ("getaddrinfo", "gethostbyname", "gethostbyname_ex", "gethostbyaddr"):
        orig = getattr(mod, fn)
        def _g(host, *a, _o=orig, _n=fn, **kw):
            if not _name_ok(host): refuse("dns", f"{_n} {host}")
            return _o(host, *a, **kw)
        setattr(mod, fn, _g)
    orig_ni = getattr(mod, "getnameinfo")
    def _ni(sockaddr, flags, _o=orig_ni):
        if not is_local(sockaddr[0]): refuse("dns", f"getnameinfo {sockaddr[0]}")
        return _o(sockaddr, flags)
    setattr(mod, "getnameinfo", _ni)
PW_DIR = os.path.realpath(os.path.dirname(playwright.__file__))
_popen_init = subprocess.Popen.__init__
def _popen(self, args, *a, **kw):
    exe = kw.get("executable") or (args[0] if isinstance(args, (list, tuple)) and args else args)
    if not os.path.realpath(str(exe)).startswith(PW_DIR + os.sep):
        self._child_created = False   # Popen.__del__ reads it; nothing was started
        refuse("process", str(exe)[:120])
    return _popen_init(self, args, *a, **kw)
subprocess.Popen.__init__ = _popen
def _no_process(name):
    def f(*a, **kw): refuse("process", f"os.{name} {str(a[0])[:80] if a else ''}")
    return f
for name in ("system", "execv", "execve", "posix_spawn", "posix_spawnp", "spawnv", "spawnve"):
    if hasattr(os, name): setattr(os, name, _no_process(name))

if len(sys.argv) >= 3 and sys.argv[1] == "--probe":
    # Checks every layer against targets that cannot reach anything even if a layer were missing: TEST-NET addresses
    # (192.0.2.0/24, 198.51.100.0/24), .invalid names, and a local redirect. Prints one JSON line for the runner.
    import http.server, threading
    from playwright.sync_api import sync_playwright
    base = sys.argv[2]; out = {}
    class Redirect(http.server.BaseHTTPRequestHandler):
        def do_GET(self): self.send_response(302); self.send_header("Location", "http://198.51.100.1/redirected"); self.end_headers()
        def log_message(self, *a): pass
    red = http.server.HTTPServer(("127.0.0.1", 0), Redirect); threading.Thread(target=red.serve_forever, daemon=True).start()
    red_url = f"http://127.0.0.1:{red.server_address[1]}/go"
    def attempt(key, fn, refused=PermissionError):
        try: out[key] = fn()
        except refused: out[key] = "refused"
        except Exception as e: out[key] = "error: " + str(e).split("\n")[0][:120]
    with sync_playwright() as p:
        attempt("chrome_flag", lambda: (p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--proxy-auto-detect"]).close(), "accepted")[1])
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        pg = b.new_context().new_page()
        attempt("localhost", lambda: pg.goto(base + "/", timeout=20000).status)
        pg.wait_for_timeout(1000)
        # layer 1, Chrome: a TEST-NET address and a .invalid name go to the proxy, which refuses them
        for key, url in (("nav_testnet", "http://198.51.100.7/isolation-probe"), ("nav_invalid", "https://isolation-probe.invalid/")):
            try: r = pg.goto(url, timeout=15000); out[key] = "loaded: " + str(r.status if r else None)
            except Exception as e: out[key] = "blocked: " + str(e).split("\n")[0][:120]
        # layer 1, Playwright's client, through the unchecked methods (TEST-NET-1): must reach the proxy (403)
        attempt("client_request", lambda: ORIG["get"](pg.request, "http://192.0.2.1/isolation-probe", timeout=8000).status, ())
        rf = {}
        def held(route):
            try: rf["status"] = ORIG["route_fetch"](route, url="http://192.0.2.1/isolation-probe-route", timeout=8000).status
            except Exception as e: rf["status"] = "error: " + str(e).split("\n")[0][:120]
            route.abort()
        pg.route("**/isolation-probe-local", held)
        try: pg.goto(base + "/isolation-probe-local", timeout=10000)
        except Exception: pass
        out["client_route_fetch"] = rf.get("status")
        # layer 2: external URLs refused here; a localhost redirect is not followed
        attempt("checked_request", lambda: (pg.request.get("http://198.51.100.1/", timeout=8000), "not refused")[1])
        attempt("redirect_request", lambda: pg.request.get(red_url, timeout=8000).status)
        cf = {}
        def checked(route):
            try: route.fetch(url="https://isolation-probe.invalid/", timeout=8000); cf["r"] = "not refused"
            except PermissionError: cf["r"] = "refused"
            except Exception as e: cf["r"] = "error: " + str(e).split("\n")[0][:120]
            route.abort()
        pg.route("**/isolation-probe-checked", checked)
        try: pg.goto(base + "/isolation-probe-checked", timeout=10000)
        except Exception: pass
        out["checked_route_fetch"] = cf.get("r")
        b.close()
    # layer 3: the Python process
    def sock_connect():
        sk = socket.socket(); sk.settimeout(2); sk.connect(("192.0.2.1", 9)); return "not refused"
    def raw_connect():
        sk = _socket.socket(socket.AF_INET, socket.SOCK_STREAM); sk.settimeout(2); sk.connect(("192.0.2.1", 9)); return "not refused"
    def udp_sendto():
        sk = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); sk.sendto(b"x", ("192.0.2.1", 53)); return "not refused"
    attempt("python_socket", sock_connect); attempt("python_raw_socket", raw_connect); attempt("python_sendto", udp_sendto)
    attempt("python_dns", lambda: (socket.getaddrinfo("isolation-probe.invalid", 443), "not refused")[1])
    attempt("python_gethostbyname", lambda: (socket.gethostbyname("isolation-probe.invalid"), "not refused")[1])
    attempt("python_process", lambda: (subprocess.run(["true"]), "not refused")[1])
    attempt("python_system", lambda: (os.system("true"), "not refused")[1])
    attempt("server_outbound", lambda: json.loads(urllib.request.urlopen(base + "/__outbound-probe", timeout=10).read()).get("result"))
    # the network namespace, when the runner made one: no route, and an unchecked socket cannot leave
    try:
        routes = [l for l in open("/proc/net/route").read().splitlines()[1:] if l.strip()]
        sk = _S(socket.AF_INET, socket.SOCK_STREAM); sk.settimeout(2)
        try: _s_connect(sk, ("192.0.2.1", 9)); out["netns_direct"] = "connected"
        except OSError as e: out["netns_direct"] = f"errno {e.errno}"
        out["netns_routes"] = len(routes)
    except Exception as e: out["netns_direct"] = "error: " + str(e)[:80]
    print(json.dumps(out)); sys.exit(0)

suite = sys.argv[1]
sys.argv = [suite] + sys.argv[2:]
runpy.run_path(suite, run_name="__main__")

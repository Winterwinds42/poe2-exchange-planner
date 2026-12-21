#!/usr/bin/env python3
"""Gear check: collect items you copy in the game and show which are worth a price check.

    python -I tools/gear_check.py              (or double-click "Gear check.cmd")
    python -I tools/gear_check.py --no-browser  don't open the page
    python -I tools/gear_check.py --port 8742   use this port (default: the first free one from 8742)

While it runs:
  - it watches the Windows clipboard. When the clipboard holds a Copied item (text that starts with
    "Item Class:", which is what the game copies when you hover an item and press Ctrl+Alt+C), it adds it to
    the Copied list in tools/cache/gear-check-items.json. Anything else on the clipboard is ignored: never
    stored, never shown.
  - it serves the Gear check page at http://127.0.0.1:<port>/ (this PC only), which reads the Copied list,
    the Build needs (tools/cache/gear-needs.json, from tools/make_gear_needs.py) and the tier lists
    (data/gear-tiers.json), and marks each item.
It never touches the game: no key presses, no reading the game's memory, no trade site searches. You do the
copying (one key press per item) and the price checks yourself.

Close the window (or press Ctrl+C in it) to stop.
"""
import ctypes
import json
import os
import socket
import sys
import threading
import time
import uuid
import webbrowser
from ctypes import wintypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, 'tools', 'cache')
ITEMS = os.path.join(CACHE, 'gear-check-items.json')
NEEDS = os.path.join(CACHE, 'gear-needs.json')
MOST_ITEMS = 500
POLL_SECONDS = 0.3

# What the page may load: path -> (file, content type). Nothing else is served.
FILES = {
    '/': ('src/gearcheck.html', 'text/html; charset=utf-8'),
    '/src/app.css': ('src/app.css', 'text/css; charset=utf-8'),
    '/src/gearcheck.css': ('src/gearcheck.css', 'text/css; charset=utf-8'),
    '/src/market.js': ('src/market.js', 'text/javascript; charset=utf-8'),
    '/src/gearcheck.js': ('src/gearcheck.js', 'text/javascript; charset=utf-8'),
    '/src/gearpage.js': ('src/gearpage.js', 'text/javascript; charset=utf-8'),
    '/prices.js': ('prices.js', 'text/javascript; charset=utf-8'),
    '/data/currencies.json': ('data/currencies.json', 'application/json'),
    '/data/gear-tiers.json': ('data/gear-tiers.json', 'application/json'),
}


class CopiedList:
    """The Copied list: kept in memory and saved to ITEMS after every change."""

    def __init__(self, path):
        self.path = path
        self.lock = threading.Lock()
        self.items = []
        self.version = 0
        try:
            with open(path, encoding='utf-8') as f:
                self.items = json.load(f).get('items', [])[-MOST_ITEMS:]
        except (OSError, ValueError):
            self.items = []
        self.version = len(self.items)

    def _save(self):
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        tmp = self.path + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump({'items': self.items}, f, ensure_ascii=False)
        os.replace(tmp, self.path)
        self.version += 1

    def add(self, text):
        text = text.replace('\r\n', '\n').strip()
        with self.lock:
            if any(it['text'] == text for it in self.items):
                return None
            item = {'id': uuid.uuid4().hex[:10], 'at': int(time.time()), 'text': text}
            self.items.append(item)
            self.items = self.items[-MOST_ITEMS:]
            self._save()
            return item

    def remove(self, item_id):
        with self.lock:
            before = len(self.items)
            self.items = [it for it in self.items if it['id'] != item_id]
            if len(self.items) != before:
                self._save()

    def clear(self):
        with self.lock:
            self.items = []
            self._save()

    def snapshot(self):
        with self.lock:
            return {'version': self.version, 'items': list(self.items)}


def is_item(text):
    return isinstance(text, str) and text.lstrip().startswith('Item Class:') and '\n' in text.strip()


# ---- the Windows clipboard (read only) ----
CF_UNICODETEXT = 13
user32 = ctypes.WinDLL('user32', use_last_error=True) if os.name == 'nt' else None
kernel32 = ctypes.WinDLL('kernel32', use_last_error=True) if os.name == 'nt' else None
if user32:
    user32.GetClipboardSequenceNumber.restype = wintypes.DWORD
    user32.IsClipboardFormatAvailable.argtypes = [wintypes.UINT]
    user32.IsClipboardFormatAvailable.restype = wintypes.BOOL
    user32.OpenClipboard.argtypes = [wintypes.HWND]
    user32.OpenClipboard.restype = wintypes.BOOL
    user32.CloseClipboard.restype = wintypes.BOOL
    user32.GetClipboardData.argtypes = [wintypes.UINT]
    user32.GetClipboardData.restype = wintypes.HANDLE
    kernel32.GlobalLock.argtypes = [wintypes.HGLOBAL]
    kernel32.GlobalLock.restype = wintypes.LPVOID
    kernel32.GlobalUnlock.argtypes = [wintypes.HGLOBAL]


def clipboard_text():
    if not user32.IsClipboardFormatAvailable(CF_UNICODETEXT):
        return None
    for _ in range(10):
        if user32.OpenClipboard(None):
            break
        time.sleep(0.03)
    else:
        return None
    try:
        h = user32.GetClipboardData(CF_UNICODETEXT)
        if not h:
            return None
        p = kernel32.GlobalLock(h)
        if not p:
            return None
        try:
            return ctypes.wstring_at(p)
        finally:
            kernel32.GlobalUnlock(h)
    finally:
        user32.CloseClipboard()


def item_title(text):
    lines = [ln.strip() for ln in text.split('\n')]
    head = []
    for ln in lines[1:]:
        if ln == '--------':
            break
        if ln and not ln.startswith('Rarity:'):
            head.append(ln)
    return ', '.join(head) or 'item'


def watch_clipboard(copied, state):
    last = user32.GetClipboardSequenceNumber()
    state['watching'] = True
    while True:
        time.sleep(POLL_SECONDS)
        seq = user32.GetClipboardSequenceNumber()
        if seq == last:
            continue
        last = seq
        try:
            text = clipboard_text()
        except OSError:
            continue
        if is_item(text):
            item = copied.add(text)
            n = len(copied.items)
            if item:
                print(f'  {time.strftime("%H:%M:%S")}  added ({n} in the list): {item_title(text)}', flush=True)
            else:
                print(f'  {time.strftime("%H:%M:%S")}  already in the list: {item_title(text)}', flush=True)


def make_handler(copied, state, port):
    hosts = {f'127.0.0.1:{port}', f'localhost:{port}'}

    class Handler(BaseHTTPRequestHandler):
        server_version = 'GearCheck'

        def log_message(self, *args):
            pass

        def _send(self, code, body, ctype='application/json'):
            data = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode('utf-8')
            self.send_response(code)
            self.send_header('Content-Type', ctype)
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.end_headers()
            self.wfile.write(data)

        def _host_ok(self):
            # Only this PC's own addresses: stops other web pages from reaching the list through a renamed host.
            return self.headers.get('Host', '') in hosts

        def do_GET(self):
            if not self._host_ok():
                return self._send(403, {'error': 'wrong host'})
            path = self.path.split('?')[0]
            if path == '/api/items':
                snap = copied.snapshot()
                snap['isWatching'] = state.get('watching', False)
                return self._send(200, snap)
            if path == '/api/needs':
                try:
                    with open(NEEDS, 'rb') as f:
                        return self._send(200, f.read())
                except OSError:
                    return self._send(404, {'error': 'no build needs: run python -I tools/make_gear_needs.py <research folder>'})
            if path in FILES:
                name, ctype = FILES[path]
                try:
                    with open(os.path.join(ROOT, *name.split('/')), 'rb') as f:
                        return self._send(200, f.read(), ctype)
                except OSError:
                    return self._send(404, {'error': 'missing ' + name})
            return self._send(404, {'error': 'not found'})

        def do_POST(self):
            # The custom header can only come from this page's own scripts: other sites' pages can't send it here.
            if not self._host_ok() or self.headers.get('X-Gear-Check') != '1':
                return self._send(403, {'error': 'not allowed'})
            try:
                size = min(int(self.headers.get('Content-Length') or 0), 200_000)
                body = json.loads(self.rfile.read(size) or b'{}')
            except ValueError:
                return self._send(400, {'error': 'bad request'})
            path = self.path.split('?')[0]
            if path == '/api/items/remove':
                copied.remove(str(body.get('id', '')))
            elif path == '/api/items/clear':
                copied.clear()
            elif path == '/api/items/add':
                texts = [t for t in str(body.get('text', '')).replace('\r\n', '\n').split('\nItem Class:')]
                texts = [t if i == 0 else 'Item Class:' + t for i, t in enumerate(texts)]
                added = sum(1 for t in texts if is_item(t) and copied.add(t))
                return self._send(200, {'added': added})
            else:
                return self._send(404, {'error': 'not found'})
            return self._send(200, {'ok': True})

    return Handler


def free_port(start):
    for port in range(start, start + 20):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(('127.0.0.1', port))
                return port
            except OSError:
                continue
    sys.exit('No free port between %d and %d.' % (start, start + 19))


def main():
    args = sys.argv[1:]
    port = 8742
    if '--port' in args:
        port = int(args[args.index('--port') + 1])
    port = free_port(port)
    copied = CopiedList(ITEMS)
    state = {'watching': False}
    server = ThreadingHTTPServer(('127.0.0.1', port), make_handler(copied, state, port))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{port}/'
    print('Gear check')
    print(f'  Page: {url}')
    if not os.path.isfile(NEEDS):
        print('  No Build needs yet (tools/cache/gear-needs.json): items are listed but not judged.')
    if user32:
        threading.Thread(target=watch_clipboard, args=(copied, state), daemon=True).start()
        print('  Watching the clipboard. In the game, hover an item and press Ctrl+Alt+C.')
    else:
        print('  Not on Windows: paste items into the page instead.')
    print(f'  {len(copied.items)} items in the list. Close this window to stop.\n', flush=True)
    if '--no-browser' not in args:
        webbrowser.open(url)
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        print('Stopped.')
        server.shutdown()


if __name__ == '__main__':
    main()

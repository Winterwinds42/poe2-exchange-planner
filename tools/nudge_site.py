#!/usr/bin/env python3
"""Ask GitHub to refresh the planner website now, unless it already did since the newest hour came out.

GitHub only promises to try its hourly schedule; on this account it often runs just 3 to 5 times a day.
This script is the backup: the scheduled task "POE2 Exchange Planner\\Nudge website" runs it every hour at
30 minutes past (GGG has published the hour by 25 past), and it presses the same "Run workflow" button you
can press on the website's Actions page. It only works while this PC is on and signed in to Windows; the
GitHub schedule still covers the rest.

It skips only when a run started after the newest hour came out (25 past). A run from earlier, such as one
for a code change at 10 past, still has the older hour, so it asks again.

It uses the GitHub sign-in that gh (GitHub's command-line tool) holds for the site's account, asks for it
fresh each run, and never writes it anywhere. Each run adds one line to tools\\nudge.log.

    python -I tools/nudge_site.py                 nudge now (skips if GitHub already ran since 25 past)
    python -I tools/nudge_site.py --log FILE      the same, also writing the result line to FILE

Turned on and off together with the price refresh: python -I tools/auto_refresh.py on | off
"""
import datetime as dt
import json
import os
import shutil
import subprocess
import sys
import urllib.error
import urllib.request

ACCOUNT = 'Winterwinds42'
REPO = 'Winterwinds42/poe2-exchange-planner'
WORKFLOW = 'site.yml'
HOUR_OUT_MINUTES = 25          # GGG has published the hour that just ended by this many minutes past
API = 'https://api.github.com'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Console programs started from pythonw would flash a window; this keeps them hidden.
NO_WINDOW = getattr(subprocess, 'CREATE_NO_WINDOW', 0)


def gh_path():
    found = shutil.which('gh')
    if found:
        return found
    for base in (os.environ.get('ProgramFiles', r'C:\Program Files'), os.environ.get('LOCALAPPDATA', '')):
        path = os.path.join(base, 'GitHub CLI', 'gh.exe')
        if base and os.path.exists(path):
            return path
    return None


def token():
    gh = gh_path()
    if not gh:
        raise RuntimeError('gh (GitHub CLI) is not installed or not found')
    r = subprocess.run([gh, 'auth', 'token', '-u', ACCOUNT], capture_output=True, text=True,
                       timeout=30, creationflags=NO_WINDOW)
    if r.returncode != 0 or not r.stdout.strip():
        raise RuntimeError(f'gh is not signed in to {ACCOUNT} (run: gh auth login)')
    return r.stdout.strip()


def call(method, path, tok, body=None):
    req = urllib.request.Request(API + path, method=method,
                                 data=None if body is None else json.dumps(body).encode(),
                                 headers={'Authorization': 'Bearer ' + tok,
                                          'Accept': 'application/vnd.github+json',
                                          'X-GitHub-Api-Version': '2022-11-28',
                                          'User-Agent': 'poe2-exchange-planner-nudge'})
    with urllib.request.urlopen(req, timeout=30) as resp:
        raw = resp.read()
    return json.loads(raw) if raw else None


def newest_hour_out(now):
    """When the newest published hour came out: 25 past this hour, or past the last hour before then."""
    out = now.replace(minute=HOUR_OUT_MINUTES, second=0, microsecond=0)
    return out if now >= out else out - dt.timedelta(hours=1)


def nudge():
    tok = token()
    runs = call('GET', f'/repos/{REPO}/actions/workflows/{WORKFLOW}/runs?per_page=5', tok)['workflow_runs']
    now = dt.datetime.now(dt.timezone.utc)
    out = newest_hour_out(now)
    for run in runs:
        started = dt.datetime.fromisoformat(run['created_at'].replace('Z', '+00:00'))
        if started >= out:
            age = (now - started).total_seconds() / 60
            return f'Skipped: GitHub already ran it {age:.0f} minutes ago ({run["event"]}, {run["status"]}).'
    call('POST', f'/repos/{REPO}/actions/workflows/{WORKFLOW}/dispatches', tok, {'ref': 'main'})
    last = (now - dt.datetime.fromisoformat(runs[0]['created_at'].replace('Z', '+00:00'))).total_seconds() / 3600 \
        if runs else None
    return 'Asked GitHub to refresh the website' + (f' (its last run was {last:.1f} hours ago).' if last else '.')


def main():
    log = None
    if '--log' in sys.argv:
        log = sys.argv[sys.argv.index('--log') + 1]
        if not os.path.isabs(log):
            log = os.path.join(ROOT, log)
    try:
        msg, code = nudge(), 0
    except urllib.error.HTTPError as e:
        msg, code = f'Failed: GitHub answered {e.code} {e.reason}.', 1
    except Exception as e:  # network down, gh missing, signed out
        msg, code = f'Failed: {e}', 1
    line = f'{dt.datetime.now(dt.timezone.utc):%Y-%m-%d %H:%M} UTC  {msg}'
    if log:
        with open(log, 'a', encoding='utf-8') as f:
            f.write(line + '\n')
    if sys.stdout:
        print(line)
    return code


if __name__ == '__main__':
    sys.exit(main())

#!/usr/bin/env python3
"""Tell Bing and the other IndexNow search engines which pages just changed.

Run in a workflow after the pages are built and before they are committed:

    python scripts/indexnow.py sitemap.xml
    python scripts/indexnow.py ops-briefings/sitemap.xml

For each sitemap it compares the working copy with the last commit (git show
HEAD:<file>) and submits every URL that is new or whose lastmod changed, so
only real changes are sent. --url adds a URL by hand; --dry-run prints the
list without sending it.

IndexNow proves the site is ours with a key file at the site root,
https://disasterdata.io/<KEY>.txt, which holds the key. A failure here never
stops a build: problems are printed and the script exits 0. Set
DD_INDEXNOW=0 to switch it off.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request

KEY = "12e234b377f2ef2debaf22cf1dd2b631"
HOST = "disasterdata.io"
SITE = "https://" + HOST
ENDPOINT = "https://api.indexnow.org/indexnow"
BATCH = 10000  # the most URLs IndexNow accepts in one request

LOC = re.compile(r"<url>\s*<loc>([^<]+)</loc>(?:\s*<lastmod>([^<]*)</lastmod>)?", re.S)


def entries(xml):
    return {loc.strip(): (lm or "").strip() for loc, lm in LOC.findall(xml or "")}


def committed(path):
    try:
        return subprocess.run(["git", "show", "HEAD:" + path], capture_output=True,
                              text=True, check=True).stdout
    except Exception:  # noqa: BLE001 - a new file has no committed copy
        return ""


def changed_urls(path):
    try:
        now = entries(open(path, encoding="utf-8").read())
    except OSError as exc:
        print("IndexNow: could not read %s: %s" % (path, exc))
        return []
    before = entries(committed(path))
    return [u for u, lm in now.items() if before.get(u) != lm]


def submit(urls):
    for i in range(0, len(urls), BATCH):
        chunk = urls[i:i + BATCH]
        body = json.dumps({"host": HOST, "key": KEY, "keyLocation": "%s/%s.txt" % (SITE, KEY),
                           "urlList": chunk}).encode("utf-8")
        req = urllib.request.Request(ENDPOINT, data=body, method="POST",
                                     headers={"Content-Type": "application/json; charset=utf-8"})
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                print("IndexNow: sent %d URL(s), HTTP %s" % (len(chunk), resp.status))
        except urllib.error.HTTPError as exc:
            print("IndexNow: HTTP %s for %d URL(s): %s" % (exc.code, len(chunk), exc.reason))
        except Exception as exc:  # noqa: BLE001
            print("IndexNow: not sent (%s: %s)" % (type(exc).__name__, exc))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("sitemaps", nargs="*", help="sitemap files to compare with the last commit")
    ap.add_argument("--url", action="append", default=[], help="also submit this URL")
    ap.add_argument("--dry-run", action="store_true", help="print the URLs, send nothing")
    args = ap.parse_args(argv)
    if os.environ.get("DD_INDEXNOW", "1") == "0":
        print("IndexNow: switched off (DD_INDEXNOW=0).")
        return 0
    urls = []
    for path in args.sitemaps:
        urls += changed_urls(path)
    urls += args.url
    urls = [u for u in dict.fromkeys(urls) if u.startswith(SITE + "/")]
    if not urls:
        print("IndexNow: no changed pages to send.")
        return 0
    if args.dry_run:
        print("IndexNow (dry run): %d URL(s)" % len(urls))
        print("\n".join(urls[:20]) + ("\n..." if len(urls) > 20 else ""))
        return 0
    submit(urls)
    return 0


if __name__ == "__main__":
    sys.exit(main())

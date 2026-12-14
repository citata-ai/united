#!/usr/bin/env python3
"""Read citata.ai Search Console data with short-lived Google credentials.

No key file: use the local grow@citata.ai login to impersonate the existing
GSC service account. All API tokens use the webmasters.readonly scope.
"""

import argparse
import datetime as dt
import json
import subprocess
import sys
import urllib.parse

SITE = "sc-domain:citata.ai"
ACCOUNT = "grow@citata.ai"
SERVICE_ACCOUNT = "gsc-sitemap@citata-ai-ops.iam.gserviceaccount.com"


def access_token():
    result = subprocess.run(
        ["gcloud", "auth", "print-access-token", f"--account={ACCOUNT}",
         f"--impersonate-service-account={SERVICE_ACCOUNT}",
         "--scopes=https://www.googleapis.com/auth/webmasters.readonly", "--quiet"],
        capture_output=True, text=True, check=True,
    )
    return result.stdout.strip()


def request(token, url, body=None):
    # Keep the token out of command arguments and files.
    config = "header = " + json.dumps("Authorization: Bearer " + token) + "\n"
    args = ["curl", "--silent", "--show-error", "--fail-with-body",
            "--max-time", "45", "--config", "-", url]
    if body is not None:
        args += ["--header", "Content-Type: application/json", "--data-binary", json.dumps(body)]
    result = subprocess.run(args, input=config, capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError(f"Google API failed: {result.stdout or result.stderr}")
    return json.loads(result.stdout)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inspect", metavar="URL", help="Read Google's indexed URL status; does not request indexing")
    parser.add_argument("--days", type=int, default=7)
    parser.add_argument("--end", type=dt.date.fromisoformat,
                        default=dt.date.today() - dt.timedelta(days=3),
                        help="Last date, inclusive; default: today minus 3 days for reporting lag")
    args = parser.parse_args()
    if args.days < 1:
        parser.error("--days must be positive")
    token = access_token()
    if args.inspect:
        if urllib.parse.urlsplit(args.inspect).hostname != "citata.ai":
            parser.error("--inspect must use citata.ai")
        result = request(token, "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect",
                         {"inspectionUrl": args.inspect, "siteUrl": SITE, "languageCode": "en-US"})
    else:
        base = "https://www.googleapis.com/webmasters/v3/sites/" + urllib.parse.quote(SITE, safe="")
        result = {"site": SITE, "windows": []}
        for offset in (0, args.days):
            end = args.end - dt.timedelta(days=offset)
            start = end - dt.timedelta(days=args.days - 1)
            body = {"startDate": start.isoformat(), "endDate": end.isoformat(),
                    "type": "web", "dataState": "final"}
            totals = request(token, base + "/searchAnalytics/query", body)
            pages = request(token, base + "/searchAnalytics/query",
                            {**body, "dimensions": ["page"], "rowLimit": 25})
            result["windows"].append({"start": str(start), "end": str(end),
                                       "totals": totals, "top_pages": pages})
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        print(error.stderr or str(error), file=sys.stderr)
        sys.exit(1)
    except RuntimeError as error:
        print(error, file=sys.stderr)
        sys.exit(1)

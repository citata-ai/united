#!/usr/bin/env python3
"""Read real visits from Ahrefs Web Analytics, not Site Explorer estimates.

Inject AHREFS_API_KEY at runtime. Use the numeric Web Analytics project ID.
"""

import argparse
import datetime as dt
import json
import os
import subprocess
import sys
import urllib.parse


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project-id", type=int, required=True)
    parser.add_argument("--days", type=int, default=7)
    parser.add_argument("--end", type=dt.date.fromisoformat, default=dt.date.today(),
                        help="End date, exclusive; default: today, so incomplete days are excluded")
    args = parser.parse_args()
    if args.days < 1 or args.project_id < 1:
        parser.error("--days and --project-id must be positive")
    token = os.environ.get("AHREFS_API_KEY")
    if not token:
        parser.error("Inject AHREFS_API_KEY at runtime; do not pass it on the command line")
    result = {"project_id": args.project_id, "windows": []}
    for offset in (0, args.days):
        end = args.end - dt.timedelta(days=offset)
        start = end - dt.timedelta(days=args.days)
        params = {"project_id": args.project_id, "from": f"{start}T00:00:00Z",
                  "to": f"{end}T00:00:00Z", "output": "json"}
        url = "https://api.ahrefs.com/v3/web-analytics/stats?" + urllib.parse.urlencode(params)
        config = "header = " + json.dumps("Authorization: Bearer " + token) + "\n"
        response = subprocess.run(
            ["curl", "--silent", "--show-error", "--fail-with-body", "--max-time", "45",
             "--config", "-", "--header", "Accept: application/json", url],
            input=config, capture_output=True, text=True,
        )
        if response.returncode:
            raise RuntimeError(f"Ahrefs API failed: {response.stdout or response.stderr}")
        result["windows"].append({"start_utc": str(start), "end_utc_exclusive": str(end),
                                   "data": json.loads(response.stdout)})
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as error:
        print(error, file=sys.stderr)
        sys.exit(1)

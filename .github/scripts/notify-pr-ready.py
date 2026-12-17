#!/usr/bin/env python3
"""Notify Slack once when an open, non-draft PR has the Needs Review label."""

import json
import os
import re
import sys
import urllib.error
import urllib.request


LABEL = "Needs Review"
MARKER = "<!-- ready-for-review-slack:v1 -->"
BOT_LOGIN = "github-actions[bot]"


class NotificationError(RuntimeError):
    pass


class SlackRejected(NotificationError):
    """Slack explicitly confirmed that it did not accept the message."""


def request_json(url, token, method="GET", body=None):
    request = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8") if body is not None else None,
        method=method,
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        # Do not print response bodies, payloads, or credentials.
        raise NotificationError(f"API request failed (HTTP {error.code})") from None
    except (urllib.error.URLError, OSError, ValueError):
        raise NotificationError("API request failed or returned an unreadable response") from None


class GitHub:
    def __init__(self):
        self.root = os.environ["GITHUB_API_URL"].rstrip("/")
        self.repository = os.environ["GITHUB_REPOSITORY"]
        self.token = os.environ["GH_TOKEN"]

    def request(self, path, method="GET", body=None):
        return request_json(
            f"{self.root}/repos/{self.repository}{path}", self.token, method, body
        )

    def pull_request(self, number):
        return self.request(f"/pulls/{number}")

    def comments(self, number):
        page = 1
        while True:
            rows = self.request(f"/issues/{number}/comments?per_page=100&page={page}")
            yield from rows
            if len(rows) < 100:
                return
            page += 1

    def create_comment(self, number, body):
        return self.request(f"/issues/{number}/comments", "POST", {"body": body})

    def update_comment(self, comment_id, body):
        return self.request(f"/issues/comments/{comment_id}", "PATCH", {"body": body})


def eligible(pr):
    return (
        pr["state"] == "open"
        and not pr["draft"]
        and any(label["name"] == LABEL for label in pr["labels"])
    )


def parse_mapping(raw):
    try:
        mapping = json.loads(raw or "{}")
    except ValueError:
        raise NotificationError("SLACK_REVIEWER_MAP must be valid JSON") from None
    if not isinstance(mapping, dict) or set(mapping) - {"users", "teams"}:
        raise NotificationError("SLACK_REVIEWER_MAP supports only users and teams objects")
    for section, pattern in (("users", r"[UW][A-Z0-9]+"), ("teams", r"S[A-Z0-9]+")):
        entries = mapping.get(section, {})
        if not isinstance(entries, dict):
            raise NotificationError(f"SLACK_REVIEWER_MAP.{section} must be an object")
        for key, value in entries.items():
            if not key or not isinstance(value, str) or not re.fullmatch(pattern, value):
                raise NotificationError(f"SLACK_REVIEWER_MAP.{section} contains an invalid Slack ID")
    return mapping


def escape_slack(value):
    return str(value).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def build_payload(pr, repository, channel, mapping):
    mentions = []
    unmapped = []
    for reviewer in pr.get("requested_reviewers", []):
        login = reviewer["login"]
        slack_id = mapping.get("users", {}).get(login)
        if slack_id:
            mentions.append(f"<@{slack_id}>")
        else:
            unmapped.append(login)
    for team in pr.get("requested_teams", []):
        organization = team.get("organization", {}).get("login", repository.split("/", 1)[0])
        key = f"{organization}/{team['slug']}"
        slack_id = mapping.get("teams", {}).get(key)
        if slack_id:
            mentions.append(f"<!subteam^{slack_id}>")
        else:
            unmapped.append(key)
    if unmapped:
        print("Warning: requested reviewers have no Slack mapping; showing GitHub names")
    reviewers = list(dict.fromkeys(mentions)) + [escape_slack(name) for name in unmapped]
    return {
        "channel": channel,
        "text": f"Ready for review: {repository} #{pr['number']} — {escape_slack(pr['title'])}",
        "unfurl_links": False,
        "unfurl_media": False,
        "blocks": [
            {
                "type": "header",
                "text": {"type": "plain_text", "text": f"PR #{pr['number']} is ready for review"},
            },
            {"type": "section", "text": {"type": "plain_text", "text": pr["title"][:3000]}},
            {
                "type": "section",
                "text": {
                    "type": "plain_text",
                    "text": f"Repository: {repository}\nAuthor: {pr['user']['login']}",
                },
            },
            {
                "type": "section",
                "text": {
                    "type": "mrkdwn",
                    "verbatim": True,
                    "text": "Reviewers: " + (", ".join(reviewers) or "None requested"),
                },
            },
            {
                "type": "actions",
                "elements": [{
                    "type": "button",
                    "text": {"type": "plain_text", "text": "View Pull Request"},
                    "url": pr["html_url"],
                }],
            },
        ],
    }


def send_slack(payload):
    response = request_json(
        "https://slack.com/api/chat.postMessage", os.environ["SLACK_BOT_TOKEN"], "POST", payload
    )
    if not isinstance(response, dict):
        raise NotificationError("Slack delivery could not be confirmed")
    definite_rejections = {
        "invalid_auth", "not_authed", "token_revoked", "token_expired",
        "account_inactive", "missing_scope", "no_permission", "restricted_action",
        "channel_not_found", "not_in_channel", "is_archived", "no_text",
        "msg_too_long", "invalid_blocks", "invalid_blocks_format", "invalid_arguments",
        "invalid_arg_name", "invalid_array_arg", "invalid_charset", "invalid_form_data",
        "invalid_post_type", "ratelimited",
    }
    if response.get("ok") is False and response.get("error") in definite_rejections:
        raise SlackRejected("Slack rejected the notification; check bot permissions and channel configuration")
    if response.get("ok") is not True or not isinstance(response.get("ts"), str) or not response["ts"]:
        raise NotificationError("Slack delivery could not be confirmed")
    return response["ts"]


def record_body(state, detail):
    return f"{MARKER}\nStatus: {state}\n\n{detail}"


def notify(github, number, repository, channel, raw_mapping, sender=send_slack):
    pr = github.pull_request(number)
    if not eligible(pr):
        print(f"PR #{number}: not eligible; skipping")
        return
    records = [
        comment for comment in github.comments(number)
        if comment.get("body", "").startswith(MARKER + "\n")
        and comment.get("user", {}).get("login") == BOT_LOGIN
        and comment.get("user", {}).get("type") == "Bot"
    ]
    if any(comment["body"].splitlines()[1:2] == ["Status: sent"] for comment in records):
        print(f"PR #{number}: already notified; skipping")
        return
    retryable = [
        comment for comment in records
        if comment["body"].splitlines()[1:2] == ["Status: failed"]
    ]
    if len(retryable) != len(records):
        raise NotificationError(
            "An unresolved notification record exists. Reconcile delivery in Slack before retrying; "
            "see docs/pr-review-notifications.md"
        )
    if not channel:
        raise NotificationError("SLACK_REVIEW_CHANNEL_ID must be configured")
    mapping = parse_mapping(raw_mapping)
    pending = record_body(
        "pending", "Slack review notification is being delivered. If interrupted, reconcile before retrying."
    )
    if retryable:
        comment = retryable[0]
        github.update_comment(comment["id"], pending)
    else:
        comment = github.create_comment(number, pending)

    # The workflow serializes runs per PR. This reservation prevents reruns from
    # resending after uncertain delivery; it is not a cross-workflow atomic lock.
    pr = github.pull_request(number)
    if not eligible(pr):
        github.update_comment(comment["id"], record_body(
            "failed", "PR became ineligible before sending; no message sent."
        ))
        return
    payload = build_payload(pr, repository, channel, mapping)
    try:
        timestamp = sender(payload)
    except SlackRejected:
        github.update_comment(comment["id"], record_body(
            "failed", "Slack rejected the message; rerun after correcting configuration."
        ))
        raise
    # Network errors or a failed success-record update deliberately leave pending.
    github.update_comment(comment["id"], record_body(
        "sent", f"Slack review notification sent. Message timestamp: {timestamp}"
    ))
    print(f"PR #{number}: Slack notification sent")


def main():
    with open(os.environ["GITHUB_EVENT_PATH"], encoding="utf-8") as event_file:
        event = json.load(event_file)
    if event.get("action") != "ready_for_review" and not (
        event.get("action") == "labeled" and event.get("label", {}).get("name") == LABEL
    ):
        return
    if not os.environ.get("SLACK_BOT_TOKEN"):
        raise NotificationError("SLACK_BOT_TOKEN must be configured")
    notify(
        GitHub(), event["pull_request"]["number"], os.environ["GITHUB_REPOSITORY"],
        os.environ.get("SLACK_REVIEW_CHANNEL_ID", ""), os.environ.get("SLACK_REVIEWER_MAP", ""),
    )


if __name__ == "__main__":
    try:
        main()
    except (NotificationError, KeyError, TypeError) as error:
        print(f"PR review notification failed: {error}", file=sys.stderr)
        sys.exit(1)

#!/usr/bin/env python3
"""Print the CHANGELOG.md section for a given version, for use as GitHub Release
notes. Matches the Keep-a-Changelog heading `## [<version>]...` and emits every
line up to (but not including) the next `## ` heading.

Each `### ` entry folds into a <details> block titled with its heading, so the
release page opens as a short list of what changed and the full write-up is one
click away. Text above the first `### ` stays in view.

Usage: ops/changelog-notes.py 0.2.0 [path/to/CHANGELOG.md]
Exit 0 with the section on stdout. Exit 1 with an error on stderr if the
section is missing or empty: a tag pushed without the CHANGELOG step must not
publish a release with placeholder notes. The release workflow also runs this
as a check before it builds, so a missing section stops the tag early."""
import html
import re
import sys


def section(changelog: str, version: str) -> str:
    lines = changelog.splitlines()
    # Accept "## [0.2.0]", "## [0.2.0] - 2026-07-18", tolerate a leading 'v'.
    v = version.lstrip("v")
    head = re.compile(r"^##\s*\[v?" + re.escape(v) + r"\]")
    out, capturing = [], False
    for line in lines:
        if head.match(line):
            capturing = True
            continue
        if capturing and re.match(r"^##\s", line):
            break
        if capturing:
            out.append(line)
    return "\n".join(out).strip()


def summary(title: str) -> str:
    # <summary> sits inside an HTML block, where GitHub does not render
    # Markdown: escape the heading and turn its `code` spans into <code>.
    parts = re.split(r"`([^`]*)`", title)
    return "".join(
        f"<code>{html.escape(p, quote=False)}</code>" if i % 2 else html.escape(p, quote=False)
        for i, p in enumerate(parts)
    )


def fold(body: str) -> str:
    out, title, entry = [], None, []

    def flush():
        if title is None:
            return
        # GitHub needs a blank line after </summary> and before </details>
        # to render the Markdown inside.
        text = "\n".join(entry).strip("\n")
        out.append(f"<details>\n<summary><b>{summary(title)}</b></summary>\n\n{text}\n\n</details>\n")

    for line in body.splitlines():
        if line.startswith("### "):
            flush()
            title, entry = line[4:].strip(), []
        elif title is None:
            out.append(line)
        else:
            entry.append(line)
    flush()
    return "\n".join(out).strip()


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: changelog-notes.py <version> [changelog]", file=sys.stderr)
        return 2
    version = sys.argv[1]
    path = sys.argv[2] if len(sys.argv) > 2 else "CHANGELOG.md"
    with open(path, encoding="utf-8") as f:
        body = section(f.read(), version)
    if not body:
        print(
            f"changelog-notes: no '## [{version.lstrip('v')}]' section with content in {path}. "
            "Rename '## [Unreleased]' to the release version (RELEASING.md step 1) before tagging.",
            file=sys.stderr,
        )
        return 1
    print(fold(body))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Count physical hand-written Core product LOC at a Git commit or tree."""

import argparse
from collections import Counter
from io import BytesIO
from pathlib import PurePosixPath
import re
import subprocess


ROOT_FILES = {"tailwind.config.js"}
# The site pages and the CLI are not the core library, so no commit counts them.
# The same holds for experiment tooling. Listed at their old paths; their new
# homes, apps/, cli/ and experiments/, sit outside src/.
OUTSIDE_CORE_DIRS = {
    "src/cli/",  # the CLI, still shipped in the package as dist/cli/zenuml.mjs
    "src/workbench/",  # Workbench page code
}
OUTSIDE_CORE_FILES = {
    "index.html", "workbench.css",  # Workbench page, a development aid
    "embed.html",  # embed page
    "renderer.html", "src/renderer.ts",  # URL renderer page
    "src/utils/urlParams.ts", "src/pako.d.ts",  # renderer's URL decoding
    "src/main.ts", "src/main.tsx",  # entry shared by the site pages
    "src/demo-init.ts", "src/config.ts",  # site page setup
    "src/writing/trial.ts",  # tooling of the writing-animation typing trial
}
# Exclusions are by provenance or use, not by suffix. A new source asset
# counts even if neither TypeScript nor the stylesheet compiler reads it.
EXCLUDED_DIRS = {
    "src/generated-parser/", "src/parser-langium/generated/", "src/stories/",
    "src/assets/AWS-Asset-Package_02062024/",
    "src/assets/Architecture-Service-Icons_09172021/",
    "src/assets/Azure_Public_Service_Icons/",
    "src/assets/google-cloud-icons/",
}
EXCLUDED_FILES = {
    "src/components/DiagramFrame/Tutorial/CloudIcons.ts",  # generated icon barrel
    "src/main-e2e.ts",  # fixture entry point
    "src/parser/ContextsFixture.ts", "src/svg/statementFixture.ts",  # test factories
    "src/assets/logo.png",  # binary artwork
    "src/svg/fonts/IBM-Plex-LICENSE.txt", "src/svg/fonts/MS-Sans-Serif-NOTICE.txt",
    "src/positioning/VERTICAL_COORDINATES.md", "src/positioning/vertical/vm/README.md",
}


def git(*args):
    return subprocess.check_output(["git", *args])


def module(path):
    if path in ROOT_FILES:
        return "assets"
    if not path.startswith(("src/", "types/")):
        return None
    if path in EXCLUDED_FILES or path in OUTSIDE_CORE_FILES:
        return None
    if any(path.startswith(prefix) for prefix in EXCLUDED_DIRS | OUTSIDE_CORE_DIRS):
        return None
    name = PurePosixPath(path).name
    if any(marker in name for marker in (".spec.", ".test.", ".stories.")):
        return None
    if name in {"CONTEXT.md", ".gitkeep"}:
        return None  # maintainer notes and empty directory placeholders
    if path.startswith("types/"):
        return "declarations"
    parts = path.split("/")
    return parts[1] if len(parts) > 2 else "core and entry points"


def inventory(tree):
    entries = []
    for entry in git("ls-tree", "-r", "-z", tree).split(b"\0"):
        if not entry:
            continue
        metadata, raw_path = entry.split(b"\t", 1)
        mode, kind, oid = metadata.split(b" ")
        if kind != b"blob" or mode == b"120000":
            continue
        path = raw_path.decode()
        area = module(path)
        if area:
            entries.append((area, path, oid))
    blobs = subprocess.check_output(
        ["git", "cat-file", "--batch"],
        input=b"".join(oid + b"\n" for _, _, oid in entries),
    )
    stream = BytesIO(blobs)
    for area, path, oid in entries:
        actual_oid, kind, size = stream.readline().split()
        if actual_oid != oid or kind != b"blob":
            raise ValueError(f"Unexpected git object for {path}")
        data = stream.read(int(size))
        stream.read(1)  # git's separator after each blob
        yield area, path, data


def count(tree):
    totals = Counter()
    files = []
    for area, path, data in inventory(tree):
        lines = data.count(b"\n") + bool(data and not data.endswith(b"\n"))
        totals[area] += lines
        files.append((area, path, lines))
    return totals, files


def line_breakdown(path, data):
    """Return physical, code, comment-only and blank lines, respectively.

    Inline comments on a code line do not make it a comment-only line.
    Quoted text, including multiline templates, is source. A physically empty
    line is blank even inside a multiline comment. Recognize the comment
    delimiters of the production languages, not markers inside literal text.
    """
    lines = data.decode("utf-8").split("\n")
    if lines[-1] == "":
        lines.pop()
    suffix = PurePosixPath(path).suffix
    is_markup = suffix in {".html", ".svg", ".xml"}
    embedded = None
    blank = comments = 0
    block = quote = None
    for line in lines:
        if not line.strip():
            blank += 1
            continue
        markup = is_markup and embedded is None
        code = quote is not None
        i = 0
        if suffix in {".tsx", ".jsx"} and block is None and quote is None:
            start = re.match(r"^\s*\{/\*", line)
            if start:
                block = "*/}"
                i = start.end()
        while i < len(line):
            c = line[i]
            if block is not None:
                end = line.find(block, i)
                if end < 0:
                    break
                i = end + len(block)
                block = None
                continue
            if quote is not None:
                if c == "\\":
                    i += 2
                    continue
                if c == quote:
                    quote = None
            elif c in "'\"`":
                code = True
                quote = c
            elif markup and line.startswith("<!--", i):
                block = "-->"
                i += 4
                continue
            elif not markup and line.startswith("/*", i):
                block = "*/"
                i += 2
                continue
            elif not markup and line.startswith("//", i):
                break
            elif not c.isspace():
                code = True
            i += 1
        if is_markup and block is None and quote is None:
            if embedded and re.match(r"^\s*</" + embedded + r"\b", line, re.I):
                embedded = None
            elif embedded is None:
                opening = re.match(r"^\s*<(script|style)\b[^>]*>", line, re.I)
                if opening and not re.search(r"</" + opening[1] + r"\b", line, re.I):
                    embedded = opening[1].lower()
        if not code:
            comments += 1
        if quote != "`":
            quote = None
    physical = len(lines)
    return physical, physical - comments - blank, comments, blank


def print_breakdown(trees):
    print("tree\tmodule\tphysical\tcode\tcomment\tblank")
    for tree in trees:
        groups = {}
        for area, path, data in inventory(tree):
            total = groups.setdefault(area, [0] * 4)
            for i, number in enumerate(line_breakdown(path, data)):
                total[i] += number
        for area, total in sorted(groups.items()):
            print(tree, area, *total, sep="\t")
        print(tree, "total", *(sum(column) for column in zip(*groups.values())), sep="\t")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline")
    parser.add_argument("final", nargs="?")
    parser.add_argument("--files", action="store_true")
    parser.add_argument("--breakdown", action="store_true",
                        help="report physical, code, comment-only and blank lines")
    args = parser.parse_args()
    if args.breakdown:
        print_breakdown([args.baseline] + ([args.final] if args.final else []))
        return
    before, before_files = count(args.baseline)
    if not args.final:
        for area, lines in sorted(before.items()):
            print(f"{area}\t{lines}")
        print(f"total\t{before.total()}")
        if args.files:
            for item in before_files:
                print(*item, sep="\t")
        return
    after, after_files = count(args.final)
    print("module\tbaseline\tfinal\tnet removed")
    for area in sorted(before.keys() | after.keys()):
        print(f"{area}\t{before[area]}\t{after[area]}\t{before[area] - after[area]}")
    print(f"total\t{before.total()}\t{after.total()}\t{before.total() - after.total()}")
    if args.files:
        before_paths = {path: lines for _, path, lines in before_files}
        after_paths = {path: lines for _, path, lines in after_files}
        for path in sorted(before_paths.keys() | after_paths.keys()):
            print(path, before_paths.get(path, 0), after_paths.get(path, 0), sep="\t")


if __name__ == "__main__":
    main()

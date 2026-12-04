"""Count physical hand-written Core product LOC at a Git commit or tree."""

import argparse
from collections import Counter
from io import BytesIO
from pathlib import PurePosixPath
import subprocess


ROOT_FILES = {
    "embed.html", "index.html", "renderer.html", "tailwind.config.js", "workbench.css",
}
SOURCE_SUFFIXES = {".ts", ".tsx", ".js", ".jsx", ".css", ".scss", ".less", ".g4", ".langium", ".svg", ".html"}
EXCLUDED_DIRS = {
    "src/generated-parser/", "src/parser-langium/generated/", "src/stories/",
}
EXCLUDED_FILES = {
    "src/components/DiagramFrame/Tutorial/CloudIcons.ts",  # generated icon barrel
    "src/main-e2e.ts",  # fixture entry point
    "src/parser/ContextsFixture.ts", "src/svg/statementFixture.ts",  # test factories
}


def git(*args):
    return subprocess.check_output(["git", *args])


def module(path):
    if path in ROOT_FILES:
        return "assets" if path == "tailwind.config.js" else "workbench and embed"
    if not path.startswith(("src/", "types/")) or path in EXCLUDED_FILES:
        return None
    if any(path.startswith(prefix) for prefix in EXCLUDED_DIRS):
        return None
    name = PurePosixPath(path).name
    if any(marker in name for marker in (".spec.", ".test.", ".stories.")):
        return None
    suffix = PurePosixPath(path).suffix
    if suffix not in SOURCE_SUFFIXES:
        return None
    if path.startswith("src/assets/") and suffix not in {".css", ".scss", ".less"}:
        return None  # upstream icon artwork, not Core-authored templates
    if path.startswith("types/"):
        return "declarations"
    parts = path.split("/")
    return parts[1] if len(parts) > 2 else "core and entry points"


def count(tree):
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
    totals = Counter()
    files = []
    stream = BytesIO(blobs)
    for area, path, oid in entries:
        actual_oid, kind, size = stream.readline().split()
        if actual_oid != oid or kind != b"blob":
            raise ValueError(f"Unexpected git object for {path}")
        data = stream.read(int(size))
        stream.read(1)  # git's separator after each blob
        lines = data.count(b"\n") + bool(data and not data.endswith(b"\n"))
        totals[area] += lines
        files.append((area, path, lines))
    return totals, files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline")
    parser.add_argument("final", nargs="?")
    parser.add_argument("--files", action="store_true")
    args = parser.parse_args()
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

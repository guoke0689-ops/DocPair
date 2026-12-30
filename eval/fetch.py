#!/usr/bin/env python3
"""Prepare the field evaluation's pinned Markdown snapshots. Offline by default."""

import argparse
import contextlib
import http.client
import io
import json
import os
from pathlib import Path
import re
import stat
import sys
import tarfile
import zlib


MIB = 1024 * 1024
MAX_ARCHIVE = 64 * MIB
MAX_TAR = 128 * MIB
MAX_DOC = 2 * MIB
HOST = "codeload.github.com"


def snapshots():
    rows = json.loads(Path(__file__).with_name("projects.json").read_text(encoding="utf-8"))
    seen = set()
    for row in rows:
        repo = row["repo"]
        if not re.fullmatch(r"[A-Za-z0-9_-]+/[A-Za-z0-9_-][A-Za-z0-9_.-]*", repo):
            raise ValueError("Invalid repository name")
        versions = [(row["slug"], row["commit"])]
        if "prior" in row or "priorCommit" in row:
            versions.append((row["prior"], row["priorCommit"]))
        for slug, sha in versions:
            if not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", slug) or slug in seen:
                raise ValueError("Invalid or repeated snapshot name")
            if not re.fullmatch(r"[0-9a-f]{40}", sha):
                raise ValueError(f"{slug}: expected a full commit ID")
            seen.add(slug)
            yield slug, repo, sha


def archive_bytes(slug, repo, sha, archives, download):
    if archives is not None:
        path = archives / (slug + ".tgz")
        if not stat.S_ISREG(path.lstat().st_mode):
            raise ValueError(f"{path}: expected a regular archive")
        with path.open("rb") as stream:
            data = stream.read(MAX_ARCHIVE + 1)
    elif download:
        # One fixed HTTPS origin, no redirects, credentials or local downloads.
        with contextlib.closing(http.client.HTTPSConnection(HOST, timeout=90)) as conn:
            conn.request("GET", f"/{repo}/tar.gz/{sha}", headers={"User-Agent": "DocPair-field"})
            with conn.getresponse() as response:
                if response.status != 200:
                    raise ValueError(f"{slug}: HTTP {response.status}")
                data = response.read(MAX_ARCHIVE + 1)
    else:
        raise ValueError("Select --archives or --download")
    if len(data) > MAX_ARCHIVE:
        raise ValueError(f"{slug}: compressed archive exceeds 64 MiB")
    # Limit the expanded size before parsing any tar headers. Check gzip framing
    # and CRC, and reject incomplete or concatenated archives.
    inflater = zlib.decompressobj(16 + zlib.MAX_WBITS)
    raw = inflater.decompress(data, MAX_TAR + 1)
    if len(raw) > MAX_TAR or not inflater.eof or inflater.unused_data:
        raise ValueError(f"{slug}: invalid gzip stream or archive exceeds 128 MiB")
    return raw


@contextlib.contextmanager
def directory(name, *, parent=None, create=False, fresh=False):
    """Hold a directory descriptor, never following an entry supplied by a tar."""
    if create:
        try:
            os.mkdir(name, 0o700, dir_fd=parent)
        except FileExistsError:
            if fresh:
                raise
    fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_DIRECTORY, dir_fd=parent)
    try:
        yield fd
    finally:
        os.close(fd)


def write_document(root, parts, content):
    # Each untrusted component is opened relative to its checked parent.
    with contextlib.ExitStack() as stack:
        current = root
        for part in parts[:-1]:
            current = stack.enter_context(directory(part, parent=current, create=True))
        flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW
        fd = os.open(parts[-1], flags, 0o600, dir_fd=current)
        with os.fdopen(fd, "wb") as out:
            out.write(content)


def extract(raw, repo, sha, root):
    count = 0
    prefix = repo.split("/")[1] + "-"
    with tarfile.open(fileobj=io.BytesIO(raw), mode="r:") as archive:
        if archive.pax_headers.get("comment") != sha:
            raise ValueError(f"{repo}: commit metadata does not match projects.json")
        for i, entry in enumerate(archive):
            if i >= 100000:
                raise ValueError(f"{repo}: too many archive entries")
            if (entry.type not in (tarfile.REGTYPE, tarfile.AREGTYPE) or entry.issparse()
                    or not entry.name.endswith((".md", ".mdx")) or not 0 <= entry.size <= MAX_DOC):
                continue
            parts = entry.name.split("/")
            if (not 2 <= len(parts) <= 128 or not parts[0].startswith(prefix)
                    or any(p in ("", ".", "..") for p in parts)
                    or re.search(r"[\\:\x00-\x1f\x7f\ud800-\udfff]", entry.name)):
                raise ValueError(f"{repo}: unsafe Markdown path")
            if any(p.casefold() in (".git", "node_modules") for p in parts):
                continue
            with archive.extractfile(entry) as f:
                content = f.read(MAX_DOC + 1)
            if len(content) != entry.size:
                raise ValueError(f"{repo}: truncated Markdown file")
            try:
                content.decode("utf-8", errors="strict")
            except UnicodeDecodeError:
                continue
            write_document(root, parts[1:], content)
            count += 1
    if not count:
        raise ValueError(f"{repo}: no UTF-8 Markdown found")
    return count


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("trees", type=Path, nargs="?", help="new directory under an existing parent")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--archives", type=Path, help="read local SLUG.tgz archives without networking")
    mode.add_argument("--download", action="store_true", help="allow HTTPS GETs to codeload.github.com")
    args = parser.parse_args()
    versions = list(snapshots())
    if args.archives is None and not args.download:
        for slug, repo, sha in versions:
            print(f"{slug}.tgz  {repo}  {sha}")
        print("Preview only. No network or filesystem changes. Choose --archives or --download.")
        return
    if not args.trees or args.trees.name in ("", ".", ".."):
        parser.error("provide a new output directory")
    if (not hasattr(os, "O_NOFOLLOW") or not hasattr(os, "O_DIRECTORY")
            or not {os.open, os.mkdir}.issubset(os.supports_dir_fd)):
        parser.error("directory descriptors required, use Linux, macOS or WSL")
    if args.archives is not None:
        for slug, _, _ in versions:
            path = args.archives / (slug + ".tgz")
            if not stat.S_ISREG(path.lstat().st_mode):
                raise ValueError(f"{path}: expected a regular archive")
    with directory(args.trees.parent) as parent, directory(
            args.trees.name, parent=parent, create=True, fresh=True) as root:
        for slug, repo, sha in versions:
            raw = archive_bytes(slug, repo, sha, args.archives, args.download)
            with directory(slug, parent=root, create=True, fresh=True) as dest:
                count = extract(raw, repo, sha, dest)
            del raw
            print(f"{slug}  {sha}  {count} Markdown files", flush=True)


if __name__ == "__main__":
    try:
        main()
    except (OSError, http.client.HTTPException, ValueError, KeyError, TypeError,
            tarfile.TarError, zlib.error) as error:
        sys.exit(f"fetch: {error}")

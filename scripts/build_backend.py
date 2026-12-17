"""Build the Lambda package: build/backend (files) and build/backend.zip.

Works on any computer without Docker. uv downloads ready-made Linux packages
instead of building them. Lambda's Python 3.13 runs on Amazon Linux 2023, which
has glibc 2.34, so packages made for glibc 2.28 or older run there.
"""

import shutil
import sys
import zipfile

from tasks import BACKEND, BUILD, run

LIMIT_MB = 250  # Lambda's limit for an unpacked package


def zip_folder(folder, target):
    """Zip with fixed dates and Linux permissions, so Windows builds work on Lambda
    and unchanged code gives an identical file."""
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(p for p in folder.rglob("*") if p.is_file()):
            entry = zipfile.ZipInfo(path.relative_to(folder).as_posix(), (2020, 1, 1, 0, 0, 0))
            entry.create_system = 3  # Linux
            entry.external_attr = 0o100644 << 16  # a normal file that anyone can read
            archive.writestr(entry, path.read_bytes(), zipfile.ZIP_DEFLATED)


def build_backend():
    target = BUILD / "backend"
    shutil.rmtree(target, ignore_errors=True)
    target.mkdir(parents=True)

    run(
        "uv", "pip", "install",
        "--python-version", "3.13",
        "--python-platform", "x86_64-manylinux_2_28",
        "--only-binary", ":all:",
        "--target", target,
        "-r", BACKEND / "requirements.txt",
    )  # fmt: skip
    shutil.copytree(BACKEND / "app", target / "app")

    # Command line tools, tests and caches are not needed on Lambda.
    shutil.rmtree(target / "bin", ignore_errors=True)
    (target / ".lock").unlink(missing_ok=True)  # left behind by uv
    for name in ("tests", "__pycache__"):
        for folder in list(target.rglob(name)):
            shutil.rmtree(folder)

    size_mb = sum(p.stat().st_size for p in target.rglob("*") if p.is_file()) / 1024**2
    archive = BUILD / "backend.zip"
    zip_folder(target, archive)
    print(f"Package: {size_mb:.1f} MB unpacked, {archive.stat().st_size / 1024**2:.1f} MB zipped")
    if size_mb >= LIMIT_MB:
        sys.exit(f"Stopped: the package is over Lambda's {LIMIT_MB} MB limit.")


if __name__ == "__main__":
    build_backend()

#!/usr/bin/env python3
"""Install supported vendor tools outside the repository using official sources."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import platform as host_platform
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
import zipfile

AMD_PACKAGES = {
    ('amd', 'windows'): (
        'https://github.com/GPUOpen-Tools/radeon_gpu_analyzer/releases/download/2.15/rga-windows-x64-2.15.zip',
        'rga-windows-2.15.zip',
        '1dd6fc63baa3ea00f0c4daf208b6139ca924566dd4305a77da0b6c5e52df2377',
        'rga-windows',
        None,
    ),
    ('amd', 'linux'): (
        'https://github.com/GPUOpen-Tools/radeon_gpu_analyzer/releases/download/2.15/rga-linux-2.15.tgz',
        'rga-linux-2.15.tgz',
        'e36b62bdd26e707eff5e9c89ff4c3839cc2b4ded2d0f19acc897d96fbbf0b2f1',
        'rga-2.15.0.30',
        'rga-2.15.0.30',
    ),
}

ARM_STUDIO_BASE = 'https://artifacts.tools.arm.com/arm-performance-studio'
ARM_EULA_URL = 'https://developer.arm.com/documentation/109779/latest/'
MALI_DIR = 'mali_offline_compiler'
LICENSE_DIR = 'license_terms'
MALI_PACKAGES = {
    # Arm's Artifactory provides direct downloads and SHA-256 checksums:
    # https://artifacts.tools.arm.com/arm-performance-studio/metadata/manifest_v3.json
    ('linux', 'x86_64'): {
        'version': '2026.7',
        'url': f'{ARM_STUDIO_BASE}/2026.7/Arm_Performance_Studio_2026.7_linux_x86-64.tgz',
        'filename': 'Arm_Performance_Studio_2026.7_linux_x86-64.tgz',
        'sha256': '390de2b75f5d28a1f23d0c83de805a7d0d25cee629e827552ebc64b08231c3b4',
    },
    ('darwin', 'arm64'): {
        'version': '2026.7',
        'url': f'{ARM_STUDIO_BASE}/2026.7/Arm_Performance_Studio_2026.7_macos_arm64.dmg',
        'filename': 'Arm_Performance_Studio_2026.7_macos_arm64.dmg',
        'sha256': '058e92c376d930d0876d185eaa0ff94f48a7bd467652c1803eb1cc461336fda4',
    },
    # Arm's latest macOS build is arm64; Intel Macs use the newest x86-64 release.
    ('darwin', 'x86_64'): {
        'version': '2025.2',
        'url': f'{ARM_STUDIO_BASE}/2025.2/Arm_Performance_Studio_2025.2_macos_x86-64.dmg',
        'filename': 'Arm_Performance_Studio_2025.2_macos_x86-64.dmg',
        'sha256': 'abaf4497ca0f3dd996da89bdfedf25db647c94bae05756e5086ea8b1128043ec',
    },
}


def digest(path):
    with path.open('rb') as file:
        return hashlib.file_digest(file, 'sha256').hexdigest()


def extract(archive, target):
    if zipfile.is_zipfile(archive):
        with zipfile.ZipFile(archive) as files:
            for item in files.infolist():
                path = (target / item.filename).resolve()
                if not path.is_relative_to(target.resolve()):
                    raise ValueError('Archive contains a path outside its directory')
            for item in files.infolist():
                path = target / item.filename
                if not path.resolve().is_relative_to(target.resolve()):
                    raise ValueError('Archive link escapes its directory')
                if item.is_dir():
                    path.mkdir(parents=True, exist_ok=True)
                    continue
                path.parent.mkdir(parents=True, exist_ok=True)
                recorded = item.external_attr >> 16
                if item.create_system == 3 and stat.S_ISLNK(recorded):
                    link = files.read(item).decode()
                    if not (path.parent / link).resolve().is_relative_to(target.resolve()):
                        raise ValueError('Archive symlink escapes its directory')
                    path.symlink_to(link)
                else:
                    with files.open(item) as source, path.open('wb') as output:
                        shutil.copyfileobj(source, output)
                    mode = (recorded & 0o777) if item.create_system == 3 else 0o644
                    path.chmod(mode | 0o600)
    else:
        with tarfile.open(archive, 'r:*') as files:
            files.extractall(target, filter='data')


def _archive_parts(name):
    path = PurePosixPath(name)
    if path.is_absolute():
        raise ValueError('Archive contains an absolute path')
    parts = tuple(part for part in path.parts if part not in ('', '.'))
    if '..' in parts:
        raise ValueError('Archive contains a path outside its directory')
    return parts


def extract_mali_archive(archive, target):
    suffix = archive.name.lower()
    if suffix.endswith('.zip'):
        extract(archive, target)
        return
    with tarfile.open(archive, 'r:*') as files:
        selected = []
        for member in files:
            parts = _archive_parts(member.name)
            if MALI_DIR in parts or LICENSE_DIR in parts:
                selected.append(member)
        if not selected:
            raise ValueError('Mali package does not contain mali_offline_compiler')
        files.extractall(target, members=selected, filter='data')


def find_mali_dir(root):
    candidates = sorted(
        path for path in Path(root).rglob(MALI_DIR)
        if path.is_dir() and (path / 'malioc').is_file()
    )
    if not candidates:
        raise ValueError('Mali package does not contain mali_offline_compiler/malioc')
    return candidates[0]


def find_license_dir(root, compiler_dir):
    candidates = sorted(path for path in Path(root).rglob(LICENSE_DIR) if path.is_dir())
    for candidate in candidates:
        if candidate.parent == compiler_dir.parent:
            return candidate
    return candidates[0] if candidates else None


def copy_mali_payload(source_root, destination):
    compiler = find_mali_dir(source_root)
    licenses = find_license_dir(source_root, compiler)
    shutil.copytree(compiler, destination / MALI_DIR, symlinks=True)
    if licenses:
        shutil.copytree(licenses, destination / LICENSE_DIR, symlinks=True)
    else:
        raise ValueError('Mali package does not contain the required license_terms directory')


def extract_mali_dmg(archive, target, mount_root):
    if sys.platform != 'darwin':
        raise ValueError('macOS DMG packages can only be extracted on macOS')
    mount_root.mkdir(parents=True, exist_ok=True)
    result = subprocess.run(
        [
            'hdiutil',
            'attach',
            '-nobrowse',
            '-readonly',
            '-noverify',
            '-noautoopen',
            '-mountpoint',
            str(mount_root),
            str(archive),
        ],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        detail = (result.stderr or result.stdout).strip()
        raise RuntimeError(f'Unable to mount {archive.name}: {detail or "hdiutil failed"}')
    try:
        copy_mali_payload(mount_root, target)
    finally:
        detach = subprocess.run(
            ['hdiutil', 'detach', str(mount_root)],
            capture_output=True,
            text=True,
        )
        if detach.returncode != 0:
            subprocess.run(
                ['hdiutil', 'detach', '-force', str(mount_root)],
                capture_output=True,
                text=True,
            )


def resolve_archive(url, filename, expected, root, source=None):
    if source is not None:
        archive = Path(source).expanduser().resolve()
        if not archive.is_file():
            raise ValueError(f'Archive not found: {archive}')
        if digest(archive) != expected:
            raise ValueError(f'{archive}: SHA-256 mismatch; refusing an unverified package')
        return archive
    archive = root / filename
    if archive.exists() and digest(archive) == expected:
        print(f'Using cached {archive}', flush=True)
        return archive
    print(f'Downloading {filename}', flush=True)
    print(f'Source: {url}', flush=True)
    temporary = archive.with_suffix(archive.suffix + '.download')
    try:
        request = urllib.request.Request(
            url,
            headers={'User-Agent': 'shader-offline-compiler-server/1.0'},
        )
        with urllib.request.urlopen(request, timeout=120) as response, temporary.open('wb') as output:
            shutil.copyfileobj(response, output)
        if digest(temporary) != expected:
            raise ValueError(f'{filename}: package checksum changed; refusing an unverified package')
        temporary.replace(archive)
    finally:
        temporary.unlink(missing_ok=True)
    return archive


def replace_directory(source, destination):
    backup = destination.with_name(destination.name + '.previous')
    if backup.exists():
        raise ValueError(f'{backup} already exists; inspect it before replacing the package')
    if destination.exists():
        destination.rename(backup)
    try:
        shutil.move(str(source), str(destination))
    except Exception:
        shutil.rmtree(destination, ignore_errors=True)
        if backup.exists():
            backup.rename(destination)
        raise
    if backup.exists():
        shutil.rmtree(backup)


def host_architecture():
    machine = host_platform.machine().lower()
    if machine in ('x86_64', 'amd64'):
        return 'x86_64'
    if machine in ('arm64', 'aarch64'):
        return 'arm64'
    return machine or 'unknown'


def mali_target(requested):
    if requested == 'windows':
        raise ValueError('Mali Offline Compiler installer supports Linux x86_64 and macOS only')
    current = 'darwin' if sys.platform == 'darwin' else 'linux' if sys.platform.startswith('linux') else 'windows'
    if requested == 'auto':
        os_name = current
    elif requested == 'macos':
        os_name = 'darwin'
    else:
        os_name = requested
    if os_name == 'darwin' and sys.platform != 'darwin':
        raise ValueError('macOS Arm Performance Studio packages can only be installed on macOS')
    arch = 'x86_64' if requested == 'linux' else host_architecture()
    key = (os_name, arch)
    if key not in MALI_PACKAGES:
        supported = ', '.join(f'{os}/{arch}' for os, arch in sorted(MALI_PACKAGES))
        raise ValueError(
            f'Arm Performance Studio is not available for {os_name}/{arch}; supported: {supported}'
        )
    return key


def amd_target(requested):
    if requested in ('auto', 'macos'):
        return 'linux' if requested == 'auto' and sys.platform.startswith('linux') else 'windows'
    return requested


def install_amd(target, root, archive_source=None):
    root = Path(root)
    root.mkdir(parents=True, exist_ok=True)
    key = ('amd', target)
    if key not in AMD_PACKAGES:
        raise ValueError(f'AMD RGA is not available for {target}')
    url, filename, expected, folder, nested = AMD_PACKAGES[key]
    archive = resolve_archive(url, filename, expected, root, archive_source)
    marker = root / folder / '.installed.json'
    if marker.exists():
        installed = json.loads(marker.read_text())
        if installed.get('sha256') == expected and installed.get('installerVersion') == 2:
            print(f'amd: installed at {root / folder}', flush=True)
            return root / folder
    with tempfile.TemporaryDirectory(prefix='.amd-', dir=root) as temporary:
        staging = Path(temporary)
        extract(archive, staging)
        source = staging / nested if nested else staging
        destination = root / folder
        try:
            replace_directory(source, destination)
            marker.write_text(
                json.dumps(
                    {
                        'vendor': 'amd',
                        'platform': target,
                        'sha256': expected,
                        'source': url,
                        'installerVersion': 2,
                    },
                    indent=2,
                )
            )
        except Exception:
            if destination.exists() and not marker.exists():
                shutil.rmtree(destination, ignore_errors=True)
            raise
    print(f'amd: installed at {destination}', flush=True)
    return destination


def install_mali(target, root, archive_source=None):
    root = Path(root)
    root.mkdir(parents=True, exist_ok=True)
    package = MALI_PACKAGES[target]
    archive = resolve_archive(
        package['url'],
        package['filename'],
        package['sha256'],
        root,
        archive_source,
    )
    destination = root / 'mali'
    marker = destination / '.installed.json'
    if destination.exists() and marker.exists():
        installed = json.loads(marker.read_text())
        if (
            installed.get('sha256') == package['sha256']
            and installed.get('version') == package['version']
            and installed.get('installerVersion') == 3
        ):
            print(f'mali: installed at {destination}', flush=True)
            return destination

    with tempfile.TemporaryDirectory(prefix='.mali-', dir=root) as temporary:
        workspace = Path(temporary)
        staging = workspace / 'installed'
        staging.mkdir()
        if package['filename'].lower().endswith('.dmg'):
            extract_mali_dmg(archive, staging, workspace / 'mount')
        else:
            extracted = workspace / 'extracted'
            extracted.mkdir()
            extract_mali_archive(archive, extracted)
            copy_mali_payload(extracted, staging)
        (staging / '.installed.json').write_text(
            json.dumps(
                {
                    'vendor': 'mali',
                    'platform': f'{target[0]}/{target[1]}',
                    'version': package['version'],
                    'sha256': package['sha256'],
                    'source': package['url'],
                    'license': ARM_EULA_URL,
                    'installerVersion': 3,
                },
                indent=2,
            )
        )
        replace_directory(staging, destination)
    print(f'mali: installed at {destination}', flush=True)
    print(f'mali: compiler at {destination / MALI_DIR / "malioc"}', flush=True)
    print(f'mali: license terms at {destination / LICENSE_DIR}', flush=True)
    return destination


def confirm_arm_license(accepted):
    if accepted:
        return
    if not sys.stdin.isatty():
        raise ValueError(
            'Arm Performance Studio requires accepting the Arm EULA. '
            f'Re-run with --accept-license. EULA: {ARM_EULA_URL}'
        )
    print(f'Arm Performance Studio EULA: {ARM_EULA_URL}')
    print("Type 'yes' to confirm that you accept the Arm EULA and continue: ", end='', flush=True)
    if input().strip().lower() != 'yes':
        raise ValueError('Arm EULA not accepted; installation aborted')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--vendor', choices=['mali', 'amd', 'all'], default='amd')
    parser.add_argument(
        '--platform',
        choices=['auto', 'linux', 'macos', 'windows'],
        default='auto',
        help='target package platform; macOS uses Windows RGA through Wine',
    )
    parser.add_argument('--directory', type=Path, help='vendor tools cache directory')
    parser.add_argument('--archive', type=Path, help='already downloaded vendor archive')
    parser.add_argument(
        '--accept-license',
        action='store_true',
        help='confirm acceptance of the Arm End User License Agreement for Mali',
    )
    args = parser.parse_args()
    if args.vendor == 'all' and args.archive:
        parser.error('--archive can only be used with one vendor')

    base = Path.home() / (
        'Library/Caches' if sys.platform == 'darwin' else '.cache'
    ) / 'shader-offline-compiler-server/vendor-tools'
    root = (args.directory or Path(os.environ.get('VENDOR_TOOLS_DIR', base))).resolve()
    root.mkdir(parents=True, exist_ok=True)
    vendors = ['mali', 'amd'] if args.vendor == 'all' else [args.vendor]

    try:
        if 'mali' in vendors:
            confirm_arm_license(args.accept_license)
        for vendor in vendors:
            if vendor == 'mali':
                install_mali(mali_target(args.platform), root, args.archive)
            else:
                install_amd(amd_target(args.platform), root, args.archive)
    except (OSError, RuntimeError, ValueError) as error:
        parser.exit(1, f'error: {error}\n')
    print(f'Vendor tool directory: {root}')
    print('Vendor tools remain subject to their respective licenses.')


if __name__ == '__main__':
    main()

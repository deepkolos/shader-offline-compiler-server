import importlib.util
import io
from pathlib import Path
import stat
import tarfile
import tempfile
import unittest
from unittest import mock
import zipfile

spec = importlib.util.spec_from_file_location(
    'vendor_installer', Path(__file__).parents[1] / 'scripts/install-vendor-tools.py'
)
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)


def write_tar(path, entries):
    with tarfile.open(path, 'w:gz') as archive:
        for name, content, mode in entries:
            info = tarfile.TarInfo(name)
            info.size = len(content)
            info.mode = mode
            archive.addfile(info, io.BytesIO(content))


def write_mali_tar(path):
    write_tar(
        path,
        [
            ('Arm Performance Studio 2026.7/mali_offline_compiler/malioc', b'binary', 0o755),
            (
                'Arm Performance Studio 2026.7/mali_offline_compiler/graphics/libMali.dylib',
                b'library',
                0o644,
            ),
            (
                'Arm Performance Studio 2026.7/license_terms/license_agreement.txt',
                b'license',
                0o644,
            ),
            ('Arm Performance Studio 2026.7/streamline/unused.bin', b'unused', 0o644),
        ],
    )


class VendorArchiveTests(unittest.TestCase):
    def test_windows_dos_attributes_do_not_remove_dll_read_permission(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            archive = root / 'windows.zip'
            member = zipfile.ZipInfo('compiler.dll')
            member.create_system = 0
            member.external_attr = 0x200020
            with zipfile.ZipFile(archive, 'w') as output:
                output.writestr(member, b'library')
            target = root / 'installed'
            target.mkdir()
            installer.extract(archive, target)
            self.assertTrue((target / member.filename).stat().st_mode & stat.S_IRUSR)
            self.assertEqual((target / member.filename).read_bytes(), b'library')

    def test_archive_symlinks_and_executable_modes_are_preserved(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            archive = root / 'mac.zip'
            executable = zipfile.ZipInfo('Framework/Versions/A/core')
            executable.create_system = 3
            executable.external_attr = (stat.S_IFREG | 0o755) << 16
            link = zipfile.ZipInfo('Framework/Versions/Current')
            link.create_system = 3
            link.external_attr = (stat.S_IFLNK | 0o777) << 16
            with zipfile.ZipFile(archive, 'w') as output:
                output.writestr(executable, b'framework')
                output.writestr(link, 'A')
            target = root / 'installed'
            target.mkdir()
            installer.extract(archive, target)
            self.assertTrue((target / link.filename).is_symlink())
            self.assertEqual((target / link.filename / 'core').read_bytes(), b'framework')
            self.assertTrue((target / executable.filename).stat().st_mode & stat.S_IXUSR)

    def test_archive_paths_cannot_escape_the_install_directory(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            archive = root / 'invalid.zip'
            with zipfile.ZipFile(archive, 'w') as output:
                output.writestr('../escaped', b'bad')
            target = root / 'installed'
            target.mkdir()
            with self.assertRaises(ValueError):
                installer.extract(archive, target)
            self.assertFalse((root / 'escaped').exists())

    def test_mali_tar_extracts_only_compiler_payload_and_license_terms(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            archive = root / 'mali.tgz'
            write_mali_tar(archive)
            extracted = root / 'extracted'
            extracted.mkdir()
            installer.extract_mali_archive(archive, extracted)
            installed = root / 'installed'
            installed.mkdir()
            installer.copy_mali_payload(extracted, installed)
            compiler = installed / 'mali_offline_compiler' / 'malioc'
            self.assertTrue(compiler.is_file())
            self.assertTrue(compiler.stat().st_mode & stat.S_IXUSR)
            self.assertTrue((installed / 'license_terms' / 'license_agreement.txt').is_file())
            self.assertFalse((installed / 'streamline').exists())

    def test_mali_tar_rejects_path_traversal(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            archive = root / 'mali.tgz'
            write_tar(
                archive,
                [('Arm/mali_offline_compiler/../../escaped', b'bad', 0o644)],
            )
            with self.assertRaises(ValueError):
                installer.extract_mali_archive(archive, root / 'extracted')

    def test_install_mali_verifies_archive_and_preserves_license(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            archive = root / 'archive.tgz'
            write_mali_tar(archive)
            checksum = installer.digest(archive)
            package = {
                'version': 'test',
                'url': 'https://example.invalid/mali.tgz',
                'filename': 'mali.tgz',
                'sha256': checksum,
            }
            with mock.patch.dict(
                installer.MALI_PACKAGES,
                {('linux', 'x86_64'): package},
                clear=False,
            ):
                installed = installer.install_mali(
                    ('linux', 'x86_64'),
                    root / 'vendor-tools',
                    archive_source=archive,
                )
            self.assertTrue((installed / 'mali_offline_compiler' / 'malioc').is_file())
            self.assertTrue((installed / 'license_terms' / 'license_agreement.txt').is_file())
            marker = (installed / '.installed.json').read_text()
            self.assertIn('"sha256": "' + checksum + '"', marker)
            self.assertIn(installer.ARM_EULA_URL, marker)

    def test_resolve_archive_rejects_checksum_mismatch(self):
        with tempfile.TemporaryDirectory() as directory:
            archive = Path(directory) / 'archive.tgz'
            archive.write_bytes(b'not the expected package')
            with self.assertRaises(ValueError):
                installer.resolve_archive('https://example.invalid/archive.tgz', 'archive.tgz', '0' * 64, Path(directory), archive)

    def test_mali_platform_selection(self):
        cases = [
            ('linux', 'x86_64', 'auto', ('linux', 'x86_64')),
            ('darwin', 'arm64', 'auto', ('darwin', 'arm64')),
            ('darwin', 'x86_64', 'auto', ('darwin', 'x86_64')),
            ('darwin', 'arm64', 'linux', ('linux', 'x86_64')),
        ]
        for current_platform, machine, requested, expected in cases:
            with self.subTest(platform=current_platform, machine=machine, requested=requested):
                with mock.patch.object(installer.sys, 'platform', current_platform), mock.patch.object(
                    installer.host_platform, 'machine', return_value=machine
                ):
                    self.assertEqual(installer.mali_target(requested), expected)

    def test_arm_license_requires_explicit_acceptance(self):
        with mock.patch.object(installer.sys.stdin, 'isatty', return_value=False):
            with self.assertRaises(ValueError):
                installer.confirm_arm_license(False)

    def test_mali_platform_rejects_unsupported_targets(self):
        with mock.patch.object(installer.sys, 'platform', 'linux'), mock.patch.object(
            installer.host_platform, 'machine', return_value='aarch64'
        ):
            with self.assertRaises(ValueError):
                installer.mali_target('auto')
            with self.assertRaises(ValueError):
                installer.mali_target('macos')
        with self.assertRaises(ValueError):
            installer.mali_target('windows')


if __name__ == '__main__':
    unittest.main()

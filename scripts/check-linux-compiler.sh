#!/bin/sh
set -eu
compiler_dir=${1:-${MALI_LINUX_DIR:-}}
if [ -z "$compiler_dir" ] || [ ! -f "$compiler_dir/malioc" ]; then
  echo 'Usage: scripts/check-linux-compiler.sh /absolute/path/to/Linux/mali_offline_compiler' >&2
  exit 1
fi
binary_type=$(file -b "$compiler_dir/malioc")
case "$binary_type" in
  *ELF*64-bit*x86-64*) ;;
  *) echo "Expected Linux x86_64 ELF malioc; found: $binary_type" >&2; exit 1 ;;
esac
if [ ! -x "$compiler_dir/malioc" ]; then
  echo 'malioc must be executable; run chmod +x on the Linux binary.' >&2
  exit 1
fi
if [ ! -d "$compiler_dir/graphics" ] || [ ! -d "$compiler_dir/external" ]; then
  echo 'Mount the complete mali_offline_compiler directory including graphics/ and external/.' >&2
  exit 1
fi
echo "Linux compiler directory validated: $compiler_dir"

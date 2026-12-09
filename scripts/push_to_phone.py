#!/usr/bin/env python3
"""
Push HoliAtlas Droid project to Android phone via ADB wireless debugging.
Requires: adb_shell Python package (pip install adb-shell)
"""

import sys
import os
import shutil
from pathlib import Path

try:
    from adb.protocol import Protocol
    from adb.device import Device
    from adb.signing import PythonRSASigner
    from adb.host import Host
except ImportError as e:
    print(f"Error: adb_shell not fully available: {e}")
    print("Install with: pip install adb-shell")
    sys.exit(1)


def push_project(host_ip: str, host_port: int = 5555, remote_path: str = "/sdcard/HoliAtlas"):
    """
    Push the entire HoliAtlas Droid project to the Android phone.
    """
    project_root = Path(__file__).parent.parent
    
    print(f"Connecting to {host_ip}:{host_port}...")
    
    try:
        host = Host()
        device = host.connect(host=host_ip, port=host_port)
        print(f"Connected! Device: {device.get_serial_no()}")
    except Exception as e:
        print(f"Failed to connect: {e}")
        print("\nMake sure:")
        print("  1. Wireless debugging is enabled on your phone")
        print("  2. You've authorized this computer on the phone")
        print("  3. The IP and port are correct")
        return False

    # Create remote directory
    print(f"Creating remote directory: {remote_path}")
    device.shell(f"mkdir -p {remote_path}")

    # Files/dirs to push
    push_items = [
        "package.json",
        "tsconfig.json",
        "vite.config.ts",
        "index.html",
        "src",
        "public",
        "scripts",
        "assets",
    ]

    for item in push_items:
        local = project_root / item
        remote = f"{remote_path}/{item}"
        
        if not local.exists():
            print(f"  SKIP (not found): {item}")
            continue
        
        if local.is_file():
            print(f"  Pushing file: {item}")
            device.push(str(local), remote)
        elif local.is_dir():
            print(f"  Pushing directory: {item}")
            # Push directory contents
            for f in local.rglob("*"):
                if f.is_file():
                    rel = f.relative_to(local)
                    remote_file = f"{remote_path}/{item}/{rel}"
                    # Create parent directories
                    device.shell(f"mkdir -p {os.path.dirname(remote_file)}")
                    device.push(str(f), remote_file)

    # Install dependencies and run
    print("\nProject pushed successfully!")
    print(f"\nTo run on your phone (via Termux or adb shell):")
    print(f"  cd {remote_path}")
    print(f"  npm install")
    print(f"  npm run dev  -- --host 0.0.0.0")
    print(f"\nThen access: http://<phone-ip>:3000")

    device.close()
    return True


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python scripts/push_to_phone.py <phone-ip> [port] [remote-path]")
        print("\nExample: python scripts/push_to_phone.py 192.168.1.100 5555 /sdcard/HoliAtlas")
        print("\nTo find your phone's IP:")
        print("  - Settings > System > Developer options > Wireless debugging")
        sys.exit(1)

    ip = sys.argv[1]
    port = int(sys.argv[2]) if len(sys.argv) > 2 else 5555
    remote = sys.argv[3] if len(sys.argv) > 3 else "/sdcard/HoliAtlas"

    push_project(ip, port, remote)
#!/usr/bin/env python3
"""Configure the domain deployment without putting merchant secrets in shell arguments."""
import argparse
import getpass
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('provider', choices=['stripe', 'razorpay'])
    provider = parser.parse_args().provider
    os.chdir(Path(__file__).resolve().parents[1])
    root = Path('.clinic/private')
    target = root / (provider + '.json')
    if not sys.stdin.isatty() or not sys.stderr.isatty():
        sys.exit('Run from an interactive terminal.')
    if not root.is_dir() or (root.parent.stat().st_mode & 0o077):
        sys.exit('Use the domain deployment with a private .clinic directory.')
    if target.exists():
        sys.exit('Configuration already exists. No files changed.')
    if provider == 'stripe':
        key = getpass.getpass('Stripe test secret key: ').strip()
        if not re.fullmatch(r'sk_test_[a-zA-Z0-9]{8,200}',key):
            sys.exit('Expected a Stripe test key.')
        config = dict(secretKey=key,origin='https://iktaratech.com:9019')
    else:
        key = getpass.getpass('Razorpay test key ID: ').strip()
        if not re.fullmatch(r'rzp_test_[a-zA-Z0-9]{1,64}',key):
            sys.exit('Expected a Razorpay test key ID.')
        secret = getpass.getpass('Matching test secret: ').strip()
        if not 8 <= len(secret) <= 256:
            sys.exit('Invalid secret length.')
        config = dict(keyId=key,secret=secret)
    with tempfile.NamedTemporaryFile(mode='w', dir=root) as file:
        json.dump(config,file)
        file.flush()
        os.fchown(file.fileno(),-1,1000) # Clinic container runs as node
        os.fchmod(file.fileno(),0o440)
        os.link(file.name,target)
    print('Saved test configuration. Restarting only the clinic service.')
    subprocess.run(['docker','compose','-f','compose.yaml','-f','compose.domain.yaml','restart','clinic'],check=True)
    print('After startup, reserve a fictional visit and verify a test payment. Credentials have not yet been verified.')

if __name__ == '__main__':
    main()

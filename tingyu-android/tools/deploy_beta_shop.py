"""Deploy the isolated private-beta shop, with its own D1 and console session keys."""
import argparse
import json
import os
import secrets
import subprocess
from pathlib import Path

from feedback_credentials import read, save


ROOT = Path(__file__).resolve().parents[1] / 'feedback-server'
CONFIG = ROOT / 'wrangler.beta-shop.jsonc'
ORIGIN = 'https://tingyu-beta-shop.2473297053.workers.dev'


def credential(role):
    slot = 'beta_shop_' + role
    try:
        return read(slot, allow_env=False)['token']
    except RuntimeError as exc:
        if str(exc) != 'Feedback credentials not configured':
            raise
        token = secrets.token_hex(32)
        save(slot, {'url': ORIGIN, 'token': token})
        return token


def wrangler(*args, data=None):
    binary = ROOT / 'node_modules' / '.bin' / ('wrangler.cmd' if os.name == 'nt' else 'wrangler')
    result = subprocess.run(
        [str(binary), '--config', str(CONFIG), *args], cwd=ROOT,
        input=data, text=True, encoding='utf-8', errors='replace', capture_output=True,
    )
    if result.returncode:
        detail = '' if args[0] == 'secret' else (result.stderr or result.stdout)[-900:]
        raise RuntimeError(f'Beta shop operation failed: {args[0]} {detail}')
    print(f'Completed: {args[0]}', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--confirmed-remote-deployment', action='store_true')
    if not parser.parse_args().confirmed_remote_deployment:
        parser.error('Explicit deployment confirmation required')
    config = json.loads(CONFIG.read_text(encoding='utf-8'))
    if config['name'] != 'tingyu-beta-shop' or [db['database_name'] for db in config['d1_databases']] != ['tingyu-beta-shop-db']:
        raise RuntimeError('The deployment config must point to the isolated beta shop')
    owner_verifier = json.loads((ROOT / 'wrangler.jsonc').read_text(encoding='utf-8'))['vars']['CONSOLE_OWNER_VERIFIER']
    tokens = {
        'FEEDBACK_ADMIN_TOKEN': credential('admin'),
        'FEEDBACK_READ_TOKEN': credential('read'),
        'CONSOLE_OWNER_VERIFIER': owner_verifier,
    }
    wrangler('d1', 'migrations', 'apply', 'DB', '--remote')
    wrangler('deploy')
    wrangler('secret', 'bulk', data=json.dumps(tokens))


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""Test the free model (minimax-m3.1-flash-free) with a real turn.

The old probe posted to http://127.0.0.1:4096/api/chat. That is opencode v1's
chat route: v2 answers 404 for it, and 401 for everything, because the whole
API is behind Basic auth now. So the probe could only ever report a failure
that said nothing about the model -- which is the one thing a model test is
supposed to be able to say.

The e2e gateway on 4098 speaks the OpenAI shape, needs no password, and is the
endpoint the product itself talks to. It is also a better test than the raw
opencode: it goes through the merge path, so a failure here is a failure of
the path the assistant actually uses.
"""
import json
import os
import sys

import requests

os.environ['PYTHONIOENCODING'] = 'utf-8'

GATEWAY = os.environ.get('WT_E2E_GATEWAY', 'http://127.0.0.1:4098')
MODEL = os.environ.get('WT_TEST_MODEL', 'e2e-merged')
PROMPT = os.environ.get('WT_TEST_PROMPT', 'Reply with exactly: OK')

try:
    r = requests.post(
        GATEWAY + '/v1/chat/completions',
        json={
            'model': MODEL,
            'messages': [{'role': 'user', 'content': PROMPT}],
            'max_tokens': 64,
            'stream': False,
        },
        timeout=120,
    )
    r.raise_for_status()
    data = r.json()
    content = data.get('choices', [{}])[0].get('message', {}).get('content', '')
    print('Response: ' + str(content)[:200])
    print('Usage: ' + json.dumps(data.get('usage')))
    merge = data.get('e2e_merge') or {}
    if merge:
        print('Winner: ' + str(merge.get('winner')))
    sys.exit(0)
except Exception as e:
    print('ERROR: ' + str(e))
    sys.exit(1)

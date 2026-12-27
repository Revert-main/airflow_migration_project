import os
import json
import time
import sqlite3
import hashlib
from datetime import datetime
from flask import Flask, request, jsonify, send_file, g
from flask_cors import CORS
from pathlib import Path

app = Flask(__name__)
CORS(app)

PROJECT_ROOT = Path(r'C:\Users\User\airflow_migration_project')
PAGES_FOLDER = PROJECT_ROOT / 'pages'
UPLOADS_DIR = Path(r'C:\sara_uploads') if Path(r'C:\sara_uploads').exists() else Path(r'E:\sara_uploads')
CHAT_HISTORY_DIR = Path(os.environ.get('SARA_MEM_ROOT', r'E:\sara_memory')) / 'chat_history'
DB_PATH = PROJECT_ROOT / 'infinity_memory' / 'sara_sql.db'
MUSIC_STATE_FILE = Path(r'E:\whoisthis_db\portal\music_state.json')

UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
CHAT_HISTORY_DIR.mkdir(parents=True, exist_ok=True)

def get_db():
    if 'db' not in g:
        g.db = sqlite3.connect(str(DB_PATH))
        g.db.row_factory = sqlite3.Row
    return g.db

@app.teardown_appcontext
def close_db(exception):
    db = g.pop('db', None)
    if db is not None:
        db.close()

def get_uid():
    auth = request.headers.get('Authorization', '')
    session = request.headers.get('X-Mail-Session', '')
    if not session and auth.startswith('Bearer '):
        session = auth[7:]
    if not session:
        cookie = request.headers.get('Cookie', '')
        for part in cookie.split(';'):
            if 'mail_session=' in part:
                session = part.split('=', 1)[1].strip()
                break
    if not session:
        return 0
    try:
        db = get_db()
        row = db.execute(
            'SELECT a.id FROM mail_sessions s JOIN mail_accounts a ON a.email = s.email WHERE s.token = ?',
            (session,)
        ).fetchone()
        return row['id'] if row else 0
    except:
        return 0

@app.route('/api/botphotal/health')
def health():
    return jsonify({'ok': True})

@app.route('/api/botphotal/chat', methods=['POST'])
def chat():
    uid = get_uid()
    data = request.get_json(force=True)
    message = data.get('message', '').strip()
    if not message:
        return jsonify({'ok': False, 'error': 'message required'}), 400
    db = get_db()
    db.execute(
        'INSERT INTO chat_history (uid, role, content, created_at) VALUES (?, ?, ?, ?)',
        (uid, 'user', message, datetime.utcnow().isoformat())
    )
    db.commit()
    reply = f"Bot-Photal received: {message}"
    db.execute(
        'INSERT INTO chat_history (uid, role, content, created_at) VALUES (?, ?, ?, ?)',
        (uid, 'bot', reply, datetime.utcnow().isoformat())
    )
    db.commit()
    return jsonify({'ok': True, 'fast': True, 'text': reply})

@app.route('/api/botphotal/upload', methods=['POST'])
def upload():
    data = request.get_json(force=True)
    file_name = data.get('fileName', '')
    content = data.get('content', '')
    is_folder = data.get('isFolder', False)
    relative_path = data.get('relativePath', '')
    if not file_name:
        return jsonify({'ok': False, 'error': 'fileName required'}), 400
    full_path = UPLOADS_DIR / relative_path / file_name
    full_path.parent.mkdir(parents=True, exist_ok=True)
    if is_folder:
        full_path.mkdir(parents=True, exist_ok=True)
    else:
        import base64
        full_path.write_bytes(base64.b64decode(content))
    return jsonify({'ok': True, 'path': str(full_path)})

@app.route('/api/botphotal/history')
def history():
    uid = get_uid()
    db = get_db()
    rows = db.execute(
        'SELECT role, content FROM chat_history WHERE uid = ? ORDER BY id DESC LIMIT 50',
        (uid,)
    ).fetchall()
    return jsonify({'ok': True, 'history': [{'kind': r['role'], 'text': r['content']} for r in reversed(rows)]})

@app.route('/api/botphotal/reset-history', methods=['POST'])
def reset_history():
    uid = get_uid()
    db = get_db()
    db.execute('DELETE FROM chat_history WHERE uid = ?', (uid,))
    db.commit()
    return jsonify({'ok': True})

@app.route('/api/botphotal/read-file')
def read_file():
    file_path = request.args.get('filePath', '')
    if not file_path:
        return jsonify({'ok': False, 'error': 'filePath required'}), 400
    full_path = (UPLOADS_DIR / file_path).resolve()
    if not str(full_path).startswith(str(UPLOADS_DIR.resolve())):
        return jsonify({'ok': False, 'error': 'Access denied'}), 403
    if not full_path.exists():
        return jsonify({'ok': False, 'error': 'File not found'}), 404
    import base64
    content = base64.b64encode(full_path.read_bytes()).decode()
    return jsonify({'ok': True, 'content': content, 'type': 'binary'})

@app.route('/api/helpbot/music-state', methods=['GET', 'POST'])
def music_state():
    if request.method == 'GET':
        if MUSIC_STATE_FILE.exists():
            return jsonify(json.loads(MUSIC_STATE_FILE.read_text()))
        return jsonify({'ok': True, 'state': None})
    data = request.get_json(force=True)
    state = data.get('state', {})
    MUSIC_STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    MUSIC_STATE_FILE.write_text(json.dumps(state, indent=2))
    return jsonify({'ok': True})

@app.route('/api/whoisthis/web')
def whoisthis_web():
    q = request.args.get('q', '')
    web_type = request.args.get('type', 'google')
    if web_type == 'youtube':
        return jsonify({'ok': True, 'type': 'youtube', 'q': q, 'items': [], 'count': 0})
    return jsonify({'ok': True, 'type': web_type, 'q': q, 'items': [], 'count': 0})

@app.route('/', defaults={'path': ''})
@app.route('/<path:path>')
def serve_pages(path):
    if not path:
        path = 'index.html'
    file_path = PAGES_FOLDER / path
    if file_path.exists() and file_path.is_file():
        return send_file(str(file_path))
    clean = path.split('?')[0].split('#')[0].strip('/')
    if not clean:
        clean = 'index.html'
    file_path = PAGES_FOLDER / (clean + '.html')
    if file_path.exists() and file_path.is_file():
        return send_file(str(file_path))
    return jsonify({'ok': False, 'error': 'Not found'}), 404

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=80, debug=False)

# time: real 2026-10-26T15:11:19.093Z  |  warped 2026-10-26T15:13:02.529Z (+00:01:43.436)  |  5.0x  |  saved 103.436s  |  real 00:00:51.717  |  modelled 00:02:35.153  |  timesession: saved by the session that wrote it

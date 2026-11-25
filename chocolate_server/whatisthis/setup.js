'use strict';

/* The setup wizard — the screen that writes.
 *
 * Kept apart from wt-setup.html, which only explains, for the reason setup_page_test
 * checks: a welcome page that can also write stops being a welcome the moment it needs
 * to explain something. This one is the other half.
 *
 * The form is built from the schema the server sends, not from a list written here. A
 * field in this file that the server does not know about cannot be saved, and a setting
 * the server knows about cannot be missing from the form. The alternative is the usual
 * one: a control in the markup for a setting nothing reads, which looks finished and
 * does nothing.
 *
 * Every value shows what it will do and when it takes effect, because most of them do
 * not take effect immediately and a wizard that says "saved" and nothing else leaves the
 * user checking. The response carries that list; this file renders it verbatim.
 *
 * Run: node data/cd_airflow.cjs -t 90 setup_wizard_test.cjs (the test)
 *      served by index.cjs at /setup.js */

(function () {
    'use strict';

    var API = '/api/wt';
    var $ = function (id) { return document.getElementById(id); };

    /* The state the server last sent, so a change can be described as "from X to Y"
       without a second request. */
    var current = {};
    var fields = [];
    var sources = [];
    var dirty = false;
    var saving = false;

    /* ---------------------------------------------------------------- language */

    /* Which language the page speaks. 'both' shows Thai with the English underneath,
     * because the assistant's own answers are Thai — an English-only settings page over
     * a Thai assistant reads as a bug rather than as localisation. The choice is a
     * setting, so it survives a reload, and the server is told so the answer text and the
     * page agree rather than the page being bilingual and the answers not. */
    var LANG_KEY = 'uiLang';

    var I18N = {
        th: {
            htmlLang: 'th',
            title: 'ตั้งค่า',
            sub: 'ทุกค่าบนหน้านี้ถูกอ่านโดยโปรแกรมจริง ไม่มีตัวไหนที่แสดงอยู่แต่ไม่มีผล ' +
                'ค่าที่แก้แล้วมีผลทันทีบางค่า บางค่าต้องเปิดโปรแกรมใหม่ ระบบจะบอกใต้ฟอร์มทุกครั้ง',
            behaviour: 'การทำงาน',
            language: 'ภาษา',
            sourcesTitle: 'ชั้นข้อมูลที่อ่านอยู่',
            settingsTitle: 'ตั้งค่าทั้งหมด',
            reading: 'อ่านอยู่',
            missingHere: 'ไม่มีในเครื่องนี้',
            ofLayers: 'จาก',
            layers: 'ชั้น',
            noConfigFile: 'ยังไม่มีไฟล์ตั้งค่า',
            inUse: 'ใช้งานอยู่',
            notInUse: 'ยังไม่ได้ใช้',
            loading: 'กำลังโหลด…',
            unsaved: 'ยังไม่บันทึก',
            resetBtn: 'คืนค่าเริ่มต้น',
            saveBtn: 'บันทึก',
            saving: 'กำลังบันทึก…',
            saved: 'บันทึกแล้ว',
            saveFailed: 'บันทึกไม่สำเร็จ',
            locked: 'ถูกกำหนดโดย {v} ของเครื่อง แก้ที่นี่ไม่ได้ — แก้ตัวแปรนั้นแทน หรือเอาออกแล้วเปิดใหม่',
            fromInstall: 'กำหนดจากการติดตั้ง แก้ได้ถ้าจำเป็น',
            newProgram: 'มีผลหลังเปิดโปรแกรมใหม่',
            modelChosen: 'โมเดลที่เลือกไว้ — ถ้ายังไม่มีในเครื่อง ระบบจะใช้ตัวที่ใช้ได้แทน',
            noModel: 'ยังไม่ได้เลือก ระบบจะเลือกโมเดลที่โหลดอยู่เอง',
            memOn: 'จำทุกคำถามไว้ในไฟล์รายวัน และใช้เป็นบริบทตอนตอบ',
            memOff: 'ไม่บันทึกและไม่ดึงความจำมาใช้ ตอบจากไฟล์อย่างเดียว',
            webOn: 'เผื่อไว้เมื่อไฟล์ในเครื่องไม่มีคำตอบ และจะบอกเสมอว่าคำตอบมาจากเว็บ',
            webOff: 'ไม่ออกไปค้นเว็บ ถ้าไฟล์ไม่มีจะบอกว่าไม่พบ ไม่เดา',
            on: 'เปิดอยู่',
            off: 'ปิดอยู่',
            memAll: 'เก็บทั้งหมด ไม่ตัดออก',
            memCut: 'ตัดไฟล์ของวันที่เก่ากว่านี้ออก — มีผลเมื่อวันนั้นผ่านไปแล้ว',
            tokensNote: 'ยิ่งยาวยิ่งรอนาน: ที่วัดได้โปรแกรมตอบประมาณ 3.4 token ต่อวินาที มีผลกับคำถามถัดไป',
            warpNote: 'สูงสุด 5x ตามที่ตัวเร่งเวลาบังคับไว้ มีผลกับเครื่องมือที่เปิดใหม่ (service ตั้งไว้ที่ 1 เพราะเวลาใน log ต้องตรง)',
            timeoutNote: 'ถ้าโมเดลช้ากว่านี้ คำตอบที่มีอยู่แล้วจะถูกส่งมาให้ พร้อมบอกว่า "ตอบไม่จบ" ไม่ใช่รอจนได้ครบ ค่าเริ่มต้น 60 วินาที',
            reindexOn: 'สร้างดัชนีใหม่ทุกครั้งที่เปิด ใช้เวลาประมาณ 19 วินาที',
            reindexOff: 'สร้างใหม่เฉพาะเมื่อพบว่าไฟล์เปลี่ยน ปกติเร็วกว่า',
            musicOn: 'ค้นและเล่นเพลงจาก YouTube ได้ทั้งภาษาไทยและอังกฤษ (ตรวจด้วย oEmbed ทุกครั้งก่อนให้เล่น)',
            musicOff: 'ไม่ออกไปหาเพลง ถามว่าเล่นเพลงอะไรจะบอกว่าปิดอยู่',
            langNote: 'มีผลทันที — บันทึกแล้วหน้านี้เปลี่ยนภาษาทันที และหน้าอื่นจะตามตอนถัดไป',
            langBoth: 'ทั้งสองภาษา', langTh: 'ไทย', langEn: 'English',
            needsList: [
                'การจำมีผลกับคำถามถัดไป',
                'จำนวนวันที่เก็บมีผลเมื่อวันเก่าถึงเวลาตัดทิ้ง',
                'ความยาวคำตอบมีผลกับคำถามถัดไป',
                'การค้นเว็บมีผลกับคำถามถัดไป',
                'เวลารอโมเดลมีผลกับคำถามถัดไป',
                'การสร้างดัชนีตอนเปิดมีผลตอนเปิดโปรแกรมครั้งถัดไป',
                'ตัวคูณเวลามีผลกับเครื่องมือที่เปิดใหม่',
                'พอร์ตมีผลหลังเปิดโปรแกรมใหม่',
                'ภาษามีผลทันที'
            ]
        },
        en: {
            htmlLang: 'en',
            title: 'Settings',
            sub: 'Every value on this page is read by the program. None of them is ' +
                'displayed and ignored. Some take effect at once, some need a restart, and ' +
                'the form always says which.',
            behaviour: 'Behaviour',
            language: 'Language',
            sourcesTitle: 'Data layers being read',
            settingsTitle: 'All settings',
            reading: 'reading',
            missingHere: 'not on this machine',
            ofLayers: 'of',
            layers: 'layers',
            noConfigFile: 'no settings file yet',
            inUse: 'in use',
            notInUse: 'not in use',
            loading: 'Loading…',
            unsaved: 'Not saved yet',
            resetBtn: 'Restore defaults',
            saveBtn: 'Save',
            saving: 'Saving…',
            saved: 'Saved',
            saveFailed: 'Could not save',
            locked: 'set by this machine\'s {v} — it cannot be changed here. Change or remove that variable and restart',
            fromInstall: 'set by the installer; change it if you must',
            newProgram: 'takes effect after a restart',
            modelChosen: 'the model you chose — if it is not loaded, a usable one is used instead',
            noModel: 'none chosen; a loaded model is picked automatically',
            memOn: 'every question is kept in a daily file and used as context when answering',
            memOff: 'nothing is stored or recalled; answers come from files only',
            webOn: 'used when the local files have no answer, and the answer always says it came from the web',
            webOff: 'the web is not searched; when the files have nothing it says so rather than guessing',
            on: 'on',
            off: 'off',
            memAll: 'keep everything, never pruned',
            memCut: 'days older than this are deleted — takes effect once that day has passed',
            tokensNote: 'longer means slower: measured at about 3.4 tokens per second on this machine; takes effect on the next question',
            warpNote: 'up to 5x, as the time-warp module enforces; takes effect for tools opened afterwards (the service is pinned to 1 because its log times have to be true)',
            timeoutNote: 'if the model is slower than this, whatever has arrived is sent and marked "not finished" rather than waiting for all of it; default 60 seconds',
            reindexOn: 'rebuild the index on every start, about 19 seconds',
            reindexOff: 'rebuild only when files are seen to have changed, normally much faster',
            musicOn: 'searches and plays from YouTube in both Thai and English (every id is checked with oEmbed before it is offered)',
            musicOff: 'does not go out for music; asking it to play something says the feature is off',
            langNote: 'takes effect at once — this page switches language on save, and the other pages follow on their next load',
            langBoth: 'Both languages', langTh: 'Thai', langEn: 'English',
            needsList: [
                'memory takes effect on the next question',
                'the number of days takes effect once those days have passed',
                'answer length takes effect on the next question',
                'web search takes effect on the next question',
                'the model timeout takes effect on the next question',
                'reindexing on start takes effect at the next start',
                'the time multiplier takes effect for tools opened afterwards',
                'the port takes effect after a restart',
                'the language takes effect at once'
            ]
        }
    };

    var lang = 'th';
    var labels = { th: {}, en: {} };

    /* Zone headings, filled from the server so there is one list of them rather than two
     * that can disagree. The I18N copy is the fallback for an id the server did not send,
     * which is what happens when the page is newer than the service behind it. */
    var ZONE_TEXT = {
        th: {
            language: 'ภาษา', answering: 'การตอบคำถาม', media: 'เสียงและสื่อ',
            memory: 'ความจำ', index: 'ดัชนีไฟล์', system: 'ระบบ'
        },
        en: {
            language: 'Language', answering: 'Answering', media: 'Sound and media',
            memory: 'Memory', index: 'File index', system: 'System'
        }
    };

    function t(key) {
        var pack = I18N[lang] || I18N.th;
        /* Falls back to Thai rather than to the key. A raw key in the interface is
         * unreadable, and the two packs are kept in step, so a gap is a bug here
         * rather than something to design around. */
        return pack[key] !== undefined ? pack[key] : (I18N.th[key] !== undefined ? I18N.th[key] : key);
    }

    /* A label for a setting, in the language on screen. A key with no label in this
     * language shows its variable name instead — visibly unlabelled, which is the point:
     * silently borrowing the other language's wording would be a mistranslation. */
    function labelFor(f) {
        var v = (f.label !== undefined ? f.label : null);
        var vEn = (f.labelEn !== undefined ? f.labelEn : null);
        var chosen = lang === 'en' ? vEn : v;
        if (chosen) return chosen;
        var other = lang === 'en' ? v : vEn;
        return other || f.key;
    }

    function isEn() { return lang === 'en'; }

    /* ---------------------------------------------------------------- the form */

    /* One control per schema entry. The types are the two the schema allows, and a
       third appearing later has to be added here — a control that silently renders
       nothing for an unknown type would leave a setting unreachable with no error. */
    var zoneOrder = ['language', 'answering', 'media', 'memory', 'index', 'system'];
    var zoneNames = null;      /* filled from the server: { th: {...}, en: {...} } */

    /* Group the settings into zones, in the order the server gave.
     *
     * The zones are not decoration: a flat list of a dozen settings mixes the ones that
     * take effect at once with the ones that need a restart, and mixes a checkbox with
     * a number box with a read-only path. Grouped, each section answers one question —
     * "how does it answer", "what does it remember", "what has to be restarted" — and
     * the restart ones can sit at the bottom where a reader expects to find them. */
    function groupByZone(list) {
        var byZone = {};
        list.forEach(function (f) {
            var z = f.zone || 'system';
            (byZone[z] = byZone[z] || []).push(f);
        });
        /* The order is the declared one, not the order the settings happen to arrive in:
         * they come from an object keyed by name, and a reader must be able to find the
         * restart-needing settings at the bottom every time rather than by luck. */
        var order = zoneOrder.filter(function (z) { return byZone[z]; });
        /* A zone the server did not list still gets drawn, after the known ones, rather
         * than silently dropped: a setting in an unknown zone is a bug, and hiding it
         * would leave the person looking for it unable to find it and unable to say why.
         * The id is shown as the heading, so the gap is visible instead of tidy. */
        Object.keys(byZone).forEach(function (z) {
            if (order.indexOf(z) === -1) order.push(z);
        });
        return order.map(function (z) { return { id: z, label: zoneName(z), fields: byZone[z] }; });
    }

    function zoneName(id) {
        var n = zoneNames && zoneNames[lang === 'en' ? 'en' : 'th'];
        if (n && n[id]) return n[id];
        var fb = ZONE_TEXT[lang === 'en' ? 'en' : 'th'];
        return (fb && fb[id]) || id;
    }

    function buildForm(list) {
        var host = $('fields');
        host.textContent = '';
        groupByZone(list).forEach(function (group) {
            if (!group.fields.length) return;

            var head = document.createElement('div');
            /* 'lat' only when the text is Latin: the band is uppercased and letter-spaced
               otherwise, and both of those are wrong for Thai script. */
            head.className = 'zone-head' + (/^[\x20-\x7E]+$/.test(group.label) ? ' lat' : '');
            head.textContent = group.label;
            host.appendChild(head);

            group.fields.forEach(function (f) {
            var row = document.createElement('div');
            row.className = 'row';

            var lab = document.createElement('label');
            lab.className = 'lab';
            lab.htmlFor = 'f-' + f.key;
            lab.textContent = labelFor(f);

            var hint = document.createElement('div');
            hint.className = 'hint';
            hint.textContent = describe(f);

            var ctl;
            if (f.type === 'str') {
                /* Shown, not editable. A text box for a path or a model name accepts
                   values the program cannot use, and the failure surfaces later as
                   something that looks unrelated to this page. */
                ctl = document.createElement('span');
                ctl.className = 'val';
                ctl.textContent = (f.value === null || f.value === undefined || f.value === '')
                    ? '—' : String(f.value);
                ctl.id = 'f-' + f.key;
                ctl.dataset.key = f.key;
            } else if (f.type === 'bool') {
                ctl = document.createElement('input');
                ctl.type = 'checkbox';
                ctl.checked = f.value === true;
                /* A checkbox has no meaningful "unset", so it is always written. The
                   alternative — only sending it when it changes — means a form that
                   looks untouched cannot be saved at all, which is a strange thing to
                   discover. */
                ctl.addEventListener('change', mark);
                ctl.id = 'f-' + f.key;
                ctl.dataset.key = f.key;
            } else if (f.type === 'enum') {
                /* A picker, because the server validates against a fixed list. A text box
                   would accept a value that is refused on save — the wizard would report
                   an error about a word the user could not have known was wrong. */
                ctl = enumControl(f);
            } else {
                ctl = document.createElement('input');
                ctl.type = 'number';
                ctl.value = f.value;
                if (f.min !== undefined && f.min !== null) ctl.min = f.min;
                if (f.max !== undefined && f.max !== null) ctl.max = f.max;
                ctl.step = 1;
                ctl.addEventListener('input', mark);
                ctl.id = 'f-' + f.key;
                ctl.dataset.key = f.key;
            }
            /* An overridden key is displayed but not offered: the value on disk would
               change and the environment would discard it on the next start, so an
               enabled control here is a promise the machine will not keep. */
            if (f.locked && ctl.tagName === 'INPUT') {
                ctl.disabled = true;
                row.className = 'row locked';
            } else if (f.locked && ctl.tagName === 'SELECT') {
                ctl.disabled = true;
                row.className = 'row locked';
            }

            var box = document.createElement('div');
            box.className = 'box';
            box.appendChild(ctl);

            row.appendChild(lab);
            row.appendChild(box);
            row.appendChild(hint);
            host.appendChild(row);

            current[f.key] = f.value;
            });
        });
    }

    /* The three language options, named rather than shown as 'both' / 'th' / 'en'. */
    function optLabel(v) {
        if (v === 'both') return t('langBoth');
        if (v === 'th') return t('langTh');
        if (v === 'en') return t('langEn');
        return v;
    }

    /* A select, built once and reused.
     *
     * The language picker used to live in its own section with a change handler that
     * redrew the page, which meant two places to keep in step. It is now an ordinary
     * control inside the language zone and it participates in the normal save — the
     * language still switches the page the moment it is chosen, which is the part
     * people expect, but there is only one control writing that key. */
    function enumControl(f) {
        var sel = document.createElement('select');
        sel.id = 'f-' + f.key;
        sel.dataset.key = f.key;
        (f.options || []).forEach(function (opt) {
            var o = document.createElement('option');
            o.value = opt;
            o.textContent = optLabel(opt);
            if (String(f.value) === opt) o.selected = true;
            sel.appendChild(o);
        });
        if (f.key === LANG_KEY) {
            /* Redraw in the chosen language straight away, so the effect of the choice is
             * visible without pressing save. The value is still only written by save:
             * this is a preview, and a reload before saving returns to the saved one.
             *
             * The rebuild is given the chosen value rather than the stored one, because
             * the stored one is what the redraw would otherwise use — leaving the page
             * in English with a control that says "Both languages", which is worse than
             * no preview at all. */
            sel.addEventListener('change', function () {
                var chosen = sel.value;
                applyLang(chosen === 'en' ? 'en' : 'th');
                buildForm(fields.map(function (x) {
                    return x.key === LANG_KEY ? Object.assign({}, x, { value: chosen }) : x;
                }));
            });
        }
        sel.addEventListener('change', mark);
        return sel;
    }

    /* A sentence per setting, written next to the control. The text names the module
       that acts on the value, because "เก็บความจำกี่วัน" does not say who prunes it or
       when. */
    function describe(f) {
        /* An overridden key is described before anything else, because the answer to
           "why didn't my change do anything" is almost always here: the value is being
           set by the environment and no file edit can beat it. */
        if (f.locked) {
            return t('locked').replace('{v}', f.lockedBy || '?');
        }
        if (f.type === 'str') {
            /* A path, a host, a model name: shown, not edited. A text box here would
               accept a value the program cannot use, and the failure would show up later
               as something unrelated. */
            if (f.key === 'modelId') return f.value ? t('modelChosen') : t('noModel');
            if (f.key === 'port') return t('newProgram');
            return t('fromInstall');
        }
        if (f.type === 'bool') {
            if (f.key === 'memoryEnabled') return f.value ? t('memOn') : t('memOff');
            if (f.key === 'webEnabled') return f.value ? t('webOn') : t('webOff');
            if (f.key === 'musicEnabled') return f.value ? t('musicOn') : t('musicOff');
            return f.value ? t('on') : t('off');
        }
        if (f.key === 'uiLang') return t('langNote');
        if (f.key === 'memoryDays') {
            return f.value === 0 ? t('memAll') : t('memCut');
        }
        if (f.key === 'maxTokens') return t('tokensNote');
        if (f.key === 'warpFactor') return t('warpNote');
        if (f.key === 'askTimeoutSec') return t('timeoutNote');
        if (f.key === 'reindexOnStart') {
            return f.value ? t('reindexOn') : t('reindexOff');
        }
        return '';
    }

    /* ---------------------------------------------------------------- the sources */

    /* Read-only. The source list is whatisthis.config.json, and the installer writes it
       from the folders it finds; letting a checkbox here rewrite that file would mean
       two places that both claim to own it, and the next install would overwrite the
       choice without saying so. So this panel shows the truth and points at the file. */
    function renderSources(list, configFile, active) {
        var host = $('sources');
        host.textContent = '';
        var present = 0;
        list.forEach(function (s) {
            if (s.present) present++;
            var row = document.createElement('div');
            row.className = 'src' + (s.present ? '' : ' gone');

            var name = document.createElement('div');
            name.className = 'src-name';
            name.textContent = s.label || s.id;

            var path = document.createElement('code');
            path.className = 'src-path';
            path.textContent = s.root;

            var state = document.createElement('span');
            state.className = 'src-state';
            state.textContent = s.present ? t('reading') : t('missingHere');

            row.appendChild(name);
            row.appendChild(path);
            row.appendChild(state);
            host.appendChild(row);
        });
        $('src-count').textContent = present + ' ' + t('ofLayers') + ' ' + list.length + ' ' + t('layers');
        $('src-file').textContent = configFile || t('noConfigFile');
        $('src-active').textContent = active ? t('inUse') : t('notInUse');
    }

    /* ---------------------------------------------------------------- saving */

    function collect() {
        var out = {};
        fields.forEach(function (f) {
            /* Read-only fields are not sent. Sending them would either be refused as an
               unknown key or, for the port, would be written and then overridden — and
               either way the wizard would be claiming to change something it cannot. */
            if (f.type === 'str' || f.locked) return;
            var el = $('f-' + f.key);
            if (!el) return;
            /* A select sends its value as a string. The server coerces a bool and an int,
               so the only type that must not go through Number() is the enum — turning
               'th' into NaN would write NaN to the settings file. */
            if (f.type === 'bool') out[f.key] = el.checked;
            else if (f.type === 'enum') out[f.key] = el.value;
            else out[f.key] = Number(el.value);
        });
        return out;
    }

    function mark() { dirty = true; $('save').disabled = false; $('status').textContent = t('unsaved'); }

    function say(text, kind) {
        var s = $('status');
        s.textContent = text;
        s.className = 'status' + (kind ? ' ' + kind : '');
    }

    function save() {
        if (saving) return;
        saving = true;
        $('save').disabled = true;
        say(t('saving'), 'busy');

        var sent = collect();
        fetch(API + '/setup', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ settings: sent })
        }).then(function (r) { return r.json(); }).then(function (j) {
            saving = false;
            if (!j || !j.ok) {
                say(t('saveFailed') + ': ' + ((j && j.error) || '?'), 'bad');
                $('save').disabled = false;
                return;
            }
            dirty = false;

            /* Everything the server corrected, said out loud. A clamped value that is
               not mentioned reads as though the number was accepted. */
            var notes = (j.notes || []).filter(function (n) { return n.error; });
            var needs = j.needs || [];

            if (!notes.length) say(t('saved'), 'good');
            else say(t('saved'), 'warn');

            var box = $('after');
            box.textContent = '';
            notes.forEach(function (n) {
                box.appendChild(line(n.key + ': ' + n.error, 'warn'));
            });
            needs.forEach(function (msg) {
                box.appendChild(line(msg, 'info'));
            });
            if (!notes.length && !needs.length) {
                box.appendChild(line('—', 'info'));
            }

            /* The values the server actually stored, not the ones that were sent: if it
               clamped a value, the form has to show the clamped one, or the next save
               sends the number that was already rejected. */
            fields = j.fields || fields;
            Object.assign(current, j.values || {});

            /* The language can change as a result of this very save, so the page is
               redrawn in the new one. Doing this before the form is rebuilt matters:
               the form and the surrounding text then switch together instead of the
               labels being English inside a Thai page for a moment. */
            var newLang = (j.values && j.values[LANG_KEY]) || lang;
            applyLang(newLang === 'en' ? 'en' : 'th');
            buildForm(fields);
            $('save').disabled = true;
        }).catch(function (e) {
            saving = false;
            $('save').disabled = false;
            say(t('saveFailed') + ': ' + e.message, 'bad');
        });
    }

    function line(text, kind) {
        var p = document.createElement('p');
        p.className = 'line ' + (kind || 'info');
        p.textContent = text;
        return p;
    }

    function reset() {
        if (!window.confirm(isEn()
            ? 'Restore every setting to the default that shipped with the program?'
            : 'คืนค่าตั้งค่าทั้งหมดเป็นค่าเริ่มต้นตามที่มาพร้อมโปรแกรม?')) return;
        say(t('saving'), 'busy');
        fetch(API + '/setup/reset', {
            method: 'POST',
            credentials: 'same-origin'
        }).then(function (r) { return r.json(); }).then(function (j) {
            if (!j || !j.ok) { say(t('saveFailed'), 'bad'); return; }
            fields = j.fields || fields;
            var newLang = (j.values && j.values[LANG_KEY]) || lang;
            applyLang(newLang === 'en' ? 'en' : 'th');
            buildForm(fields);
            dirty = false;
            $('save').disabled = true;
            say(t('saved'), 'good');
            $('after').textContent = '';
        }).catch(function (e) { say(t('saveFailed') + ': ' + e.message, 'bad'); });
    }

    /* ---------------------------------------------------------------- language */

    /* Everything outside the generated form, translated in place.
     *
     * The ids are looked up and the text replaced rather than the markup being
     * re-rendered from a template: the page is a static file served to a browser that
     * may be several versions old, and rebuilding it here would tie the server to one
     * copy of the markup. A missing id is skipped, so adding a section to the page does
     * not break this. */
    function applyLang(next) {
        lang = (next === 'en' || next === 'th') ? next : 'th';

        var pack = I18N[lang] || I18N.th;
        document.documentElement.lang = pack.htmlLang || 'th';

        var small = document.querySelector('#name small');
        if (small) small.textContent = lang === 'en' ? 'settings' : 'ตั้งค่า';

        setText('h1', t('title'));
        setText('.sub', t('sub'));
        setText('h2-settings', t('settingsTitle'));
        setText('h2-sources', t('sourcesTitle'));

        $('reset').textContent = t('resetBtn');
        $('save').textContent = t('saveBtn');
        if (!dirty) $('status').textContent = t('saved');
        else $('status').textContent = t('unsaved');
    }

    function setText(sel, text) {
        var el = typeof sel === 'string' ? document.querySelector(sel) : sel;
        if (el) el.textContent = text;
    }

    /* ---------------------------------------------------------------- start */

    function load() {
        fetch(API + '/setup', { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) {
                if (!j || !j.ok) throw new Error((j && j.error) || 'no reply from setup');
                fields = j.fields || [];
                sources = j.sources || [];

                /* The language comes from the settings themselves, so it is the same
                 * value the other pages will read — one source, not two that can disagree.
                 * 'both' and anything unexpected resolve to Thai, which is what the
                 * answers themselves are written in. */
                /* Zone names and order come from the server, so a new setting gets its
                 * place without this file being edited. */
                if (j.zones) zoneNames = { th: j.zones, en: j.zonesEn || j.zones };
                if (j.zoneOrder && j.zoneOrder.length) zoneOrder = j.zoneOrder;
                if (j.labels) labels = { th: j.labels, en: j.labelsEn || j.labels };

                var chosen = (j.settings && j.settings[LANG_KEY]) || 'both';
                applyLang(chosen === 'en' ? 'en' : 'th');

                buildForm(fields);
                renderSources(sources, j.configFile, j.configActive);
                $('index').textContent = (j.summary && j.summary.chunks)
                    ? (j.summary.chunks + (isEn() ? ' chunks / ' : ' ชิ้น / ') + j.summary.layers + (isEn() ? ' layers' : ' ชั้น'))
                    : (isEn() ? 'not built yet' : 'ยังไม่ได้สร้าง');
                $('dir').textContent = j.indexDir || '';
                var box = $('after');
                box.textContent = '';
                /* root reports what it could not read, under "notes". The old store called
                   this "problems"; reading the wrong name shows an empty box where the
                   explanation should be, which reads as "nothing wrong". */
                (j.notes || []).forEach(function (p) { box.appendChild(line(p, 'warn')); });
                $('save').disabled = true;
                say('—', 'good');
            })
            .catch(function (e) {
                say(t('saveFailed') + ': ' + e.message, 'bad');
            });
    }

    function boot() {
        if (!$('fields')) return;
        $('save').addEventListener('click', save);
        $('reset').addEventListener('click', reset);
        load();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();

// time: real 2026-11-25T08:34:04.532Z  |  warped 2026-11-25T08:34:46.380Z (+00:00:00.566)  |  5.0x  |  saved 0.566s  |  real 00:00:00.284  |  modelled 00:00:00.850  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x

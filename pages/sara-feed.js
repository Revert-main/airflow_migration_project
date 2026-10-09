(function () {
    'use strict';
    if (window.__saraFeed) return;
    window.__saraFeed = { data: null, reload: load };

    var ENDPOINT = '/api/portal-feed';
    var INTERVAL = 60000;

    function hhmm(iso) {
        if (!iso) return '';
        var d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    }

    function paint(feed) {
        if (!feed) return;
        var a = feed.airflow || {};
        var p = feed.portal || {};
        var line = document.getElementById('saraFeedLine');
        if (!line) {
            var ft = document.querySelector('#saraRail .ft');
            if (!ft) return;
            line = document.createElement('span');
            line.id = 'saraFeedLine';
            ft.appendChild(document.createElement('br'));
            ft.appendChild(line);
        }
        line.textContent = 'Airflow ' + a.dags + ' DAGs (' + a.active + ' live · ' + a.paused + ' paused) · ' +
            (a.assets != null ? a.assets + ' assets · ' : '') +
            p.accounts + ' accounts · ' + p.tokens + ' tokens · synced ' + hhmm(feed.synced_at);
    }

    function load(force) {
        return fetch(ENDPOINT + (force ? '?refresh=1' : ''), { credentials: 'same-origin' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (feed) {
                if (!feed || feed.ok === false) return null;
                window.SARA_FEED = feed;
                window.__saraFeed.data = feed;
                try { paint(feed); } catch (e) { }
                try {
                    document.dispatchEvent(new CustomEvent('sara:feed', { detail: feed }));
                } catch (e) { }
                return feed;
            })
            .catch(function () { return null; });
    }

    function start() {
        load(false);
        setInterval(function () { load(false); }, INTERVAL);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();

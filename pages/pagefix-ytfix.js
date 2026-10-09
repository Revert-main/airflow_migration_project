/* ytfix: keep a playing track */
(function () {
  'use strict';
  try {
    function clearBusy() {
      /* Top-level `let` in the page: reachable as a bare identifier from
         another script, but not as a window property. */
      try { if (typeof ytSwitchBusy !== 'undefined') ytSwitchBusy = false; } catch (e) {}
    }
    window.addEventListener('message', function (e) {
      var d = e.data;
      if (typeof d === 'string') { try { d = JSON.parse(d); } catch (x) { return; } }
      if (!d || typeof d !== 'object') return;
      /* The embed coming up says nothing about playback yet -- a player that
         is loaded but cued must not veto the fallback. */
      if (d.event === 'onReady' || d.event === 'initialDelivery') return;
      if (d.event !== 'infoDelivery') return;
      var i = d.info;
      if (!i || typeof i !== 'object') return;
      if (i.playerState === 1 || i.playerState === 3) { clearBusy(); return; }
      if (typeof i.currentTime === 'number' && i.currentTime > 0.5) clearBusy();
    }, true);
  } catch (e) {}
})();

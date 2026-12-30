/* Incremancer <-> Puzzle Workshop co-op bridge.
 *
 * Loaded after dist/bundle.js, only inside an <iframe> hosted by the
 * puzzle-workshop app. The game bundle is compiled with no source, so this
 * bridge drives the running game through its Angular scope (the same route
 * the game's own save-editor extension uses):
 *
 *     scope = angular.element(document.documentElement).injector()
 *             .get('$rootScope').$$childHead.zm
 *
 * NOTE: the bundle sets $compileProvider.debugInfoEnabled(false), so
 * element.scope() / ng-scope classes do NOT work here; the $$childHead
 * walk is the only verified route.
 *
 * Save format (verified against this build): model.saveData() writes the
 * game's persistent state as PLAIN JSON to localStorage['ZombieData'].
 * It contains resources/upgrades/constructions/prestige/graveyard and
 * levelUnlocked/levelsCompleted, but NOT in-level combat state (humans,
 * field zombies, energy). Level state is therefore host-only; the mirror
 * client replays the shared persistent state and its own in-level view
 * resets to the start screen.
 *
 * Protocol (postMessage):
 *   iframe -> parent: {src:'incremancer', type:'hello'|'sync'|'townDefeated', ...}
 *   parent -> iframe: {src:'incremancer-host', type:'setMode'|'apply'|'startLevel', ...}
 *
 * The iframe never talks to the room backend; the parent component is the
 * only transport. The iframe starts in 'mirror' mode and pushes nothing
 * until the parent sends setMode('host').
 */
(function () {
  'use strict';
  if (window.parent === window) return; // standalone game: bridge inactive
  var PARENT = { src: 'incremancer' };
  var MODE = { src: 'incremancer-host' };
  var lastHash = null;
  var mode = 'mirror';
  var zm = null;
  var timer = null;
  var bootTries = 0;

  function findZm() {
    if (!window.angular || !window.angular.element) return null;
    try {
      var rs = angular.element(document.documentElement).injector().get('$rootScope');
      return rs && rs.$$childHead && rs.$$childHead.zm ? rs.$$childHead.zm : null;
    } catch (e) { return null; }
  }

  function hashState(m) {
    var p = m.persistentData || {};
    var copy = {};
    for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) copy[k] = p[k];
    // Save timestamps change on every saveData(); they are not state.
    delete copy.dateOfSave; delete copy.saveCreated;
    return m.currentState + '|' + m.level + '|' + JSON.stringify(copy);
  }

  function readSave() {
    try { return localStorage.getItem('ZombieData') || ''; } catch (e) { return ''; }
  }

  function post(msg) {
    msg.src = PARENT.src;
    try { window.parent.postMessage(msg, '*'); } catch (e) { /* parent closed */ }
  }

  function tick() {
    if (!zm) return;
    var m = zm.model;
    if (!m) return;
    var h = hashState(m);
    if (mode === 'host') {
      if (h === lastHash) return;
      var was = lastHash ? lastHash.split('|')[0] : null;
      lastHash = h;
      try { m.saveData(); } catch (e) { /* not yet savable */ return; }
      if (m.currentState === 'levelCompleted' && was === 'playingLevel') {
        post({ type: 'townDefeated', level: m.level });
      }
      post({ type: 'sync', save: readSave(), level: m.level, state: m.currentState });
    } else {
      lastHash = h; // track mirror drift without pushing
    }
  }

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.src !== MODE.src) return;
    if (e.origin !== window.location.origin) return; // same-origin iframe only
    if (!zm) zm = findZm();
    if (!zm) return;
    var m = zm.model;
    if (d.type === 'setMode') {
      mode = d.mode === 'host' ? 'host' : 'mirror';
      lastHash = null; // force (re)baseline on mode change
    } else if (d.type === 'apply') {
      try {
        var p = JSON.parse(d.save);
        for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) m.persistentData[k] = p[k];
        if (p.levelUnlocked != null) m.level = p.levelUnlocked;
        m.saveData(); // same sanctioned pattern as the in-game save editor
        lastHash = hashState(m);
      } catch (err) { /* malformed save: ignore */ }
    } else if (d.type === 'startLevel') {
      try { m.startLevel(Number(d.level)); } catch (err) { /* level not unlocked */ }
    }
  });

  function boot() {
    zm = findZm();
    if (zm) {
      post({ type: 'hello', state: zm.model.currentState, level: zm.model.level });
      if (timer) return;
      timer = setInterval(tick, 1000);
      return;
    }
    if (++bootTries < 120) setTimeout(boot, 250); // wait for bootstrap, ~30s
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

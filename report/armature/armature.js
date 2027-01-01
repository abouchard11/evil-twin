/* ==========================================================================
   Armature — armature.js
   Zero-dependency behaviours for the data-* hooks in CONTRACT.md §3.4.
   IIFE, strict mode, no globals except window.armature. Load with `defer`.
   Every hook is optional and guarded; pages without a hook simply skip it.
   ========================================================================== */
(function () {
  'use strict';

  var VERSION = '1.0.0';
  var root = document.documentElement;
  var uid = 0;

  /* ------------------------------------------------------------------------
     Helpers
     ------------------------------------------------------------------------ */
  function qsa(selector, ctx) {
    return Array.prototype.slice.call((ctx || document).querySelectorAll(selector));
  }

  function prefersReduced() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function finePointer() {
    return !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches);
  }

  /* `in` is not enough: a host may expose the key with an undefined value. */
  function hasObserver() {
    return typeof window.IntersectionObserver === 'function';
  }

  function save(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (e) {
      /* private mode / storage blocked */
    }
  }

  function scrollTop() {
    return window.pageYOffset || root.scrollTop || 0;
  }

  /* Collapse bursts of scroll/resize events to one call per animation frame. */
  function rafThrottle(fn) {
    var ticking = false;
    return function () {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(function () {
        ticking = false;
        fn();
      });
    };
  }

  /* ------------------------------------------------------------------------
     [data-nav] — .is-scrolled past 8px (rAF-throttled)
     ------------------------------------------------------------------------ */
  function initNav() {
    var els = qsa('[data-nav]');
    if (!els.length) return;

    var update = rafThrottle(function () {
      var on = scrollTop() > 8;
      els.forEach(function (el) {
        el.classList.toggle('is-scrolled', on);
      });
    });

    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    update();
  }

  /* ------------------------------------------------------------------------
     [data-nav-toggle] — mobile panel open/close
     ------------------------------------------------------------------------ */
  function initNavToggle() {
    var toggles = qsa('[data-nav-toggle]');
    if (!toggles.length) return;

    var pairs = [];
    toggles.forEach(function (btn) {
      var id = btn.getAttribute('aria-controls');
      var panel = id ? document.getElementById(id) : null;
      if (!panel) {
        var scope = btn.closest ? btn.closest('[data-nav]') : null;
        panel = scope ? scope.querySelector('[data-nav-panel]') : document.querySelector('[data-nav-panel]');
      }
      if (!panel) return;
      if (!btn.hasAttribute('aria-expanded')) btn.setAttribute('aria-expanded', 'false');
      pairs.push({ btn: btn, panel: panel });
    });
    if (!pairs.length) return;

    function setOpen(pair, open) {
      pairs.forEach(function (p) {
        if (p.panel !== pair.panel) return;
        p.panel.classList.toggle('is-open', open);
        p.btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    }

    function closeAll() {
      pairs.forEach(function (pair) {
        setOpen(pair, false);
      });
    }

    pairs.forEach(function (pair) {
      pair.btn.addEventListener('click', function () {
        setOpen(pair, !pair.panel.classList.contains('is-open'));
      });
      qsa('a', pair.panel).forEach(function (link) {
        link.addEventListener('click', function () {
          setOpen(pair, false);
        });
      });
    });

    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape' && event.key !== 'Esc') return;
      pairs.forEach(function (pair) {
        if (!pair.panel.classList.contains('is-open')) return;
        setOpen(pair, false);
        pair.btn.focus();
      });
    });

    window.addEventListener('resize', function () {
      if (window.innerWidth >= 861) closeAll();
    }, { passive: true });
  }

  /* ------------------------------------------------------------------------
     [data-theme-toggle] — light <-> dark, persisted, optional view transition
     ------------------------------------------------------------------------ */
  function currentTheme() {
    return root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function syncThemeButtons(theme) {
    qsa('[data-theme-toggle]').forEach(function (btn) {
      if (btn.hasAttribute('aria-pressed')) {
        btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
      }
    });
  }

  function initTheme() {
    var toggles = qsa('[data-theme-toggle]');
    if (!toggles.length) return;

    syncThemeButtons(currentTheme());

    toggles.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var next = currentTheme() === 'dark' ? 'light' : 'dark';
        var apply = function () {
          root.setAttribute('data-theme', next);
        };
        if (typeof document.startViewTransition === 'function' && !prefersReduced()) {
          document.startViewTransition(apply);
        } else {
          apply();
        }
        save('armature-theme', next);
        syncThemeButtons(next);
      });
    });
  }

  /* ------------------------------------------------------------------------
     [data-accent-btn] — accent picker swatches
     ------------------------------------------------------------------------ */
  function syncAccentButtons(accent) {
    qsa('[data-accent-btn]').forEach(function (btn) {
      var on = btn.getAttribute('data-accent-btn') === accent;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.classList.toggle('is-active', on);
    });
  }

  function initAccent() {
    var btns = qsa('[data-accent-btn]');
    if (!btns.length) return;

    syncAccentButtons(root.getAttribute('data-accent') || 'iris');

    btns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var name = btn.getAttribute('data-accent-btn');
        if (!name) return;
        root.setAttribute('data-accent', name);
        save('armature-accent', name);
        syncAccentButtons(name);
      });
    });
  }

  /* ------------------------------------------------------------------------
     [data-stagger] — --i index for [data-reveal] descendants (DOM order)
     ------------------------------------------------------------------------ */
  function initStagger() {
    qsa('[data-stagger]').forEach(function (container) {
      var items = qsa('[data-reveal]', container);
      if (!items.length) return;
      items.forEach(function (el, index) {
        if (!el.style.getPropertyValue('--i')) el.style.setProperty('--i', String(index));
      });
    });
  }

  /* ------------------------------------------------------------------------
     [data-reveal] — IntersectionObserver adds .is-visible, then unobserves
     ------------------------------------------------------------------------ */
  function initReveal() {
    var els = qsa('[data-reveal]');
    if (!els.length) return;

    if (prefersReduced() || !hasObserver()) {
      els.forEach(function (el) {
        el.classList.add('is-visible');
      });
      return;
    }

    var io = new IntersectionObserver(function (entries, observer) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0, rootMargin: '0px 0px -10% 0px' });

    els.forEach(function (el) {
      io.observe(el);
    });
  }

  /* ------------------------------------------------------------------------
     [data-split] — word-split text with staggered rise (.word > .word__in)
     ------------------------------------------------------------------------ */
  var INLINE_KEEP = { EM: 1, STRONG: 1, SPAN: 1, A: 1, BR: 1 };

  function splitWords(el) {
    var doc = el.ownerDocument;
    var index = 0;

    function wrap(word) {
      var outer = doc.createElement('span');
      outer.className = 'word';
      var inner = doc.createElement('span');
      inner.className = 'word__in';
      inner.style.setProperty('--i', String(index));
      index += 1;
      inner.textContent = word;
      outer.appendChild(inner);
      return outer;
    }

    function walk(node) {
      var children = Array.prototype.slice.call(node.childNodes);
      children.forEach(function (child) {
        if (child.nodeType === 3) {
          var text = child.nodeValue;
          if (!text) return;
          var frag = doc.createDocumentFragment();
          text.split(/(\s+)/).forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) frag.appendChild(doc.createTextNode(' '));
            else frag.appendChild(wrap(part));
          });
          node.replaceChild(frag, child);
        } else if (child.nodeType === 1) {
          var tag = child.tagName;
          if (tag === 'BR') return;
          if (INLINE_KEEP[tag]) walk(child);
        }
      });
    }

    walk(el);
  }

  function initSplit() {
    var els = qsa('[data-split]');
    if (!els.length) return;

    els.forEach(function (el) {
      if (el.querySelector('.word')) return;
      splitWords(el);
      if (prefersReduced()) {
        el.classList.add('is-loaded');
        return;
      }
      window.requestAnimationFrame(function () {
        window.requestAnimationFrame(function () {
          el.classList.add('is-loaded');
        });
      });
    });
  }

  /* ------------------------------------------------------------------------
     [data-count] — count-up on first intersection (1400ms, easeOutExpo)
     ------------------------------------------------------------------------ */
  function formatCount(value, decimals, prefix, suffix) {
    var n = Number(value);
    if (!isFinite(n)) n = 0;
    var body = n.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
    return prefix + body + suffix;
  }

  function initCount() {
    var els = qsa('[data-count]');
    if (!els.length) return;

    function params(el) {
      var target = parseFloat(el.getAttribute('data-count'));
      var decimals = parseInt(el.getAttribute('data-decimals') || '0', 10);
      if (!isFinite(decimals) || decimals < 0) decimals = 0;
      return {
        target: target,
        decimals: decimals,
        prefix: el.getAttribute('data-prefix') || '',
        suffix: el.getAttribute('data-suffix') || ''
      };
    }

    function finalize(el) {
      var p = params(el);
      if (!isFinite(p.target)) return;
      el.textContent = formatCount(p.target, p.decimals, p.prefix, p.suffix);
    }

    function animate(el) {
      var p = params(el);
      if (!isFinite(p.target)) return;
      var duration = 1400;
      var start = null;

      function step(now) {
        if (start === null) start = now;
        var t = Math.min((now - start) / duration, 1);
        var eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
        var value = t === 1 ? p.target : p.target * eased;
        el.textContent = formatCount(value, p.decimals, p.prefix, p.suffix);
        if (t < 1) window.requestAnimationFrame(step);
      }

      el.textContent = formatCount(0, p.decimals, p.prefix, p.suffix);
      window.requestAnimationFrame(step);
    }

    if (prefersReduced()) {
      els.forEach(finalize);
      return;
    }

    if (!hasObserver()) {
      els.forEach(animate);
      return;
    }

    var io = new IntersectionObserver(function (entries, observer) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        animate(entry.target);
      });
    }, { threshold: 0.5 });

    els.forEach(function (el) {
      io.observe(el);
    });
  }

  /* ------------------------------------------------------------------------
     [data-spotlight] — --mx / --my pointer position for card spotlights
     ------------------------------------------------------------------------ */
  function initSpotlight() {
    var els = qsa('[data-spotlight]');
    if (!els.length || !finePointer()) return;

    els.forEach(function (el) {
      el.addEventListener('pointermove', function (event) {
        var rect = el.getBoundingClientRect();
        el.style.setProperty('--mx', (event.clientX - rect.left).toFixed(1) + 'px');
        el.style.setProperty('--my', (event.clientY - rect.top).toFixed(1) + 'px');
      });
      el.addEventListener('pointerleave', function () {
        el.style.removeProperty('--mx');
        el.style.removeProperty('--my');
      });
    });
  }

  /* ------------------------------------------------------------------------
     [data-tabs] — tabs with roving tabindex and arrow/home/end keys
     ------------------------------------------------------------------------ */
  function initTabs() {
    qsa('[data-tabs]').forEach(function (rootEl) {
      var btns = qsa('.tabs__btn[data-tab]', rootEl);
      if (!btns.length) return;
      var panels = qsa('.tabs__panel[data-tab-panel]', rootEl);

      var list = btns[0].parentElement;
      if (list && !list.getAttribute('role')) list.setAttribute('role', 'tablist');
      btns.forEach(function (btn) {
        if (!btn.getAttribute('role')) btn.setAttribute('role', 'tab');
      });
      panels.forEach(function (panel) {
        if (!panel.getAttribute('role')) panel.setAttribute('role', 'tabpanel');
      });

      /* Link each button to its panel (ids are generated only when missing). */
      btns.forEach(function (btn) {
        var name = btn.getAttribute('data-tab');
        var panel = null;
        panels.forEach(function (p) {
          if (!panel && p.getAttribute('data-tab-panel') === name) panel = p;
        });
        if (!panel) return;
        if (!panel.id) {
          uid += 1;
          panel.id = 'armature-tabpanel-' + uid;
        }
        if (!btn.getAttribute('aria-controls')) btn.setAttribute('aria-controls', panel.id);
        if (!panel.getAttribute('aria-labelledby')) {
          if (!btn.id) {
            uid += 1;
            btn.id = 'armature-tab-' + uid;
          }
          panel.setAttribute('aria-labelledby', btn.id);
        }
      });

      function activate(name, moveFocus) {
        btns.forEach(function (btn) {
          var on = btn.getAttribute('data-tab') === name;
          btn.classList.toggle('is-active', on);
          btn.setAttribute('aria-selected', on ? 'true' : 'false');
          btn.setAttribute('tabindex', on ? '0' : '-1');
          if (on && moveFocus) btn.focus();
        });
        panels.forEach(function (panel) {
          var on = panel.getAttribute('data-tab-panel') === name;
          panel.classList.toggle('is-active', on);
          if (on) panel.removeAttribute('hidden');
          else panel.setAttribute('hidden', '');
        });
      }

      var initial = null;
      btns.forEach(function (btn) {
        if (!initial && (btn.getAttribute('aria-selected') === 'true' || btn.classList.contains('is-active'))) {
          initial = btn;
        }
      });
      if (!initial) initial = btns[0];
      activate(initial.getAttribute('data-tab'), false);

      btns.forEach(function (btn, i) {
        btn.addEventListener('click', function () {
          activate(btn.getAttribute('data-tab'), false);
        });
        btn.addEventListener('keydown', function (event) {
          var last = btns.length - 1;
          var next = null;
          if (event.key === 'ArrowRight') next = i === last ? 0 : i + 1;
          else if (event.key === 'ArrowLeft') next = i === 0 ? last : i - 1;
          else if (event.key === 'Home') next = 0;
          else if (event.key === 'End') next = last;
          if (next === null) return;
          event.preventDefault();
          activate(btns[next].getAttribute('data-tab'), true);
        });
      });
    });
  }

  /* ------------------------------------------------------------------------
     [data-accordion="single"] — opening one details.faq__item closes the rest
     (`toggle` does not bubble, so listen during capture on the container)
     ------------------------------------------------------------------------ */
  function initAccordion() {
    qsa('[data-accordion="single"]').forEach(function (container) {
      container.addEventListener('toggle', function (event) {
        var item = event.target;
        if (!item || !item.matches || !item.matches('details.faq__item') || !item.open) return;
        qsa('details.faq__item[open]', container).forEach(function (other) {
          if (other !== item) other.open = false;
        });
      }, true);
    });
  }

  /* ------------------------------------------------------------------------
     [data-pricing] — monthly / annual billing toggle
     ------------------------------------------------------------------------ */
  function initPricing() {
    qsa('[data-pricing]').forEach(function (rootEl) {
      var btns = qsa('[data-billing-btn]', rootEl);
      if (!btns.length) return;

      function apply(billing) {
        btns.forEach(function (btn) {
          var on = btn.getAttribute('data-billing-btn') === billing;
          btn.classList.toggle('is-active', on);
          btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        qsa('[data-price-monthly]', rootEl).forEach(function (price) {
          var value = price.dataset[billing === 'annual' ? 'priceAnnual' : 'priceMonthly'];
          if (value === undefined || value === null) return;
          price.textContent = value;
        });
      }

      btns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var billing = btn.getAttribute('data-billing-btn');
          if (billing !== 'monthly' && billing !== 'annual') return;
          apply(billing);
        });
      });
    });
  }

  /* ------------------------------------------------------------------------
     [data-copy] — copy data-copy (or data-copy-target content) to clipboard
     ------------------------------------------------------------------------ */
  function legacyCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.left = '-9999px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    var ok = false;
    try {
      area.select();
      area.setSelectionRange(0, area.value.length);
      ok = document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    document.body.removeChild(area);
    return ok;
  }

  function copyText(text, done) {
    var clip = navigator.clipboard;
    if (clip && typeof clip.writeText === 'function') {
      try {
        clip.writeText(text).then(function () {
          done(true);
        }, function () {
          done(legacyCopy(text));
        });
        return;
      } catch (e) {
        /* fall through to textarea */
      }
    }
    done(legacyCopy(text));
  }

  function initCopy() {
    var els = qsa('[data-copy], [data-copy-target]');
    if (!els.length) return;

    els.forEach(function (el) {
      var timer = null;

      el.addEventListener('click', function () {
        var text = el.getAttribute('data-copy');
        if (!text) {
          var selector = el.getAttribute('data-copy-target');
          var source = null;
          if (selector) {
            try {
              source = document.querySelector(selector);
            } catch (e) {
              source = null;
            }
          }
          text = source ? (source.textContent || '') : '';
        }
        if (!text) return;

        copyText(text, function (ok) {
          if (!ok) return;
          var labelEl = el.querySelector('[data-copy-label]');
          var prevText = labelEl ? labelEl.textContent : null;
          var hadLabel = el.hasAttribute('data-label');
          var prevLabel = hadLabel ? el.getAttribute('data-label') : null;

          el.classList.add('is-copied');
          el.setAttribute('data-label', 'Copied');
          if (labelEl) labelEl.textContent = 'Copied';

          if (timer) window.clearTimeout(timer);
          timer = window.setTimeout(function () {
            el.classList.remove('is-copied');
            if (hadLabel) el.setAttribute('data-label', prevLabel);
            else el.removeAttribute('data-label');
            if (labelEl && prevText !== null) labelEl.textContent = prevText;
            timer = null;
          }, 1600);
        });
      });
    });
  }

  /* ------------------------------------------------------------------------
     [data-scroll-progress] — --progress % of total scroll (rAF-throttled)
     ------------------------------------------------------------------------ */
  function initScrollProgress() {
    var bars = qsa('[data-scroll-progress]');
    if (!bars.length) return;

    var update = rafThrottle(function () {
      var y = scrollTop();
      var max = root.scrollHeight - window.innerHeight;
      var pct = max > 0 ? (y / max) * 100 : 0;
      if (pct < 0) pct = 0;
      else if (pct > 100) pct = 100;
      var value = pct.toFixed(2) + '%';
      bars.forEach(function (bar) {
        bar.style.setProperty('--progress', value);
      });
    });

    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    update();
  }

  /* ------------------------------------------------------------------------
     [data-year] — current year stamp
     ------------------------------------------------------------------------ */
  function initYear() {
    var els = qsa('[data-year]');
    if (!els.length) return;
    var year = String(new Date().getFullYear());
    els.forEach(function (el) {
      el.textContent = year;
    });
  }

  /* ------------------------------------------------------------------------
     [data-magnetic] — subtle pointer pull, capped at 5px (fine pointer only)
     ------------------------------------------------------------------------ */
  function initMagnetic() {
    var els = qsa('[data-magnetic]');
    if (!els.length || !finePointer() || prefersReduced()) return;
    var MAX = 5;

    els.forEach(function (el) {
      el.addEventListener('pointermove', function (event) {
        var rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        var dx = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
        var dy = (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
        var tx = Math.max(-MAX, Math.min(MAX, dx * MAX));
        var ty = Math.max(-MAX, Math.min(MAX, dy * MAX));
        el.style.transform = 'translate(' + tx.toFixed(2) + 'px, ' + ty.toFixed(2) + 'px)';
      });
      el.addEventListener('pointerleave', function () {
        el.style.transform = '';
      });
    });
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */
  function init() {
    initNav();
    initNavToggle();
    initTheme();
    initAccent();
    initStagger();
    initReveal();
    initSplit();
    initCount();
    initSpotlight();
    initTabs();
    initAccordion();
    initPricing();
    initCopy();
    initScrollProgress();
    initYear();
    initMagnetic();
  }

  window.armature = { version: VERSION };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

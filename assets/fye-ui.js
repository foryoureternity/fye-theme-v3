/* ============================================================================
   fye-ui.js — FYE v3 interaction layer
   ----------------------------------------------------------------------------
   Vanilla, no dependencies, no jQuery. Replaces the old theme's 535KB T4S core.

   Click and keydown are delegated from document, so markup added later — a
   section re-render in the theme editor, an AJAX load — works without
   re-binding. Anything that needs a TIMER cannot be delegated, so those are
   initialised per section by init() below, which also runs on Shopify's
   section:load / section:unload events.

   Add behaviours as small named functions; keep this file small enough to read.
   ========================================================================== */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---- Drawers ----------------------------------------------------------
     Drawers are NAMED, because there is more than one on a page:

       opener:  <button data-fye-drawer-open="x" aria-controls="x">
       drawer:  <div data-fye-drawer="x">
       closer:  <button data-fye-drawer-close>   (closes the one it sits in)

     The name is matched exactly, so the original valueless pair (both empty)
     still finds each other and the header's mobile nav keeps working.
     -------------------------------------------------------------------- */

  function findByAttr(selector, attr, name) {
    var all = document.querySelectorAll(selector);
    var wanted = name || '';
    for (var i = 0; i < all.length; i++) {
      if ((all[i].getAttribute(attr) || '') === wanted) return all[i];
    }
    return null;
  }

  function findDrawer(name) { return findByAttr('[data-fye-drawer]', 'data-fye-drawer', name); }
  function opener(name) { return findByAttr('[data-fye-drawer-open]', 'data-fye-drawer-open', name); }

  function openDrawer(el) {
    if (!el) return;
    el.classList.add('is-open');
    document.documentElement.style.overflow = 'hidden';
    var btn = opener(el.getAttribute('data-fye-drawer') || '');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    var focusable = el.querySelector('a, button, input, select');
    if (focusable) focusable.focus();
  }

  function closeDrawer(el) {
    if (!el) return;
    el.classList.remove('is-open');
    /* Only release the scroll lock once nothing is left open. */
    if (!document.querySelector('[data-fye-drawer].is-open')) {
      document.documentElement.style.overflow = '';
    }
    var btn = opener(el.getAttribute('data-fye-drawer') || '');
    if (btn) {
      btn.setAttribute('aria-expanded', 'false');
      btn.focus();
    }
  }

  /* ---- Rotators ---------------------------------------------------------
     A horizontally scrolling track that advances a page at a time. Used by
     fye-testimonials; anything else with the same shape can reuse it.

     The track is a real scroll container with scroll-snap, so it works with no
     JS at all (swipe on touch, shift-scroll on desktop) — the JS only adds
     the arrows' behaviour and the timer. Markup contract:

       <div data-fye-rotate            <- interval in seconds, or "" for manual
            data-fye-rotate-track>     <- the scrolling element
         ... items ...
       <button data-fye-rotate-prev>   <- anywhere inside the rotator
       <button data-fye-rotate-next>

     Rules it follows, so it stays a content rotator and not an annoyance:
       - pauses on hover, on keyboard focus inside it, and when the tab is
         hidden (a timer firing in a background tab wastes battery and lands
         the reader somewhere unexpected on return);
       - stops for good once the reader uses an arrow — they have taken over;
       - never autoplays under prefers-reduced-motion, and jumps rather than
         animates when it does move;
       - wraps to the start instead of dead-ending.
     -------------------------------------------------------------------- */

  var rotators = [];

  function pageWidth(track) {
    /* Scroll by a whole visible page, so a 3-up desktop advances by three. */
    return track.clientWidth;
  }

  function atEnd(track) {
    return track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
  }

  function step(track, dir) {
    var behavior = reduceMotion.matches ? 'auto' : 'smooth';
    if (dir > 0 && atEnd(track)) {
      track.scrollTo({ left: 0, behavior: behavior });
      return;
    }
    if (dir < 0 && track.scrollLeft <= 2) {
      track.scrollTo({ left: track.scrollWidth, behavior: behavior });
      return;
    }
    track.scrollBy({ left: dir * pageWidth(track), behavior: behavior });
  }

  function initRotator(root) {
    var track = root.querySelector('[data-fye-rotate-track]');
    if (!track) return;

    var seconds = parseFloat(root.getAttribute('data-fye-rotate'));
    var rot = { root: root, track: track, timer: null, stopped: false };

    rot.tick = function () {
      if (rot.stopped || document.hidden) return;
      step(track, 1);
    };

    rot.start = function () {
      if (rot.stopped || rot.timer || !seconds || reduceMotion.matches) return;
      rot.timer = setInterval(rot.tick, seconds * 1000);
    };

    rot.pause = function () {
      if (!rot.timer) return;
      clearInterval(rot.timer);
      rot.timer = null;
    };

    rot.stop = function () {
      rot.stopped = true;
      rot.pause();
    };

    root.addEventListener('mouseenter', rot.pause);
    root.addEventListener('mouseleave', rot.start);
    root.addEventListener('focusin', rot.pause);
    root.addEventListener('focusout', rot.start);

    rotators.push(rot);
    rot.start();
  }

  function initRotators(scope) {
    var roots = (scope || document).querySelectorAll('[data-fye-rotate]');
    for (var i = 0; i < roots.length; i++) initRotator(roots[i]);
  }

  function teardownRotators(scope) {
    rotators = rotators.filter(function (rot) {
      if (scope && !scope.contains(rot.root)) return true;
      rot.pause();
      return false;
    });
  }

  document.addEventListener('visibilitychange', function () {
    rotators.forEach(function (rot) {
      if (document.hidden) rot.pause();
      else rot.start();
    });
  });

  /* ---- Delegated clicks ------------------------------------------------- */

  document.addEventListener('click', function (e) {
    var hit = e.target.closest('[data-fye-drawer-open]');
    if (hit) {
      e.preventDefault();
      openDrawer(findDrawer(hit.getAttribute('data-fye-drawer-open')));
      return;
    }

    hit = e.target.closest('[data-fye-drawer-close]');
    if (hit) {
      e.preventDefault();
      closeDrawer(hit.closest('[data-fye-drawer]') || findDrawer(''));
      return;
    }

    /* Click the scrim (the drawer element itself, not its panel) to dismiss. */
    if (e.target.matches('[data-fye-drawer]')) {
      closeDrawer(e.target);
      return;
    }

    /* ---- Rotator arrows ------------------------------------------------- */
    hit = e.target.closest('[data-fye-rotate-prev], [data-fye-rotate-next]');
    if (hit) {
      e.preventDefault();
      var root = hit.closest('[data-fye-rotate]');
      if (root) {
        var track = root.querySelector('[data-fye-rotate-track]');
        if (track) step(track, hit.hasAttribute('data-fye-rotate-next') ? 1 : -1);
        /* The reader has taken over; the timer does not fight them. */
        rotators.forEach(function (rot) { if (rot.root === root) rot.stop(); });
      }
      return;
    }

    /* ---- Back to top ---------------------------------------------------- */
    if (e.target.closest('[data-fye-top]')) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      return;
    }

    /* ---- Generic disclosure --------------------------------------------- */
    var toggle = e.target.closest('[data-fye-toggle]');
    if (toggle) {
      e.preventDefault();
      var target = document.getElementById(toggle.getAttribute('data-fye-toggle'));
      if (target) {
        var isOpen = target.classList.toggle('is-open');
        toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      }
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var open = document.querySelectorAll('[data-fye-drawer].is-open');
    for (var i = 0; i < open.length; i++) closeDrawer(open[i]);
  });

  /* ---- Chapter navigation ----------------------------------------------
     A guide chapter can belong to several guides at once. The section renders
     ONE trail into the HTML and lists the others as JSON; an incoming link
     carrying ?guide=<key> swaps the trail to the guide the reader arrived
     through. Without the parameter nothing runs and the default trail stands,
     which is also what a crawler sees.

     There are normally two of these per page — breadcrumb at the top,
     prev/next at the foot — and each is rewritten from its own JSON island.
     -------------------------------------------------------------------- */

  function chapterNav() {
    var want;
    try {
      want = new URLSearchParams(window.location.search).get('guide');
    } catch (e) {
      return;
    }
    if (!want) return;

    var roots = document.querySelectorAll('[data-fye-chapter-nav]');
    Array.prototype.forEach.call(roots, function (root) {
      if (root.getAttribute('data-default-guide') === want) return;

      var tag = root.querySelector('[data-fye-chapter-data]');
      if (!tag) return;

      var data;
      try {
        data = JSON.parse(tag.textContent);
      } catch (e) {
        return;
      }

      var match = null;
      data.forEach(function (d) { if (d.g === want) match = d; });
      if (!match) return;

      var guide = root.querySelector('.chnav__guide');
      if (guide) {
        guide.setAttribute('href', match.url);
        guide.textContent = match.name;
      }

      var here = root.querySelector('.chnav__here');
      if (here) here.textContent = match.here;

      var count = root.querySelector('.chnav__count');
      if (count) count.textContent = 'Chapter ' + match.n + ' of ' + match.t;

      [['prev', match.prev], ['next', match.next]].forEach(function (pair) {
        var a = root.querySelector('.chnav__link--' + pair[0]);
        if (!a) return;
        a.setAttribute('href', pair[1].h);
        var lbl = a.querySelector('.chnav__lbl');
        var ttl = a.querySelector('.chnav__ttl');
        if (lbl) lbl.textContent = pair[1].l;
        if (ttl) ttl.textContent = pair[1].t;
      });
    });

    document.documentElement.setAttribute('data-fye-guide', want);
  }

  /* ---- On this page -----------------------------------------------------
     Builds the contents list from the page's own h2s, so it cannot drift from
     the content the way a hand-maintained list does. Stays hidden unless there
     are more than three headings — below that the list is longer than the
     thing it indexes — and stays hidden entirely if this never runs.

     Headings without an id get one derived from their text, so the links have
     something to point at.
     -------------------------------------------------------------------- */

  function pageContents() {
    var toc = document.querySelector('[data-fye-toc]');
    if (!toc) return;

    var list = toc.querySelector('.chnav__toclist');
    if (!list) return;

    var heads = document.querySelectorAll('main h2, .shopify-section h2');
    var n = 0;

    Array.prototype.forEach.call(heads, function (h) {
      var txt = (h.textContent || '').trim();
      if (!txt) return;
      /* Never index the nav's own markup, or the footer's. */
      if (h.closest('[data-fye-chapter-nav]')) return;
      if (h.closest('footer')) return;

      if (!h.id) {
        h.id = 'sec-' + txt
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 40);
      }

      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = '#' + h.id;
      a.textContent = txt;
      li.appendChild(a);
      list.appendChild(li);
      n += 1;
    });

    if (n > 3) toc.hidden = false;
  }

  /* ---- Init ------------------------------------------------------------- */

  function init(scope) {
    initRotators(scope);
    chapterNav();
    pageContents();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { init(); });
  } else {
    init();
  }

  /* Theme editor: a re-rendered section brings new markup and loses its timer. */
  document.addEventListener('shopify:section:load', function (e) {
    teardownRotators(e.target);
    init(e.target);
  });
  document.addEventListener('shopify:section:unload', function (e) {
    teardownRotators(e.target);
  });
})();


/* ============================================================================
   FOOTER ACCORDIONS — 28/08/2026
   The footer's link columns are <details open>, so with no JavaScript every
   section is expanded: the pre-accordion behaviour, and a safe failure. This
   only sets the DEFAULT state for the breakpoint — closed below 769px, open
   above — and it never fights a reader who has opened something: once any
   summary in the footer has been clicked, the automatic sync stops for that
   page view.
   ========================================================================== */
(function footerAccordions() {
  var mq = window.matchMedia('(max-width: 768px)');
  var touched = false;

  function panels() {
    return Array.prototype.slice.call(document.querySelectorAll('.ftr__acc'));
  }

  function sync() {
    if (touched) return;
    var mobile = mq.matches;
    panels().forEach(function (el) {
      if (mobile) el.removeAttribute('open');
      else el.setAttribute('open', '');
    });
  }

  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('.ftr__acc > summary')) touched = true;
  });

  if (mq.addEventListener) mq.addEventListener('change', sync);
  else if (mq.addListener) mq.addListener(sync);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', sync);
  } else {
    sync();
  }
})();


/* ============================================================================
   COLLECTION SORT — 31/08/2026
   The sort control on main-collection is a real <select>. It NAVIGATES rather
   than submitting a form, and that is the whole reason this exists:

   the collection page's filters are injected by xCloud, which keeps its active
   filters in the query string. A <form method="get"> serialises only its own
   fields, so submitting one would silently drop every active filter and hand
   the shopper an unfiltered grid. Rewriting the current URL keeps whatever is
   already there — xCloud's parameters, campaign tags, anything — and changes
   one key.

   `page` is dropped deliberately: page 4 of the old sort is not page 4 of the
   new one, and landing on an empty page looks like a broken filter.

   No JS ⇒ the select still renders and still reads as the current sort; it
   just does not act. That is a degraded control, not a broken page. If this
   ever needs to work without JS, the fallback is a submit button beside it,
   not a second copy of the markup.
   ========================================================================== */
(function collectionSort() {
  document.addEventListener('change', function (e) {
    var select = e.target.closest ? e.target.closest('[data-fye-sort]') : null;
    if (!select) return;

    var url;
    try {
      url = new URL(window.location.href);
    } catch (err) {
      return;
    }

    url.searchParams.set('sort_by', select.value);
    url.searchParams.delete('page');
    window.location.assign(url.toString());
  });
})();


/* ============================================================================
   MOBILE FILTER RAIL — 03/10/2026, Ed: "the filters take up so much space
   before we get to the products".

   Measured on /collections/engagement-rings at 375px before this: the rail
   stood 3,322px and the first ring started 4,307px down the page.

   Two things, both below 900px only (the rail's own breakpoint):

   1. The rail is closed behind a "Filters" button. The section ships it closed
      (CSS reads .is-open); this toggles the class and aria-expanded. The count
      beside "Filters" is the number of ticked values, so a shopper can see a
      filter is on without opening the panel.

   2. Every filter GROUP starts collapsed and opens when its heading is tapped.
      xCloud already collapses a sidebar group when its heading is clicked: it
      removes the values from the DOM and swaps __collapse for __expand. So
      this does not build a second accordion; it clicks each open heading once,
      on the shopper's behalf, when the rail is drawn.
      · A group with a ticked value is left open, so an active filter is never
        hidden.
      · A group the shopper opens or closes is remembered by name for the rest
        of the page, because xCloud redraws the rail and would otherwise get
        collapsed again under their finger. Programmatic clicks are told apart
        from real ones by event.isTrusted.

   Desktop is untouched: the rail is always shown and every group is open.
   ========================================================================== */
(function mobileFilterRail() {
  var rail = document.querySelector('[data-fye-rail]');
  if (!rail) return;

  var mq = window.matchMedia('(max-width: 900px)');
  var toggle = rail.querySelector('[data-fye-rail-toggle]');
  var count = rail.querySelector('[data-fye-rail-count]');
  var chosen = {};   /* group name -> true (open) / false (closed), shopper's own taps */

  if (toggle) {
    toggle.addEventListener('click', function () {
      var open = !rail.classList.contains('is-open');
      rail.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  function groupIsOpen(group) {
    return !!group.querySelector('.cloud-search-filter__collapse');
  }

  /* Remember a real tap on a group heading. Runs after xCloud's own handler
     has toggled the group, hence the timeout. */
  rail.addEventListener('click', function (e) {
    if (!e.isTrusted || !e.target.closest) return;
    var name = e.target.closest('.cloud-search-filter__name');
    if (!name) return;
    var group = name.closest('.cloud-search-filter');
    if (!group) return;
    var key = group.getAttribute('data-filter-name');
    setTimeout(function () { chosen[key] = groupIsOpen(group); }, 0);
  });

  function settle() {
    var sidebar = rail.querySelector('#cloud_search_filters_sidebar');
    if (!sidebar) return;

    if (count) {
      var n = sidebar.querySelectorAll('.cloud-search-filter-value input:checked').length;
      count.textContent = n ? '(' + n + ')' : '';
      count.hidden = !n;
    }

    if (!mq.matches) return;

    Array.prototype.forEach.call(sidebar.querySelectorAll('.cloud-search-filter'), function (group) {
      var key = group.getAttribute('data-filter-name');
      var want = Object.prototype.hasOwnProperty.call(chosen, key)
        ? chosen[key]
        : !!group.querySelector('input:checked');
      if (groupIsOpen(group) !== want) {
        var head = group.querySelector('.cloud-search-filter__name');
        if (head) head.click();
      }
    });
  }

  function boot() {
    settle();
    var pending;
    new MutationObserver(function () {
      clearTimeout(pending);
      pending = setTimeout(settle, 60);
    }).observe(rail, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();


/* ============================================================================
   READ MORE — 03/10/2026. The collection intro on a phone shows its lead
   paragraph and keeps the rest behind a button (fye-collection-intro). The
   stylesheet does the hiding below 900px from .is-open on the scope; this only
   flips the class, aria-expanded and the label. Generic on purpose: any
   [data-fye-more] inside a [data-fye-more-scope] behaves the same way.
   ========================================================================== */
(function readMore() {
  document.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-fye-more]') : null;
    if (!btn) return;
    var scope = btn.closest('[data-fye-more-scope]');
    if (!scope) return;
    var open = !scope.classList.contains('is-open');
    scope.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    var label = btn.querySelector('[data-fye-more-label]');
    if (label) label.textContent = open ? 'Read less' : 'Read more';
  });
})();


/* ============================================================================
   FILTER ICONS — 31/08/2026
   Metal swatches and ring-profile shapes in the xCloud filter rail.

   xCloud renders the rail at runtime and re-renders it on every filter change,
   so the icons cannot be put there from Liquid. snippets/fye-filter-icons
   supplies a <template> of icons keyed by data-fic; this clones from it into
   any filter value whose data-filter-value matches, and keeps doing so as the
   app redraws.

   Ported from live, where it was an inline <script> in a custom-liquid block.
   Two things changed:
     · it clones DOM nodes instead of assigning innerHTML from a JSON-escaped
       SVG string — the escaping in live's version was four backslashes deep
       and one bad edit from silently emitting nothing;
     · it does nothing at all when the template is absent, so it costs a page
       without filters one querySelector.

   The observer is debounced because xCloud rewrites the whole rail on each
   change; without it this runs dozens of times per interaction. 60ms is live's
   figure and it is imperceptible.
   ========================================================================== */
(function filterIcons() {
  var tpl = document.querySelector('[data-fye-filter-icons]');
  if (!tpl) return;

  /* Build the lookup once. Cloning from this map is what keeps the SVG out of
     a string literal. */
  var icons = {};
  Array.prototype.forEach.call(tpl.content.querySelectorAll('[data-fic]'), function (el) {
    icons[el.getAttribute('data-fic')] = el.firstElementChild;
  });

  function inject() {
    var values = document.querySelectorAll('.cloud-search-filter-value[data-filter-value]');
    Array.prototype.forEach.call(values, function (row) {
      if (row.querySelector('.fic')) return;

      var icon = icons[row.getAttribute('data-filter-value')];
      if (!icon) return;

      /* The label is the anchor: the icon goes immediately before it, inside
         the row, so it sits after the checkbox rather than before it. */
      var name = row.querySelector('.cloud-search-filter-value__name');
      if (!name) return;

      var wrap = document.createElement('span');
      wrap.className = 'fic-wrap';
      wrap.setAttribute('aria-hidden', 'true');
      wrap.appendChild(icon.cloneNode(true));
      name.parentNode.insertBefore(wrap, name);
    });
  }

  function boot() {
    inject();

    var pending;
    var observer = new MutationObserver(function () {
      clearTimeout(pending);
      pending = setTimeout(inject, 60);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();



/* ============================================================================
   FILTER INFO — 12/10/2026
   The small (i) after a filter value in the xCloud rail, and the note it
   shows on hover, focus or tap. Copy lives in snippets/fye-filter-info, keyed
   "Group:Value" exactly as xCloud spells both; read that file's header before
   adding a note.

   Same injection pattern as FILTER ICONS above, for the same reason: the rail
   is the app's markup and it is redrawn on every filter change.

   Three things that are not obvious:
     · The row is a <label> wrapping the checkbox. A click on the (i) must not
       tick the filter, and xCloud's own handlers must never see it, so the
       click is caught on document in the CAPTURE phase and stopped there.
     · ONE tooltip element, appended to <body>, positioned from the button's
       rect. Not one per row: the rail clips overflow on a phone, and a
       per-row tooltip would be cut off at the drawer edge.
     · Hover only opens it on devices that genuinely hover. On touch, the
       emulated mouseover that precedes a tap would otherwise open it a beat
       before the tap's own click.
   ========================================================================== */
(function filterInfo() {
  var tpl = document.querySelector('[data-fye-filter-info]');
  if (!tpl) return;

  var copy = {};
  Array.prototype.forEach.call(tpl.content.querySelectorAll('[data-fii]'), function (el) {
    var text = el.textContent.trim();
    el.getAttribute('data-fii').split(';').forEach(function (key) {
      copy[key.trim()] = text;
    });
  });

  var glyphHolder = tpl.content.querySelector('[data-fii-glyph]');
  var glyph = glyphHolder ? glyphHolder.firstElementChild : null;
  var hoverable = window.matchMedia('(hover: hover) and (pointer: fine)');

  var pop = document.createElement('div');
  pop.className = 'fii-pop';
  pop.id = 'fye-fii-pop';
  pop.setAttribute('role', 'tooltip');
  pop.hidden = true;
  var popTitle = document.createElement('strong');
  var popText = document.createElement('span');
  pop.appendChild(popTitle);
  pop.appendChild(popText);
  document.body.appendChild(pop);

  var current = null;

  function inject() {
    if (current && !document.body.contains(current)) hide();

    var rows = document.querySelectorAll('.cloud-search-filter-value[data-filter-value]');
    Array.prototype.forEach.call(rows, function (row) {
      if (row.querySelector('.fii')) return;
      var group = row.closest('.cloud-search-filter');
      if (!group) return;
      var value = row.getAttribute('data-filter-value');
      var key = group.getAttribute('data-filter-name') + ':' + value;
      if (!copy[key]) return;

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fii';
      btn.setAttribute('data-fye-fii', key);
      btn.setAttribute('aria-label', 'What is ' + value + '?');
      if (glyph) btn.appendChild(glyph.cloneNode(true));
      row.appendChild(btn);
    });
  }

  function show(btn) {
    var key = btn.getAttribute('data-fye-fii');
    if (!copy[key]) return;
    if (current && current !== btn) current.removeAttribute('aria-describedby');
    current = btn;
    popTitle.textContent = key.slice(key.indexOf(':') + 1);
    popText.textContent = copy[key];
    btn.setAttribute('aria-describedby', pop.id);
    pop.hidden = false;

    /* Above the button, centred on it, kept inside the viewport; below it
       when there is no room above. Computed, so style.* is allowed here. */
    var r = btn.getBoundingClientRect();
    var w = pop.offsetWidth;
    var h = pop.offsetHeight;
    var gap = 8;
    var left = Math.min(Math.max(gap, r.left + r.width / 2 - w / 2), window.innerWidth - w - gap);
    var top = r.top - h - gap;
    if (top < gap) top = r.bottom + gap;
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
  }

  function hide() {
    if (current) current.removeAttribute('aria-describedby');
    current = null;
    pop.hidden = true;
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.fii') : null;
    if (!btn) {
      if (current) hide();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (current === btn && !hoverable.matches) hide();
    else show(btn);
  }, true);

  document.addEventListener('mouseover', function (e) {
    if (!hoverable.matches || !e.target.closest) return;
    var btn = e.target.closest('.fii');
    if (btn && btn !== current) show(btn);
  });

  document.addEventListener('mouseout', function (e) {
    if (!current || !e.target.closest) return;
    var from = e.target.closest('.fii');
    if (from && from === current && !from.contains(e.relatedTarget)) hide();
  });

  /* Keyboard focus only. A tap focuses the button too, and opening here would
     make the tap's click read as a second press and close it again. */
  document.addEventListener('focusin', function (e) {
    var btn = e.target.closest ? e.target.closest('.fii') : null;
    if (btn && btn.matches(':focus-visible')) show(btn);
  });

  document.addEventListener('focusout', function (e) {
    if (current && e.target === current) hide();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && current) hide();
  });

  /* The rail scrolls inside its own drawer on a phone, so a fixed tooltip
     would drift away from its button. Close rather than chase it. */
  window.addEventListener('scroll', function () { if (current) hide(); }, { capture: true, passive: true });
  window.addEventListener('resize', function () { if (current) hide(); });

  function boot() {
    inject();
    var pending;
    new MutationObserver(function () {
      clearTimeout(pending);
      pending = setTimeout(inject, 60);
    }).observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();


/* ============================================================================
   PRODUCT GALLERY, ENGRAVING, STONE CHOOSERS AND CART — 31/08/2026
   ----------------------------------------------------------------------------
   Five behaviours, one block, because they all read and write the same buy box
   and the PRICE has to be computed in one place. Splitting them into separate
   IIFEs would mean either duplicating the price maths or inventing a shared
   global, and the first version of this file already proved that the moment
   two things compute a price they disagree.

   1. GALLERY. Thumbnails switch stage panels. The 360 panel loads Sirv's
      script the first time it is opened and never again — live loads it on
      every product page and then fights Flickity to re-measure a canvas that
      was hidden at init. No carousel here, so no fight.

   2. ENGRAVING. A Yes/No toggle revealing a 35-character input and a font
      select. The inputs are DISABLED until Yes, which is what keeps their
      line-item properties out of the form post — a disabled field is not
      submitted, so "No" cannot leave an empty Engraving property on the order.

   3. STONE CHOOSERS. The centre-diamond and side-diamond panels. Mode tiles,
      the picker modal, and the chosen stone.

   4. PRICE AND THE ADD BUTTON. One render() computes
         ring variant  (+10% if oversize)  + engraving + centre + sides
      and one requirement() decides whether the button can be pressed at all.

   5. ADD TO CART. Up to five lines through one /cart/add.js call.

   ── STATE LIVES IN THE DOM ────────────────────────────────────────────────

   Deliberately. `data-mode` on each chooser, `data-stone` for the chosen
   diamond, `.is-on` for the chosen chip. No state object, so a section
   re-render in the theme editor cannot leave this block pointing at elements
   that no longer exist, and every handler can stay delegated from document.

   ── NOTHING IS SELECTED BY DEFAULT ────────────────────────────────────────

   Ed, 31/08/2026. So the button is BLOCKED until every rendered chooser has a
   mode, plus a stone where the mode needs one and a ticked waiver where the
   mode needs one. requirement() below is the single place that decides; its
   message is what the button says, so the shopper is never staring at a dead
   control with no explanation.

   With JavaScript off, the form posts the ring alone at the variant price —
   no add-ons, no fee lines. That is a degraded page, not a wrong order: every
   add-on is a separate line that simply never gets added.
   ========================================================================== */
(function productPage() {
  var SIRV = 'https://scripts.sirv.com/sirvjs/v3/sirv.js';

  /* Feed paging and carat-window limits. Both are live's, and both exist
     because of hard Shopify behaviour rather than taste — see the comments at
     caratParams() and fetchOrigin(). */
  var CARAT_STEP_CAP = 150;
  var FEED_PAGE_CAP = 10;
  var REVEAL_SIZE = 30;

  var COLOURS = ['D', 'E', 'F', 'G', 'H', 'I', 'J'];
  var CLARITIES = ['FL', 'IF', 'VVS1', 'VVS2', 'VS1', 'VS2'];

  function money(pennies) {
    return '£' + (pennies / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function shortMoney(pennies) {
    return '£' + Math.round((Number(pennies) || 0) / 100).toLocaleString('en-GB');
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  /* ---- gallery ---------------------------------------------------------- */

  function loadSirv() {
    if (window.__fyeSirvLoaded) {
      if (window.Sirv && window.Sirv.start) window.Sirv.start();
      return;
    }
    window.__fyeSirvLoaded = true;

    var s = document.createElement('script');
    s.src = SIRV;
    s.async = true;
    document.head.appendChild(s);
  }

  function showPanel(gallery, key) {
    gallery.querySelectorAll('[data-fye-panel]').forEach(function (panel) {
      var on = panel.getAttribute('data-fye-panel') === key;
      panel.classList.toggle('is-on', on);
      if (on && panel.querySelector('[data-fye-spin]')) loadSirv();

      /* Video panels (14/12/2026): play the one being shown, pause the rest.
         The <video> carries no autoplay, so nothing downloads until here.
         play() returns a promise that rejects if the browser refuses (low
         power mode, data saver); the poster frame then simply stays. */
      var video = panel.querySelector('video.pdp__video');
      if (!video) return;
      if (on) {
        var p = video.play();
        if (p && p.catch) p.catch(function () {});
      } else if (!video.paused) {
        video.pause();
      }
    });

    gallery.querySelectorAll('[data-fye-thumb]').forEach(function (thumb) {
      thumb.classList.toggle('is-on', thumb.getAttribute('data-fye-thumb') === key);
    });
  }

  /* ---- variants --------------------------------------------------------- */

  function variantsOf(form) {
    var island = form.querySelector('[data-fye-variants]');
    if (!island) return null;
    try {
      return JSON.parse(island.textContent);
    } catch (e) {
      return null;
    }
  }

  function chosenVariant(form) {
    var variants = variantsOf(form);
    if (!variants) return null;

    var title = Array.prototype.map
      .call(form.querySelectorAll('[data-fye-option]'), function (sel) { return sel.value; })
      .join(' / ');

    var match = null;
    variants.forEach(function (v) { if (v.title === title) match = v; });
    return match;
  }

  function engraveFee(form) {
    var block = form.querySelector('[data-fye-engrave]');
    if (!block || block.getAttribute('data-on') !== 'yes') return 0;
    return parseInt(block.getAttribute('data-fee-price'), 10) || 0;
  }

  /* The finish uplift, plain rings only. fye-finish.js writes the applied
     finish's fee onto [data-fye-finish], so this reads the DOM like every
     other add-on and there is no second copy of the state to keep in step.
     Polished writes a zero, so it contributes nothing without a special
     case here. */
  function finishFee(form) {
    var block = form.querySelector('[data-fye-finish]');
    if (!block) return 0;
    return parseInt(block.getAttribute('data-fee-price'), 10) || 0;
  }

  /* Face engraving, signets. The FACE ENGRAVING block near the end of this
     file writes the chosen add-on's price onto [data-fye-face]; nothing
     chosen writes a zero. Read off the DOM like every other add-on. */
  function faceFee(form) {
    var block = form.querySelector('[data-fye-face]');
    if (!block) return 0;
    return parseInt(block.getAttribute('data-fee-price'), 10) || 0;
  }

  /* ---- choosers: reading state -----------------------------------------
     Every question below is answered off the DOM, so there is one source of
     truth and no object to keep in step. */

  function centreOf(form) { return form.querySelector('[data-fye-centre]'); }
  function sidesOf(form) { return form.querySelector('[data-fye-sides]'); }

  function modeOf(panel) {
    return panel ? (panel.getAttribute('data-mode') || '') : '';
  }

  function feePrice(panel) {
    return panel ? (parseInt(panel.getAttribute('data-fee-price'), 10) || 0) : 0;
  }

  function feeVariant(panel) {
    return panel ? (panel.getAttribute('data-fee-variant') || '').trim() : '';
  }

  function stoneOf(panel) {
    if (!panel) return null;
    var raw = panel.getAttribute('data-stone');
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  function chosenChip(panel) {
    return panel ? panel.querySelector('[data-fye-side-qual].is-on') : null;
  }

  function waiverOf(panel, kind) {
    return panel ? panel.querySelector('[data-fye-' + kind + '-waiver]') : null;
  }

  /* What each chooser adds to the price. Required mode charges for the stone
     itself; supplied mode charges the setting fee; none charges nothing. */
  function centreAddOn(form) {
    var panel = centreOf(form);
    var mode = modeOf(panel);
    if (mode === 'supplied') return feePrice(panel);
    if (mode !== 'required') return 0;
    var stone = stoneOf(panel);
    return stone ? (Number(stone.price) || 0) : 0;
  }

  function sidesAddOn(form) {
    var panel = sidesOf(form);
    var mode = modeOf(panel);
    if (mode === 'supplied') return feePrice(panel);
    if (mode !== 'required') return 0;
    var chip = chosenChip(panel);
    return chip ? (parseInt(chip.getAttribute('data-fye-side-price'), 10) || 0) : 0;
  }

  /* ---- choosers: setting a mode ----------------------------------------
     Shows the matching body, hides the others, and — the part that actually
     matters for the order — enables exactly the hidden inputs that belong to
     the chosen mode. A disabled field is not submitted, which is how a mode
     nobody picked leaves no trace on the order. */

  function setMode(panel, kind, mode) {
    panel.setAttribute('data-mode', mode);

    panel.querySelectorAll('[data-fye-' + kind + '-mode]').forEach(function (tile) {
      var on = tile.getAttribute('data-fye-' + kind + '-mode') === mode;
      tile.classList.toggle('is-on', on);
      tile.setAttribute('aria-checked', on ? 'true' : 'false');
    });

    panel.querySelectorAll('[data-fye-' + kind + '-body]').forEach(function (body) {
      body.hidden = body.getAttribute('data-fye-' + kind + '-body') !== mode;
    });

    /* The property that rides on the RING line. On "required" it is disabled,
       because the stone travels as its own cart line and a property saying the
       same thing twice is a contradiction waiting to happen. */
    var prop = panel.querySelector('[data-fye-' + kind + '-prop]');
    if (prop) {
      if (mode === 'supplied') {
        prop.value = kind === 'centre' ? "Customer's own diamond" : 'Supplied by customer';
        prop.disabled = false;
      } else if (mode === 'none') {
        prop.value = kind === 'centre' ? 'Semi-mount only' : 'Mount only';
        prop.disabled = false;
      } else {
        prop.value = '';
        prop.disabled = true;
      }
    }

    var service = panel.querySelector('[data-fye-' + kind + '-service]');
    if (service) service.disabled = mode !== 'supplied';

    var waiver = waiverOf(panel, kind);
    if (waiver) {
      waiver.disabled = mode !== 'supplied';
      if (mode !== 'supplied') waiver.checked = false;
    }

    /* Leaving "required" does not throw the chosen stone away — coming back to
       it should find the stone still there rather than making the shopper pick
       again. It is only ever cleared by choosing another one. */
    if (kind === 'centre' && mode === 'required') ensureStones(panel);
  }

  /* ---- choosers: the chosen stone summary ------------------------------ */

  function paintStone(panel) {
    var wrap = panel.querySelector('[data-fye-stone]');
    var btn = panel.querySelector('[data-fye-picker-open]');
    var stone = stoneOf(panel);
    if (!wrap) return;

    if (!stone) {
      wrap.hidden = true;
      wrap.innerHTML = '';
      if (btn) btn.textContent = btn.getAttribute('data-label-choose') || btn.textContent;
      return;
    }

    wrap.hidden = false;
    wrap.innerHTML =
      (stone.image
        ? '<img class="pdp__stoneimg" src="' + esc(stone.image) + '" alt="" loading="lazy" width="64" height="64">'
        : '<span class="pdp__stoneimg"></span>') +
      '<span>' +
        '<span class="pdp__stonename">' + esc(stoneTitle(stone)) + '</span><br>' +
        '<span class="pdp__stonesub">' + esc(stoneSub(stone)) + '</span>' +
      '</span>' +
      '<span class="pdp__stoneprice">' + money(Number(stone.price) || 0) + '</span>';
  }

  function stoneTitle(d) {
    return [d.shape, (d.carat ? d.carat + 'ct' : ''), d.colour, d.clarity]
      .filter(Boolean).join(' ');
  }

  function stoneSub(d) {
    var bits = [];
    if (d.origin) bits.push(d.origin);
    if (d.certLab) bits.push(d.certLab + ' certified');
    return bits.join(' · ');
  }

  /* ---- the feed --------------------------------------------------------
     One request per origin, both fired on the first open so the Natural /
     Lab-grown toggle inside the modal needs no further network. Live's W029.

     THE CARAT WINDOW IS NOT A RANGE QUERY. This store's metafield filters have
     no range operator (.gte/.lte are price-only) and they silently ignore
     trailing zeros — carat=0.30 returns nothing, carat=0.3 works. Repeated
     params DO OR correctly, so the window travels as one param per 0.01ct
     step. Past CARAT_STEP_CAP steps the URL stops being reasonable, so a wide
     window skips the filter and relies on the page cap plus the client-side
     check instead.

     NO Accept HEADER. Shopify content-negotiates /collections/... and returns
     the collection OBJECT json — ignoring ?view= — the moment one is sent. */

  function trimCarat(n) {
    return String(Math.round(n * 100) / 100)
      .replace(/^(-?\d+\.\d*?)0+$/, '$1')
      .replace(/\.$/, '');
  }

  function caratParams(panel) {
    var lo = parseFloat(panel.getAttribute('data-carat-min'));
    var hi = parseFloat(panel.getAttribute('data-carat-max'));
    if (!(hi >= lo)) return '';
    var steps = Math.round((hi - lo) * 100) + 1;
    if (steps <= 0 || steps > CARAT_STEP_CAP) return '';
    var out = '';
    for (var i = 0; i < steps; i++) {
      out += '&filter.p.m.fye.carat=' + encodeURIComponent(trimCarat(lo + i / 100));
    }
    return out;
  }

  function fetchOrigin(panel, handle, page, acc) {
    page = page || 1;
    acc = acc || [];
    var url = '/collections/' + handle + '?view=cdc-json' + caratParams(panel) + '&page=' + page;

    return fetch(url)
      .then(function (r) {
        if (!r.ok) throw new Error('feed ' + r.status);
        return r.json();
      })
      .then(function (data) {
        acc = acc.concat(data.diamonds || []);
        if (data.page < data.pages && page < FEED_PAGE_CAP) {
          return fetchOrigin(panel, handle, page + 1, acc);
        }
        return acc;
      });
  }

  function caratOk(panel, d) {
    var lo = parseFloat(panel.getAttribute('data-carat-min'));
    var hi = parseFloat(panel.getAttribute('data-carat-max'));
    if (isNaN(lo) || isNaN(hi)) return true;
    var n = Number(d.carat);
    return n >= lo && n <= hi;
  }

  /* Fancy colour feeds are MIXED-SHAPE — fancy-yellow-natural-diamonds holds
     every cut, where round-natural-diamonds holds one. So a fancy ring asks
     for its own shape and nothing else.

     Gated on the panel's flag rather than applied always: on a shape
     collection this is a no-op, and a no-op that could empty the picker if
     fye.shape and fye.centre_shape ever drifted apart is not worth having.
     Verified 01/09/2026 that both use the same words ("Radiant", "Oval"). */
  function shapeOk(panel, d) {
    if (panel.getAttribute('data-shape-filter') !== '1') return true;
    /* data-shape carries one cut, or two comma separated on a dual-cut ring. */
    var want = csv(panel.getAttribute('data-shape')).map(lower);
    if (!want.length) return true;
    return want.indexOf(String(d.shape || '').trim().toLowerCase()) !== -1;
  }

  function lower(v) { return String(v).toLowerCase(); }

  /* A setting made for either of two cuts carries one feed handle per cut,
     comma separated, in data-feed-natural and data-feed-lab — see
     fye-buybox-centre. Single handle in, single handle out. Ed, 10/09/2026. */
  function csv(v) {
    return String(v || '').split(',').map(function (x) { return x.trim(); })
      .filter(function (x) { return x.length > 0; });
  }

  function ensureStones(panel) {
    if (panel.__fyeStones || panel.__fyeLoading) return;
    panel.__fyeLoading = true;

    /* One request per feed, every feed fired on the first open so the
       Natural / Lab-grown toggle inside the modal needs no further network.
       Two cuts means four requests rather than two; the origin each stone
       belongs to is read off the stone, not off the feed it arrived in, so
       merging them is safe. */
    var handles = csv(panel.getAttribute('data-feed-natural'))
      .concat(csv(panel.getAttribute('data-feed-lab')));
    var state = panel.querySelector('[data-fye-stone-state]');

    Promise.all(handles.map(function (h) {
      return fetchOrigin(panel, h).catch(function () { return []; });
    })).then(function (lists) {
      var all = [].concat.apply([], lists).filter(function (d) {
        return d && d.variantId && d.available !== false && caratOk(panel, d) && shapeOk(panel, d);
      });

      panel.__fyeStones = all;
      panel.__fyeLoading = false;

      var btn = panel.querySelector('[data-fye-picker-open]');
      var help = panel.querySelector('[data-fye-stone-help]');

      if (!all.length) {
        /* An empty feed is not a broken page: the enquiry route is the answer,
           and the button stays hidden rather than opening onto nothing. */
        if (state) state.textContent = 'We have no matching stones in stock at the moment.';
        if (help) help.hidden = false;
        var emptyResults = panel.querySelector('[data-fye-picker-results]');
        if (panel.querySelector('[data-fye-picker]:not([hidden])') && emptyResults) {
          emptyResults.innerHTML = '<p class="pdp__stoneempty">We have no matching stones in stock ' +
            'at the moment. <a href="/pages/contact-us">Ask us to source one</a>.</p>';
        }
        return;
      }

      if (state) {
        state.textContent = all.length === 1
          ? '1 diamond suits this setting.'
          : all.length + ' diamonds suit this setting.';
      }
      if (btn) btn.hidden = false;
      if (help) help.hidden = false;
      initRanges(panel, all);

      /* Opened before the feed landed: replace the loading line. */
      if (panel.querySelector('[data-fye-picker]:not([hidden])')) paintPicker(panel);
    });
  }

  /* ---- the picker: filter state ---------------------------------------- */

  function pk(panel) {
    if (!panel.__fyePk) {
      panel.__fyePk = {
        type: 'natural',      /* Ed, 31/08/2026 — Natural opens first */
        colours: [],
        clarities: [],
        certs: [],
        ctMin: 0, ctMax: 0,
        pMin: 0, pMax: 0,
        sort: 'price-asc',
        pages: 1,
        sel: null
      };
    }
    return panel.__fyePk;
  }

  function bounds(list, get) {
    var lo = Infinity, hi = -Infinity;
    list.forEach(function (d) {
      var v = get(d);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    });
    if (lo === Infinity) { lo = 0; hi = 0; }
    return [lo, hi];
  }

  /* Two range inputs sharing one grid cell make a dual-range without a
     library. Bounds come from the stones actually returned, not from the
     ring's window, so the handles always have somewhere to go. */
  function initRanges(panel, list) {
    var st = pk(panel);
    var ct = bounds(list, function (d) { return Number(d.carat) || 0; });
    var pr = bounds(list, function (d) { return Number(d.price) || 0; });

    st.ctMin = ct[0]; st.ctMax = ct[1];
    st.pMin = pr[0]; st.pMax = pr[1];

    setRange(panel, 'ct', ct[0], ct[1], 0.01, ct[0], ct[1]);
    setRange(panel, 'price', pr[0], pr[1], 1000, pr[0], pr[1]);
    paintRangeLabels(panel);
  }

  function setRange(panel, key, min, max, step, lo, hi) {
    var wrap = panel.querySelector('[data-fye-range="' + key + '"]');
    if (!wrap) return;
    var a = wrap.querySelector('[data-fye-range-min]');
    var b = wrap.querySelector('[data-fye-range-max]');
    [a, b].forEach(function (input) {
      if (!input) return;
      input.min = min;
      input.max = max;
      input.step = step;
    });
    if (a) a.value = lo;
    if (b) b.value = hi;
  }

  function paintRangeLabels(panel) {
    var st = pk(panel);
    var ctLbl = panel.querySelector('[data-fye-ct-label]');
    var pLbl = panel.querySelector('[data-fye-price-label]');
    if (ctLbl) ctLbl.textContent = st.ctMin.toFixed(2) + '–' + st.ctMax.toFixed(2) + 'ct';
    if (pLbl) pLbl.textContent = shortMoney(st.pMin) + '–' + shortMoney(st.pMax);
  }

  function matches(panel, d) {
    var st = pk(panel);
    var isLab = /lab/i.test(String(d.origin || ''));
    if (st.type === 'natural' && isLab) return false;
    if (st.type === 'lab' && !isLab) return false;

    var colour = String(d.colour || '').toUpperCase();
    var clarity = String(d.clarity || '').toUpperCase();
    var cert = String(d.certLab || '').toUpperCase();

    if (st.colours.length && st.colours.indexOf(colour) < 0) return false;
    if (st.clarities.length && st.clarities.indexOf(clarity) < 0) return false;
    if (st.certs.length && st.certs.indexOf(cert) < 0) return false;

    var ct = Number(d.carat) || 0;
    if (ct < st.ctMin - 0.001 || ct > st.ctMax + 0.001) return false;

    var p = Number(d.price) || 0;
    if (p < st.pMin || p > st.pMax) return false;

    return true;
  }

  function rank(d, key) {
    if (key === 'colour') {
      var ci = COLOURS.indexOf(String(d.colour || '').toUpperCase());
      return ci < 0 ? COLOURS.length : ci;
    }
    if (key === 'clarity') {
      var li = CLARITIES.indexOf(String(d.clarity || '').toUpperCase());
      return li < 0 ? CLARITIES.length : li;
    }
    if (key === 'ct') return Number(d.carat) || 0;
    return Number(d.price) || 0;
  }

  /* Deterministic "varied" reveal, from live: sort the filtered set by price,
     split it into up to REVEAL_SIZE equal-width bands, then take the Nth
     deepest stone from each. Page one is therefore one stone per band — the
     whole price spread in 30 tiles rather than the 30 cheapest, which on a
     15,000-stone feed all look the same. No randomness. */
  function reveal(list, pages) {
    var byPrice = list.slice().sort(function (a, b) {
      return (Number(a.price) || 0) - (Number(b.price) || 0);
    });
    var n = byPrice.length;
    var bandCount = Math.max(1, Math.min(REVEAL_SIZE, n));
    var out = [];
    var more = false;

    for (var b = 0; b < bandCount; b++) {
      var start = Math.floor(b * n / bandCount);
      var end = Math.floor((b + 1) * n / bandCount);
      var depth = end - start;
      for (var p = 0; p < pages && p < depth; p++) out.push(byPrice[start + p]);
      if (depth > pages) more = true;
    }
    return { list: out, more: more };
  }

  function paintPicker(panel) {
    var st = pk(panel);
    var all = panel.__fyeStones || [];
    var results = panel.querySelector('[data-fye-picker-results]');
    var count = panel.querySelector('[data-fye-picker-count]');
    var moreBtn = panel.querySelector('[data-fye-picker-more]');
    var confirm = panel.querySelector('[data-fye-picker-confirm]');
    if (!results) return;

    var filtered = all.filter(function (d) { return matches(panel, d); });
    var rv = reveal(filtered, st.pages);

    var key = st.sort.split('-')[0];
    var dir = st.sort.split('-')[1] === 'desc' ? -1 : 1;
    var shown = rv.list.slice().sort(function (a, b) {
      return (rank(a, key) - rank(b, key)) * dir ||
             (Number(a.price) || 0) - (Number(b.price) || 0);
    });

    if (count) {
      count.textContent = filtered.length === 1
        ? '1 stone matches'
        : filtered.length + ' stones match';
    }

    if (!shown.length) {
      results.innerHTML =
        '<p class="pdp__stoneempty">No stones match those filters. ' +
        'Widen the carat range or drop a filter.</p>';
    } else {
      results.innerHTML = shown.map(function (d) { return cardHtml(panel, d); }).join('');
    }

    if (moreBtn) moreBtn.hidden = !rv.more;
    if (confirm) confirm.disabled = !st.sel;

    panel.querySelectorAll('[data-fye-chip]').forEach(function (chip) {
      var group = chip.getAttribute('data-fye-chip');
      var val = chip.getAttribute('data-val');
      chip.classList.toggle('is-on', st[group].indexOf(val) >= 0);
    });

    panel.querySelectorAll('[data-fye-stone-type]').forEach(function (btn) {
      var on = btn.getAttribute('data-fye-stone-type') === st.type;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }

  function cardHtml(panel, d) {
    var st = pk(panel);
    var on = st.sel && String(st.sel) === String(d.variantId);
    var isLab = /lab/i.test(String(d.origin || ''));

    return '<button type="button" class="pdp__stonecard' + (on ? ' is-on' : '') + '" ' +
      'data-fye-stone-pick="' + esc(d.variantId) + '">' +
      '<span class="pdp__stonecardmedia">' +
        (d.image ? '<img src="' + esc(d.image) + '" alt="" loading="lazy">' : '') +
      '</span>' +
      '<span class="pdp__stonecardbody">' +
        (isLab ? '<span class="pdp__stoneflag">Lab-grown</span>' : '') +
        '<span class="pdp__stonename">' + esc(stoneTitle(d)) + '</span>' +
        '<span class="pdp__stonesub">' + esc(stoneSub(d)) + '</span>' +
        '<span class="pdp__stoneprice">' + money(Number(d.price) || 0) + '</span>' +
      '</span>' +
    '</button>';
  }

  function openPicker(panel) {
    var modal = panel.querySelector('[data-fye-picker]');
    if (!modal) return;
    pk(panel).sel = null;
    modal.hidden = false;
    document.documentElement.style.overflow = 'hidden';

    /* The modal can be opened straight from the add button, before the
       feed has been asked for. An empty grid would read as "no stones". */
    if (!panel.__fyeStones) {
      var waiting = panel.querySelector('[data-fye-picker-results]');
      if (waiting) {
        waiting.innerHTML = '<p class="pdp__stoneempty">Finding diamonds that suit this setting…</p>';
      }
      ensureStones(panel);
    } else {
      paintPicker(panel);
    }
    var close = modal.querySelector('[data-fye-picker-close]');
    if (close) close.focus();
  }

  function closePicker(panel) {
    var modal = panel.querySelector('[data-fye-picker]');
    if (!modal) return;
    modal.hidden = true;
    if (!document.querySelector('[data-fye-picker]:not([hidden])')) {
      document.documentElement.style.overflow = '';
    }
    var opener = panel.querySelector('[data-fye-picker-open]');
    if (opener) opener.focus();
  }

  /* ---- what the button is allowed to do -------------------------------
     ONE place decides. Returns the first unmet requirement, so the button can
     say what is missing instead of being mysteriously dead. `open` means the
     shopper can act on it by pressing the button itself. */

  /* Non-ring pages open with nothing chosen (data-fye-pick-all, Ed
     09/10/2026): the button waits until every option has a value. */
  function pickAllNeed(form) {
    if (!form.querySelector('[data-fye-pick-all]')) return null;
    var metal = form.querySelector('[data-fye-metal-input]');
    var qual = form.querySelector('[data-fye-quality]');
    var noMetal = metal && !metal.value;
    var noQual = qual && !qual.value;
    if (noMetal && noQual) return { label: 'Choose metal and diamond quality', block: true };
    if (noMetal) return { label: 'Choose your metal', block: true };
    if (noQual) return { label: 'Choose your diamond quality', block: true };
    return null;
  }

  function requirement(form) {
    var first = pickAllNeed(form);
    if (first) return first;

    /* Metal x Size rings (signets): the size is the variant, so without it
       there is no price to charge. Ed, 09/11/2026. */
    var sizeOpt = form.querySelector('[data-fye-size-option]');
    if (sizeOpt && !sizeOpt.value) return { label: 'Choose your ring size', block: true };

    var face = form.querySelector('[data-fye-face]');
    if (face && face.getAttribute('data-kind') === 'initials') {
      var ini = face.querySelector('[data-fye-face-initials]');
      if (!ini || !ini.value.trim()) return { label: 'Enter your initials', block: true };
    }
    var centre = centreOf(form);
    var sides = sidesOf(form);

    if (centre) {
      var cm = modeOf(centre);
      /* NOT blocked: this button is how the shopper gets into the picker.
         `mode` is applied on the way in — see the submit handler. */
      if (!cm) return { label: 'Choose your centre diamond option', open: centre, mode: 'required' };
      if (cm === 'required' && !stoneOf(centre)) {
        return { label: 'Choose centre diamond', open: centre };
      }
      if (cm === 'supplied') {
        var cw = waiverOf(centre, 'centre');
        if (cw && !cw.checked) return { label: 'Accept the setting waiver', block: true };
      }
    }

    if (sides) {
      var sm = modeOf(sides);
      if (!sm) return { label: 'Choose your side diamond option', block: true };
      if (sm === 'required' && !chosenChip(sides)) {
        return { label: 'Choose a side diamond quality', block: true };
      }
      if (sm === 'supplied') {
        var sw = waiverOf(sides, 'sides');
        if (sw && !sw.checked) return { label: 'Accept the setting waiver', block: true };
      }
    }

    return null;
  }

  /* ---- render ---------------------------------------------------------- */

  /* The variant the page opened on, by the hidden id. Used ONLY while an
     option is still unanswered, which happens on one page: the redesigned
     plain ring page (fye-pdx-ring), whose size select opens empty. Until a
     size is chosen the page is priced off the opening variant, so the price,
     engraving and finish still add up; the select's own `required` stops the
     form posting. Every other page has no empty option, so never gets here. */
  function provisionalVariant(form) {
    var variants = variantsOf(form);
    var id = form.querySelector('[data-fye-variant-id]');
    if (!variants || !id) return null;
    var hasEmpty = Array.prototype.some.call(
      form.querySelectorAll('[data-fye-option]'),
      function (sel) { return !sel.value; }
    );
    if (!hasEmpty) return null;
    var match = null;
    variants.forEach(function (v) { if (String(v.id) === String(id.value)) match = v; });
    return match;
  }

  /* render() paints, then announces. `fye:priced` carries the numbers the
     paint used, so the redesigned page (PDX block, end of this file) can show
     them without a second copy of the price maths. Nothing on the old page
     listens for it. */
  function render(form) {
    var out = paintPrice(form);
    if (!out) return;
    form.__pdxPriced = out;
    var ev;
    try {
      ev = new CustomEvent('fye:priced', { bubbles: true, detail: out });
    } catch (e) {
      ev = document.createEvent('CustomEvent');
      ev.initCustomEvent('fye:priced', true, false, out);
    }
    form.dispatchEvent(ev);
  }

  function paintPrice(form) {
    var provisional = false;
    var v = chosenVariant(form);
    if (!v) {
      v = provisionalVariant(form);
      provisional = !!v;
    }
    if (!v) return null;

    var id = form.querySelector('[data-fye-variant-id]');
    if (id) id.value = v.id;

    var over = form.querySelector('[data-fye-surcharge]');
    var mul = over && !over.disabled ? 1.1 : 1;

    /* The oversize surcharge is taken on the RING LINE ONLY — every add-on
       travels as its own unflagged cart line and is not surcharged. Taking it
       on the total here would make the page disagree with the cart. */
    var base = Math.round(v.price * mul);
    var total = base + engraveFee(form) + finishFee(form) + faceFee(form) + centreAddOn(form) + sidesAddOn(form);

    /* A pick-all page keeps its "From" price until every option is chosen.
       So does a signet until its size is chosen, with the engravings added,
       since the shopper may choose those first. */
    var sizeForm = !!form.querySelector('[data-fye-size-option]');
    var holdFrom = provisional && (!!form.querySelector('[data-fye-pick-all]') || sizeForm);
    var price = form.querySelector('[data-fye-price]');
    if (price && !holdFrom) price.textContent = money(total);
    if (price && holdFrom) {
      /* Narrow the "From" to whatever has been chosen so far. */
      var picked = Array.prototype.map.call(form.querySelectorAll('[data-fye-option]'), function (o) { return o.value; });
      var low = null;
      (variantsOf(form) || []).forEach(function (x) {
        if (!x.available) return;
        var bits = String(x.title).split(' / ');
        for (var i = 0; i < picked.length; i++) { if (picked[i] && bits[i] !== picked[i]) return; }
        if (low == null || x.price < low) low = x.price;
      });
      if (low != null && sizeForm) low += engraveFee(form) + faceFee(form);
      if (low != null) price.textContent = 'From ' + money(low);
    }

    var sku = document.querySelector('[data-fye-sku]');
    if (sku && v.sku && !holdFrom) sku.textContent = v.sku;

    var need = requirement(form);
    var out = {
      variant: v,
      base: base,
      total: total,
      centre: centreAddOn(form),
      sides: sidesAddOn(form),
      engrave: engraveFee(form),
      finish: finishFee(form),
      face: faceFee(form),
      need: need,
      provisional: provisional
    };

    var atc = form.querySelector('[data-fye-atc]');
    if (!atc) return out;

    if (!atc.getAttribute('data-label-default')) {
      atc.setAttribute('data-label-default', atc.textContent.trim());
    }

    if (!v.available) {
      atc.disabled = true;
      atc.textContent = atc.getAttribute('data-label-default');
    } else if (need) {
      atc.disabled = !!need.block;
      atc.textContent = need.label;
    } else {
      atc.disabled = false;
      atc.textContent = atc.getAttribute('data-label-default');
    }
    return out;
  }

  function renderForm(el) {
    var form = el.closest ? el.closest('form') : null;
    if (form) render(form);
  }

  /* ---- events ----------------------------------------------------------- */

  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;

    /* ---- the add button, when it is not an add button ----------------
       Before a centre stone is chosen this button reads "Choose your centre
       diamond option" and its job is to open the picker.

       This is handled on CLICK rather than on submit because the browser
       validates required fields BEFORE firing submit: with an unchosen ring
       size the submit event never arrives, and the shopper gets a bubble
       about a field that is not what is missing. Cancelling the click means
       no submit, so no validation, so no wrong message.

       Any other state falls through untouched and the form validates as
       normal — a real add to bag still demands a size. */
    var atcBtn = e.target.closest('[data-fye-atc]');
    if (atcBtn) {
      var atcForm = atcBtn.closest('form');
      var atcNeed = requirement(atcForm);
      if (atcForm && atcNeed && atcNeed.open) {
        e.preventDefault();
        if (atcNeed.mode) {
          setMode(atcNeed.open, 'centre', atcNeed.mode);
          paintStone(atcNeed.open);
          render(atcForm);
        }
        openPicker(atcNeed.open);
        return;
      }
    }

    /* gallery */
    var thumb = e.target.closest('[data-fye-thumb]');
    if (thumb) {
      var gallery = thumb.closest('[data-fye-gallery]');
      if (gallery) showPanel(gallery, thumb.getAttribute('data-fye-thumb'));
      return;
    }

    /* chooser mode tiles */
    var tile = e.target.closest('[data-fye-centre-mode], [data-fye-sides-mode]');
    if (tile) {
      var isCentre = tile.hasAttribute('data-fye-centre-mode');
      var kind = isCentre ? 'centre' : 'sides';
      var panel = tile.closest('[data-fye-' + kind + ']');
      if (panel) {
        var newMode = tile.getAttribute('data-fye-' + kind + '-mode');
        setMode(panel, kind, newMode);
        if (isCentre) paintStone(panel);
        renderForm(panel);
        /* Redesigned page only (Ed, 27/09/2026): choosing "Choose a diamond"
           IS asking to see the diamonds, so the picker opens at once rather
           than waiting for a second press. Not when a stone is already
           chosen: coming back to this mode should find it, not a modal. */
        if (isCentre && newMode === 'required' && !stoneOf(panel) && panel.closest('.pdx')) {
          openPicker(panel);
        }
      }
      return;
    }

    /* side-diamond quality chips */
    var sideChip = e.target.closest('[data-fye-side-qual]');
    if (sideChip) {
      var sidesPanel = sideChip.closest('[data-fye-sides]');
      if (sidesPanel) {
        sidesPanel.querySelectorAll('[data-fye-side-qual]').forEach(function (c) {
          var on = c === sideChip;
          c.classList.toggle('is-on', on);
          c.setAttribute('aria-checked', on ? 'true' : 'false');
        });
        renderForm(sidesPanel);
      }
      return;
    }

    /* picker: open, close, filters, pick, confirm */
    var openBtn = e.target.closest('[data-fye-picker-open]');
    if (openBtn) {
      var op = openBtn.closest('[data-fye-centre]');
      if (op) openPicker(op);
      return;
    }

    var closeBtn = e.target.closest('[data-fye-picker-close]');
    if (closeBtn) {
      var cp = closeBtn.closest('[data-fye-centre]');
      if (cp) closePicker(cp);
      return;
    }

    var typeBtn = e.target.closest('[data-fye-stone-type]');
    if (typeBtn) {
      var tp = typeBtn.closest('[data-fye-centre]');
      if (tp) {
        pk(tp).type = typeBtn.getAttribute('data-fye-stone-type');
        pk(tp).pages = 1;
        paintPicker(tp);
      }
      return;
    }

    var filterChip = e.target.closest('[data-fye-chip]');
    if (filterChip) {
      var fp = filterChip.closest('[data-fye-centre]');
      if (fp) {
        var st = pk(fp);
        var group = filterChip.getAttribute('data-fye-chip');
        var val = filterChip.getAttribute('data-val');
        var at = st[group].indexOf(val);
        if (at < 0) st[group].push(val);
        else st[group].splice(at, 1);
        st.pages = 1;
        paintPicker(fp);
      }
      return;
    }

    var pick = e.target.closest('[data-fye-stone-pick]');
    if (pick) {
      var pp = pick.closest('[data-fye-centre]');
      if (pp) {
        pk(pp).sel = pick.getAttribute('data-fye-stone-pick');
        paintPicker(pp);
      }
      return;
    }

    var moreBtn = e.target.closest('[data-fye-picker-more]');
    if (moreBtn) {
      var mp = moreBtn.closest('[data-fye-centre]');
      if (mp) {
        pk(mp).pages += 1;
        paintPicker(mp);
      }
      return;
    }

    var confirmBtn = e.target.closest('[data-fye-picker-confirm]');
    if (confirmBtn) {
      var xp = confirmBtn.closest('[data-fye-centre]');
      if (xp) {
        var sel = pk(xp).sel;
        var found = (xp.__fyeStones || []).filter(function (d) {
          return String(d.variantId) === String(sel);
        })[0];
        if (found) {
          xp.setAttribute('data-stone', JSON.stringify(found));
          paintStone(xp);
          closePicker(xp);
          renderForm(xp);
        }
      }
      return;
    }

    /* engraving */
    var seg = e.target.closest('[data-fye-engrave-set]');
    if (!seg) return;

    var block = seg.closest('[data-fye-engrave]');
    if (!block) return;

    var want = seg.getAttribute('data-fye-engrave-set');
    /* "toggle" is the redesigned page's single checkbox row (fye-pdx-ring):
       it flips whatever the block currently is, then runs the same path. */
    if (want === 'toggle') want = block.getAttribute('data-on') === 'yes' ? 'no' : 'yes';
    block.setAttribute('data-on', want);

    block.querySelectorAll('[data-fye-engrave-set]').forEach(function (b) {
      var val = b.getAttribute('data-fye-engrave-set');
      var on = val === 'toggle' ? want === 'yes' : val === want;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });

    var body = block.querySelector('[data-fye-engrave-body]');
    if (body) body.hidden = want !== 'yes';

    /* Disabled fields are not posted — that is what keeps an empty Engraving
       property off the order when the answer is No. */
    block.querySelectorAll('input, select').forEach(function (field) {
      if (field.hasAttribute('data-fye-engrave-set')) return;
      field.disabled = want !== 'yes';
    });

    if (want === 'yes') {
      var text = block.querySelector('[data-fye-engrave-text]');
      if (text) text.focus();
    }

    renderForm(block);
  });

  document.addEventListener('input', function (e) {
    if (!e.target.closest) return;

    var text = e.target.closest('[data-fye-engrave-text]');
    if (text) {
      var block = text.closest('[data-fye-engrave]');
      var count = block && block.querySelector('[data-fye-engrave-count]');
      if (count) {
        count.textContent = text.value.length + '/' + (text.getAttribute('maxlength') || '');
      }
      return;
    }

    /* Dual ranges. The two handles share a track, so each pushes the other
       rather than crossing it — a min above the max would filter everything
       out and read as a broken picker. */
    var range = e.target.closest('[data-fye-range] input');
    if (range) {
      var wrap = range.closest('[data-fye-range]');
      var panel = range.closest('[data-fye-centre]');
      if (!wrap || !panel) return;

      var key = wrap.getAttribute('data-fye-range');
      var a = wrap.querySelector('[data-fye-range-min]');
      var b = wrap.querySelector('[data-fye-range-max]');
      var lo = parseFloat(a.value);
      var hi = parseFloat(b.value);

      if (lo > hi) {
        if (range === a) { lo = hi; a.value = hi; }
        else { hi = lo; b.value = lo; }
      }

      var st = pk(panel);
      if (key === 'ct') { st.ctMin = lo; st.ctMax = hi; }
      else { st.pMin = lo; st.pMax = hi; }

      st.pages = 1;
      paintRangeLabels(panel);
      paintPicker(panel);
    }
  });

  document.addEventListener('change', function (e) {
    if (!e.target.closest) return;

    var option = e.target.closest('[data-fye-option]');
    if (option) {
      renderForm(option);
      return;
    }

    var sortSel = e.target.closest('[data-fye-picker-sort]');
    if (sortSel) {
      var sp = sortSel.closest('[data-fye-centre]');
      if (sp) {
        pk(sp).sort = sortSel.value;
        paintPicker(sp);
      }
      return;
    }

    /* Ticking a waiver can unblock the button, so it has to re-render. */
    var waiver = e.target.closest('[data-fye-centre-waiver], [data-fye-sides-waiver]');
    if (waiver) renderForm(waiver);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var open = document.querySelectorAll('[data-fye-picker]:not([hidden])');
    for (var i = 0; i < open.length; i++) {
      var panel = open[i].closest('[data-fye-centre]');
      if (panel) closePicker(panel);
    }
  });

  /* ---- submit: up to five lines ----------------------------------------
     Shopify cannot post more than one line item from a product form, and every
     add-on here IS a separate line. So the submit is intercepted whenever
     there is anything to add, and everything goes in one /cart/add.js call —
     one request, so a half-added order is not possible.

     With no add-ons the form posts normally and no JS is involved. */

  function ringProps(form) {
    var props = {};
    form.querySelectorAll('[name^="properties["]').forEach(function (field) {
      if (field.disabled) return;
      if (field.type === 'checkbox' && !field.checked) return;
      if (field.type === 'file') return; /* sent by cartBody(), never as text */
      var name = field.getAttribute('name').replace(/^properties\[/, '').replace(/\]$/, '');
      if (!field.value) return;
      props[name] = field.value;
    });
    return props;
  }

  /* The cart request. JSON as always, unless an enabled file field holds a
     file (the signet artwork upload): a file cannot go in JSON, so the same
     items go as multipart, items[n][...] keys, with the file on the ring's
     line. Still one request. Tested against the live cart 12/11/2026: Shopify
     stores the file and returns its CDN URL as the property value. */
  function cartBody(form, items) {
    var files = [];
    form.querySelectorAll('input[type="file"][name^="properties["]').forEach(function (f) {
      if (!f.disabled && f.files && f.files[0]) files.push(f);
    });
    if (!files.length) {
      return {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: items })
      };
    }
    var fd = new FormData();
    items.forEach(function (it, i) {
      fd.append('items[' + i + '][id]', it.id);
      fd.append('items[' + i + '][quantity]', it.quantity);
      Object.keys(it.properties || {}).forEach(function (k) {
        fd.append('items[' + i + '][properties][' + k + ']', it.properties[k]);
      });
    });
    files.forEach(function (f) {
      var name = f.getAttribute('name').replace(/^properties\[/, '').replace(/\]$/, '');
      fd.append('items[0][properties][' + name + ']', f.files[0]);
    });
    return { method: 'POST', headers: { 'Accept': 'application/json' }, body: fd };
  }

  function addOnLines(form, ring) {
    var lines = [];
    var tag = { 'For ring': ring.title, 'Ring SKU': ring.sku || '' };

    var block = form.querySelector('[data-fye-engrave]');
    if (block && block.getAttribute('data-on') === 'yes') {
      var engVariant = (block.getAttribute('data-fee-variant') || '').trim();
      if (engVariant) lines.push({ id: parseInt(engVariant, 10), quantity: 1, properties: tag });
    }

    /* Face engraving, signets: its own line, like the inside engraving. */
    var face = form.querySelector('[data-fye-face]');
    if (face) {
      var faceVariant = (face.getAttribute('data-fee-variant') || '').trim();
      if (faceVariant) lines.push({ id: parseInt(faceVariant, 10), quantity: 1, properties: tag });
    }

    /* The finish fee. No toggle to read: Polished leaves the variant empty,
       so the line only exists once a chargeable finish is applied. */
    var finish = form.querySelector('[data-fye-finish]');
    if (finish) {
      var finVariant = (finish.getAttribute('data-fee-variant') || '').trim();
      if (finVariant) lines.push({ id: parseInt(finVariant, 10), quantity: 1, properties: tag });
    }

    var centre = centreOf(form);
    if (centre) {
      var cm = modeOf(centre);
      if (cm === 'required') {
        var stone = stoneOf(centre);
        if (stone) lines.push({ id: parseInt(stone.variantId, 10), quantity: 1, properties: tag });
      } else if (cm === 'supplied') {
        var cf = feeVariant(centre);
        if (cf) lines.push({ id: parseInt(cf, 10), quantity: 1, properties: tag });
      }
    }

    var sides = sidesOf(form);
    if (sides) {
      var sm = modeOf(sides);
      if (sm === 'required') {
        var chip = chosenChip(sides);
        if (chip) {
          lines.push({
            id: parseInt(chip.getAttribute('data-fye-side-variant'), 10),
            quantity: 1,
            properties: tag
          });
        }
      } else if (sm === 'supplied') {
        var sf = feeVariant(sides);
        if (sf) lines.push({ id: parseInt(sf, 10), quantity: 1, properties: tag });
      }
    }

    return lines.filter(function (l) { return l.id; });
  }

  /* ---- read the buy box, for the wishlist ------------------------------
     The heart saves what the shopper has chosen, which only exists in this
     DOM at this moment. Rather than a second reading of the buy box (header:
     the moment two things compute a configuration, they disagree), the
     wishlist block at the end of this file calls the same three functions
     add-to-cart already uses. */
  window.FYE = window.FYE || {};

  /* fye-finish.js is a separate file, loaded on plain ring pages only, and it
     changes the finish AFTER this file's click handler has run. This is how
     it asks for the price to be painted again. Same door the wishlist uses,
     rather than a second copy of render(). */
  window.FYE.refresh = function (el) { renderForm(el); };

  window.FYE.buyBox = function (form) {
    var v = chosenVariant(form);
    if (!v) return null;
    return { variant: v, props: ringProps(form), lines: addOnLines(form, v) };
  };

  /* ---- read and re-apply a whole configuration -------------------------
     For the wishlist, and for a link a shopper sends to their partner. The
     page currently reads nothing from the URL at all — not even ?variant= —
     so a shared ring opens blank no matter how it was configured.

     Everything here goes through the SAME functions a click would: setMode,
     paintStone, render, and for the engraving and the side chips an actual
     dispatched click, so their existing handlers do the work. Re-implementing
     those side effects here is how the two would drift apart. */

  function optionSelects(form) {
    return Array.prototype.slice.call(form.querySelectorAll('[data-fye-option]'));
  }

  window.FYE.readConfig = function (form) {
    var centre = centreOf(form);
    var sides = sidesOf(form);
    var eng = form.querySelector('[data-fye-engrave]');

    var fields = {};
    if (eng) {
      eng.querySelectorAll('[name^="properties["]').forEach(function (f) {
        if (!f.disabled && f.value) fields[f.getAttribute('name')] = f.value;
      });
    }

    var chip = chosenChip(sides);
    var cw = waiverOf(centre, 'centre');
    var sw = waiverOf(sides, 'sides');

    return {
      options: optionSelects(form).map(function (s) { return s.value; }),
      centre: centre ? { mode: modeOf(centre), stone: stoneOf(centre) } : null,
      sides: sides
        ? { mode: modeOf(sides), chip: chip ? chip.getAttribute('data-fye-side-variant') : '' }
        : null,
      engrave: eng ? { on: eng.getAttribute('data-on') || 'no', fields: fields } : null,
      /* Plain rings only, and only once fye-finish.js has loaded. Absent on
         every other page, which applyConfig below treats as nothing to do. */
      finish: window.FYE.finishState ? window.FYE.finishState.read() : null,
      waiver: { centre: !!(cw && cw.checked), sides: !!(sw && sw.checked) }
    };
  };

  window.FYE.applyConfig = function (form, cfg) {
    if (!form || !cfg) return;

    /* Variant first: everything else prices against it. */
    if (cfg.options) {
      optionSelects(form).forEach(function (sel, i) {
        if (cfg.options[i] != null) sel.value = cfg.options[i];
      });
    }

    var centre = centreOf(form);
    if (centre && cfg.centre) {
      if (cfg.centre.stone) centre.setAttribute('data-stone', JSON.stringify(cfg.centre.stone));
      if (cfg.centre.mode) setMode(centre, 'centre', cfg.centre.mode);
      paintStone(centre);
    }

    var sides = sidesOf(form);
    if (sides && cfg.sides) {
      if (cfg.sides.mode) setMode(sides, 'sides', cfg.sides.mode);
      if (cfg.sides.chip) {
        var chip = sides.querySelector('[data-fye-side-variant="' + cfg.sides.chip + '"]');
        /* A click, not a class toggle: the chip's handler also prices it. */
        if (chip) chip.click();
      }
    }

    var eng = form.querySelector('[data-fye-engrave]');
    if (eng && cfg.engrave) {
      var seg = eng.querySelector('[data-fye-engrave-set="' + cfg.engrave.on + '"]');
      /* The redesigned page has one toggle, not a Yes and a No: click it only
         when it would move the block to the saved state. */
      var tog = eng.querySelector('[data-fye-engrave-set="toggle"]');
      if (!seg && tog && (eng.getAttribute('data-on') || 'no') !== cfg.engrave.on) seg = tog;
      if (seg) seg.click();
      Object.keys(cfg.engrave.fields || {}).forEach(function (name) {
        var f = eng.querySelector('[name="' + name + '"]');
        if (f) f.value = cfg.engrave.fields[name];
      });
    }

    if (cfg.finish && window.FYE.finishState) window.FYE.finishState.apply(cfg.finish);

    if (cfg.waiver) {
      var cw2 = waiverOf(centre, 'centre');
      var sw2 = waiverOf(sides, 'sides');
      if (cw2 && !cw2.disabled) cw2.checked = !!cfg.waiver.centre;
      if (sw2 && !sw2.disabled) sw2.checked = !!cfg.waiver.sides;
    }

    render(form);
  };

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form.querySelector || !form.querySelector('[data-fye-variants]')) return;

    var v = chosenVariant(form);
    if (!v) return;

    /* A missing requirement never reaches the cart. requirement() decides;
       pressing the button when a stone is outstanding opens the picker
       instead, because that is the thing the shopper needs to do next. */
    var need = requirement(form);
    if (need) {
      e.preventDefault();
      if (need.open) {
        /* Opening the picker IS choosing the we-supply-the-stone route, so
           the mode is set on the way in rather than asked for twice.
           setMode also starts the feed load. */
        if (need.mode) {
          setMode(need.open, 'centre', need.mode);
          paintStone(need.open);
          render(form);
        }
        openPicker(need.open);
      }
      return;
    }

    var extras = addOnLines(form, v);
    if (!extras.length) return; /* plain post — no JS needed */

    e.preventDefault();

    var atc = form.querySelector('[data-fye-atc]');
    if (atc) atc.disabled = true;

    var items = [{ id: v.id, quantity: 1, properties: ringProps(form) }].concat(extras);

    fetch('/cart/add.js', cartBody(form, items))
      .then(function (res) { return res.ok ? res.json() : Promise.reject(res); })
      .then(function () { window.location.href = '/cart'; })
      .catch(function () {
        /* Put the button back and let them try again, rather than leaving a
           dead control. The plain form post is still there as a fallback. */
        if (atc) atc.disabled = false;
      });
  });

  /* ---- first paint -----------------------------------------------------
     The buy box renders from Liquid with nothing selected, so the only thing
     needed on load is the button's state: a page with a chooser must not open
     showing "Add to bag" when the order is incomplete. */

  function boot() {
    document.querySelectorAll('form [data-fye-variants]').forEach(function (island) {
      var form = island.closest('form');
      if (!form) return;
      /* Only reached if a page opens with "Choose a diamond" already chosen
         (none does since 27/09/2026): the stone count and the picker button
         then need the feed straight away, as if the tile had been tapped. */
      var centre = centreOf(form);
      if (centre && modeOf(centre) === 'required') ensureStones(centre);
      render(form);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
  document.addEventListener('shopify:section:load', boot);
})();


/* ============================================================================
   OVERSIZE SURCHARGE — 31/08/2026
   Eternity, diamond and gem-set rings only.

   On these, ring size is a line-item property with no price of its own, so a
   size above the threshold sets `_size_surcharge: "Yes"` and the Oversize Ring
   Surcharge cart-transform function adds 10% at checkout.

   NOT on plain wedding rings: there the price ladder is already in the
   variants, and flagging them too would charge twice. Ed, 31/08/2026. The flag
   only exists on pages that render fye-buybox-eternity, so this is inert
   elsewhere by construction rather than by a check.

   ── HOW SIZES COMPARE ──────────────────────────────────────────────────────

   UK ring sizes run A, A.5, B … Z, Z+1, Z+1.5 … Z+9.5, which no string or
   numeric comparison gets right on its own: "Z+1" < "Z" alphabetically, and
   "A.5" is not a number. So each size is converted to a position on that
   sequence and the positions are compared.

   Anything at or past Z is beyond the plain alphabet, so it scores above every
   letter automatically.
   ========================================================================== */
(function oversizeSurcharge() {
  var LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  /* A -> 0, A.5 -> 0.5, Z -> 25, Z+1 -> 26, Z+1.5 -> 26.5 */
  function position(size) {
    if (!size) return -1;
    var s = String(size).trim().toUpperCase();

    var plus = s.match(/^Z\+([\d.]+)$/);
    if (plus) return 25 + parseFloat(plus[1]);

    var letter = s.match(/^([A-Z])(\.5)?$/);
    if (!letter) return -1;

    return LETTERS.indexOf(letter[1]) + (letter[2] ? 0.5 : 0);
  }

  document.addEventListener('change', function (e) {
    var select = e.target.closest ? e.target.closest('[data-fye-size]') : null;
    if (!select) return;

    var form = select.closest('form');
    if (!form) return;

    var over = position(select.value) > position(select.getAttribute('data-threshold'));

    /* Disabled fields are not posted, so an ordinary size carries no flag. */
    var flag = form.querySelector('[data-fye-surcharge]');
    if (flag) flag.disabled = !over;

    var note = form.querySelector('[data-fye-surcharge-note]');
    if (note) note.hidden = !over;

    var opt = form.querySelector('[data-fye-option]');
    if (opt) opt.dispatchEvent(new Event('change', { bubbles: true }));
  });
})();



/* ============================================================================
   METAL AND GOLD COLOUR — 31/08/2026, second pass
   Eternity, diamond and gem-set rings.

   REPLACES the "GOLD COLOUR" block above, which made every colour tile a link
   carrying ?gold= and reloaded the page on each change. Live's product-block
   does it without any of that: the state lives in JS, the variant is resolved
   from metal x quality, and nothing navigates. This copies that.

   ── THE MODEL, from live's product-block.js ───────────────────────────────

     data-fye-gold="Yellow"     sets the PROPERTY. Does not touch the variant
                                — UNLESS the current metal is not a gold, in
                                which case the metal moves to the preferred
                                carat (live's W785 behaviour).
     data-fye-metal="Platinum"  sets the METAL. On a non-gold the carat row
                                hides and the colour property is disabled.
     data-fye-metal="14k Gold"  same, within the golds; colour and quality
                                both survive.

   ── QUALITY FALLBACK ──────────────────────────────────────────────────────

   live's selectMetal(): if the chosen metal is not made at the current
   quality, move to a quality it IS made at, rather than leaving the buy box
   pointing at a variant that does not exist. Same here.

   ── HOW IT REACHES THE PRICE ──────────────────────────────────────────────

   The hidden metal input is a [data-fye-option], so the existing variant
   matcher already reads it. After changing it this dispatches a bubbling
   `change` from that input, which is exactly what the matcher listens for —
   so price, SKU, availability and the hidden variant id all update through
   the one code path rather than a second copy of it.
   ========================================================================== */
(function metalSelect() {
  function variants(form) {
    var island = form.querySelector('[data-fye-variants]');
    if (!island) return [];
    try {
      return JSON.parse(island.textContent);
    } catch (e) {
      return [];
    }
  }

  /* Variant titles are "Metal / Quality". */
  function partsOf(v) {
    var bits = String(v.title).split(' / ');
    return { metal: bits[0], quality: bits[1] };
  }

  function isGold(metal) {
    return /gold/i.test(metal || '');
  }

  function apply(root, metal, gold) {
    var form = root.closest('form');
    if (!form) return;

    var metalInput = form.querySelector('[data-fye-metal-input]');
    var quality = form.querySelector('[data-fye-quality]');
    if (!metalInput) return;

    /* Quality fallback — do not strand the buy box on a variant that is not
       made. Live's selectMetal does the same. */
    if (quality && quality.value) {
      var all = variants(form);
      var made = all.some(function (v) {
        var pt = partsOf(v);
        return pt.metal === metal && pt.quality === quality.value && v.available;
      });

      if (!made) {
        var alt = null;
        all.forEach(function (v) {
          if (alt) return;
          var pt = partsOf(v);
          if (pt.metal === metal && v.available) alt = pt.quality;
        });
        if (alt) quality.value = alt;
      }
    }

    /* Signets: if the chosen size is not made in this metal (one platinum
       size is missing on FSR1 16x13), clear it rather than strand the page on
       a variant that does not exist. */
    var sizeOpt = form.querySelector('[data-fye-size-option]');
    if (sizeOpt && sizeOpt.value) {
      var sized = variants(form).some(function (v) {
        return v.title === metal + ' / ' + sizeOpt.value && v.available;
      });
      if (!sized) sizeOpt.value = '';
    }

    metalInput.value = metal;

    var label = form.querySelector('[data-fye-metal-label]') ||
                document.querySelector('[data-fye-metal-label]');
    if (label) {
      var shown = prettyMetal(metal);
      label.textContent = isGold(metal) && gold ? gold + ' ' + shown : shown;
    }

    /* Carat row and the colour property only mean anything on a gold. */
    var karatRow = document.querySelector('[data-fye-karatrow]');
    if (karatRow) karatRow.hidden = !isGold(metal);

    var goldInput = form.querySelector('[data-fye-gold-input]');
    if (goldInput) {
      goldInput.disabled = !isGold(metal);
      if (gold) goldInput.value = gold;
    }

    /* Highlights. */
    document.querySelectorAll('[data-fye-metal]').forEach(function (b) {
      b.classList.toggle('is-current', b.getAttribute('data-fye-metal') === metal);
    });
    document.querySelectorAll('[data-fye-gold]').forEach(function (b) {
      var on = isGold(metal) && b.getAttribute('data-fye-gold') === (goldInput ? goldInput.value : '');
      b.classList.toggle('is-current', on);
    });

    /* One code path for the price: let the existing matcher do it. */
    metalInput.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /* The option value is spelled "14k Gold"; the UK trade writes "14ct Gold",
     and every other surface in this theme already does. Label only — the
     value posted to Shopify is never touched. Ed, 10/09/2026. */
  function prettyMetal(v) {
    return String(v || '').replace(/(\d+)\s*k(?=\b|\s)/i, '$1ct');
  }

  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;

    var goldBtn = e.target.closest('[data-fye-gold]');
    if (goldBtn) {
      var wrap = goldBtn.closest('[data-fye-metals]');
      var form = goldBtn.closest('form');
      var metalInput = form && form.querySelector('[data-fye-metal-input]');
      if (!metalInput) return;

      var metal = metalInput.value;
      /* Pick-all page, nothing chosen yet: choose the colour only and show
         the carat row, leaving the carat (the actual option) to the shopper. */
      if (!metal && form.querySelector('[data-fye-pick-all]')) {
        var gIn = form.querySelector('[data-fye-gold-input]');
        var colour = goldBtn.getAttribute('data-fye-gold');
        if (gIn) { gIn.value = colour; gIn.disabled = false; }
        var kRow = document.querySelector('[data-fye-karatrow]');
        if (kRow) kRow.hidden = false;
        document.querySelectorAll('[data-fye-gold]').forEach(function (b) {
          b.classList.toggle('is-current', b === goldBtn);
        });
        document.querySelectorAll('[data-fye-metal-label]').forEach(function (l) {
          l.textContent = colour + ' Gold';
        });
        if (window.FYE && window.FYE.refresh) window.FYE.refresh(goldBtn);
        return;
      }
      /* Coming from platinum or palladium, land on the preferred carat. */
      if (!isGold(metal) && wrap) metal = wrap.getAttribute('data-preferred-karat') || metal;

      apply(goldBtn, metal, goldBtn.getAttribute('data-fye-gold'));
      return;
    }

    var metalBtn = e.target.closest('[data-fye-metal]');
    if (metalBtn) {
      var f = metalBtn.closest('form');
      var gi = f && f.querySelector('[data-fye-gold-input]');
      apply(metalBtn, metalBtn.getAttribute('data-fye-metal'), gi ? gi.value : '');
    }
  });
})();


/* ============================================================================
   THE GALLERY FOLLOWS THE METAL COLOUR - W341, 11/09/2026
   ----------------------------------------------------------------------------
   Clicking Yellow, White or Rose shows that colour's photograph; Platinum and
   Palladium show the base one. Only where the photograph exists, which on most
   of the catalogue it does not yet.

   THIS BEHAVIOUR DID NOT EXIST BEFORE TODAY. W341 was raised believing a
   handler was failing to fire. Nothing in this file, or in the two product
   snippets, ever read a colour swatch and touched the gallery: metalSelect
   above changes the variant, the price, the label and the highlight, and stops
   there. Said plainly so that nobody spends another session hunting a bug in
   code that was never written.

   ── WHY ALT TEXT AND NOT THE FILENAME ─────────────────────────────────────
   The colour photographs were attached to ~990 rings by W339, which began with
   YG- / RG- / WG- filename prefixes and DROPPED THEM PARTWAY THROUGH. ENG22937
   and HET1107 carry the prefix; TRL23668 AQD and FET13376, uploaded
   11/09/2026, are plain <CODE>_<uuid>.jpg. A filename rule passes every test
   written today and fails silently on the newer half of the catalogue, which
   is precisely the failure mode the W339 brief warned about.

   The alt text is consistent on every product checked:

       "<product title> in Yellow Gold"   "... in Rose Gold"   "... in White Gold"

   and the base image carries no colour suffix. The base alt is NOT reliably
   the product title: on ENG20698 SMT it is "ENG20698 SMT — product video". So
   ONLY THE SUFFIX IS MATCHED, case-insensitively. Matching the title plus a
   suffix would fail on exactly those products.

   ── WHY NOT VARIANTS ──────────────────────────────────────────────────────
   Colour is presentational. The Shopify option is Metal (Platinum / 18k / 14k
   / 9k Gold / Palladium) and the price is identical across the colours, so a
   colour variant would triple the gold variants on ~2,700 products purely to
   hang a picture on them. Ed ruled that out. Front end only.

   ── WHY IT CLICKS THE THUMBNAIL ───────────────────────────────────────────
   The same reasoning as the change event metalSelect dispatches above. The
   gallery already has one code path for "show panel N", and it also moves the
   thumbnail highlight and starts the 360 viewer. Clicking the thumbnail runs
   that path rather than keeping a second copy of it here, showPanel() being
   private to productPage(). A colour photograph means at least two media, and
   the thumbnail strip renders whenever media.size > 1, so the button is always
   there when a target panel exists.

   NO MATCH MEANS NO CHANGE. A ring the image job has not reached must behave
   exactly as it does today: no switch, no blank stage, no console noise.
   ========================================================================== */
(function galleryMetalColour() {

  /* data-fye-gallery is also the past-pieces grid, which has no panels. */
  function stage() {
    var all = document.querySelectorAll('[data-fye-gallery]');
    for (var i = 0; i < all.length; i++) {
      if (all[i].querySelector('[data-fye-panel]')) return all[i];
    }
    return null;
  }

  /* 'yellow' | 'rose' | 'white', or '' for an image with no colour suffix. */
  function colourOfAlt(alt) {
    var m = /\bin\s+(yellow|rose|white)\s+gold\s*$/i.exec(String(alt || ''));
    return m ? m[1].toLowerCase() : '';
  }

  /* The swatch is labelled from the gold_colours setting, today "Yellow" but
     "Yellow Gold" if it is ever spelled out. Both reduce to 'yellow'. */
  function colourOfSwatch(name) {
    return String(name || '').trim().toLowerCase().replace(/\s*gold\s*$/, '');
  }

  function show(colour) {
    var gallery = stage();
    if (!gallery) return;

    var panels = gallery.querySelectorAll('[data-fye-panel]');
    var target = null;
    var photographed = false;

    for (var i = 0; i < panels.length; i++) {
      var img = panels[i].querySelector('img');
      if (!img) continue;                              /* the 360 panel */
      var c = colourOfAlt(img.getAttribute('alt'));
      if (c) photographed = true;
      if (!target && c === colour) target = panels[i];
    }

    /* Not reached by the image job, or reached but not in this colour. */
    if (!photographed || !target) return;
    if (target.classList.contains('is-on')) return;

    var thumb = gallery.querySelector(
      '[data-fye-thumb="' + target.getAttribute('data-fye-panel') + '"]'
    );
    if (thumb) thumb.click();
  }

  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;

    var gold = e.target.closest('[data-fye-gold]');
    if (gold) {
      show(colourOfSwatch(gold.getAttribute('data-fye-gold')));
      return;
    }

    /* Platinum and palladium are colour swatches and go to the base image.
       The CARAT TILES carry the same attribute and must NOT move the gallery,
       18ct rose being still rose, so the swatch row is required explicitly. */
    var metal = e.target.closest('[data-fye-metal]');
    if (metal && metal.closest('[data-fye-metals]')) show('');
  });
})();


/* ============================================================================
   CART — 01/09/2026
   ----------------------------------------------------------------------------
   Two behaviours, both cart-page only, both no-ops everywhere else.

   1. REMOVING PART OF A RING REMOVES THE SET. A configured ring is up to five
      cart lines and they are only a ring together: a setting that reaches
      checkout with no centre stone is an order we cannot fulfil, and a stone
      with no setting is worse. main-cart puts every line key of the set on
      each of its Remove links; this asks once, then takes them all.

   2. THE CENTRE-FEE RECONCILER. When a customer supplies their own centre
      diamond we sell no stone, we charge to set one, and Shopify cannot
      attach a fee to an existing line — so the fee is its own line and the
      two can drift apart in a basket left overnight.

      Ed, 01/09/2026: correct it QUIETLY and IN PLACE, and ADD THE FEE BACK if
      it was deleted while the ring stayed. Live only ever corrected a fee
      line that was still there, so deleting it bought free setting.

   ── ONE FEE LINE PER RING, NOT ONE LINE WITH A QUANTITY ───────────────────

   Live keeps a single fee line and counts it up. v3 tags every companion with
   its ring's SKU (addOnLines above), so a fee line belongs to a ring the same
   way a stone does — which is what lets main-cart show it inside the right
   group. Same variant, different "Ring SKU", so Shopify keeps them separate.

   ── NO RELOAD ─────────────────────────────────────────────────────────────

   Both paths re-render through Shopify's Section Rendering API and swap the
   section in place. A location.reload() (live's approach) throws away scroll
   position and flashes the whole page to correct one line.
   ========================================================================== */
(function cartPage() {
  if (window.location.pathname.indexOf('/cart') !== 0) return;

  var SUPPLIED = [
    "Customer's own diamond",
    'Supplied by you (setting fee applies)'
  ];

  function root() { return document.querySelector('[data-fye-cart]'); }

  /* The section id Shopify knows this by, read off its own wrapper rather
     than hardcoded — the key in templates/cart.json is free to change. */
  function sectionId() {
    var el = root();
    var wrap = el && el.closest('.shopify-section');
    return wrap && wrap.id ? wrap.id.replace(/^shopify-section-/, '') : null;
  }

  function swap(data) {
    var id = sectionId();
    var html = data && data.sections && id ? data.sections[id] : null;
    var wrap = root() && root().closest('.shopify-section');
    if (!html || !wrap) { window.location.reload(); return; }
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var fresh = doc.getElementById(wrap.id) || doc.querySelector('.shopify-section');
    if (!fresh) { window.location.reload(); return; }
    wrap.innerHTML = fresh.innerHTML;
  }

  function post(url, body) {
    var id = sectionId();
    if (id) body.sections = id;
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) { return r.ok ? r.json() : Promise.reject(r); });
  }

  /* ---- 1. remove the whole set -------------------------------------- */

  document.addEventListener('click', function (e) {
    var link = e.target.closest && e.target.closest('[data-fye-cart-remove-set]');
    if (!link) return;

    var keys = (link.getAttribute('data-fye-cart-remove-set') || '')
      .split(',')
      .filter(Boolean);

    /* A set of one is just a line. Let the plain href do its job. */
    if (keys.length < 2) return;

    e.preventDefault();

    var ok = window.confirm(
      'This ring is made up of ' + keys.length + ' items — the setting and the ' +
      'stones chosen with it. Removing one removes them all, so your order ' +
      'cannot end up with a setting and no stones. Remove them?'
    );
    if (!ok) return;

    var updates = {};
    keys.forEach(function (k) { updates[k] = 0; });

    post('/cart/update.js', { updates: updates })
      .then(swap)
      .catch(function () { window.location.href = link.getAttribute('href'); });
  });

  /* ---- 2. the centre-fee reconciler ---------------------------------- */

  function suppliesOwnStone(item) {
    var v = (item.properties || {})['Centre Diamond'];
    return !!v && SUPPLIED.indexOf(v) >= 0;
  }

  function reconcile() {
    var el = root();
    if (!el) return;

    var fee = (el.getAttribute('data-fee-variant') || '').trim();
    if (!fee) return; /* switched off in the theme editor */

    var linkKey = el.getAttribute('data-link-key') || 'Ring SKU';

    fetch('/cart.js', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (cart) {
        var items = cart.items || [];

        /* Rings that need a fee, by SKU. */
        var need = {};
        items.forEach(function (it) {
          if (suppliesOwnStone(it) && it.sku) need[it.sku] = it.product_title;
        });

        /* Fee lines we already hold, by the ring they name. */
        var held = {};
        var strays = [];
        items.forEach(function (it) {
          if (String(it.variant_id) !== String(fee)) return;
          var owner = (it.properties || {})[linkKey];
          if (owner && need[owner]) held[owner] = it;
          else strays.push(it);
        });

        /* A fee line naming no ring, or a ring that has gone. Both are the
           customer paying to set a stone nobody is setting. */
        var updates = {};
        strays.forEach(function (it) { updates[it.key] = 0; });
        Object.keys(held).forEach(function (sku) {
          if (held[sku].quantity !== 1) updates[held[sku].key] = 1;
        });

        /* A ring whose fee line was deleted. Live left these alone, which
           meant free setting. */
        var adds = [];
        Object.keys(need).forEach(function (sku) {
          if (held[sku]) return;
          var props = { 'For ring': need[sku] };
          props[linkKey] = sku;
          adds.push({ id: parseInt(fee, 10), quantity: 1, properties: props });
        });

        if (!Object.keys(updates).length && !adds.length) return;

        var step = Object.keys(updates).length
          ? post('/cart/update.js', { updates: updates })
          : Promise.resolve(null);

        step
          .then(function (res) {
            return adds.length ? post('/cart/add.js', { items: adds }) : res;
          })
          .then(swap)
          .catch(function () { /* leave the basket as the shopper left it */ });
      })
      .catch(function () {});
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', reconcile);
  } else {
    reconcile();
  }
})();



/* ============================================================================
   WISHLIST — 01/09/2026
   ----------------------------------------------------------------------------
   Ed, 01/09/2026: the heart saves the WHOLE CONFIGURATION, the list lives on
   the device, and it exists so partners can send each other rings.

   STORED: what identifies the ring — handle, variant id, the line-item
   properties, and the companion lines exactly as add-to-cart would post them.
   That is what makes "move to basket" one call rather than a reconstruction.

   NOT STORED: price and availability, read live when the list renders. A ring
   saved in March and opened in September must not quote March's price; metal
   moves, and a stale figure in a list shared with a partner is a promise we
   did not make. Title and image are kept only as a fallback for a product
   since unpublished — the live read wins whenever it succeeds.

   IDENTITY is handle + a hash of variant, properties and companion lines, not
   the bare product id live uses. The same setting with two different centre
   stones is two different rings and must save as two entries.

   DEVICE ONLY, one localStorage key, no migration from T4S's 't4s_wis_cp' —
   Ed chose to start clean. Sharing is by URL; that half lives in the wishlist
   page's own script.
   ========================================================================== */
(function wishlist() {
  var KEY = 'fye_wishlist_v1';
  var EVENT = 'fye:wishlist';

  window.FYE = window.FYE || {};

  function read() {
    try {
      var raw = window.localStorage.getItem(KEY);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) {
      /* Private mode, a full quota, someone else's malformed value. An
         unusable wishlist must not take the page down with it. */
      return [];
    }
  }

  function write(list) {
    try { window.localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {}
    document.dispatchEvent(new CustomEvent(EVENT, { detail: { count: list.length } }));
  }

  /* Short, stable, order-independent digest. Not security — just enough that
     two different stones cannot collide. */
  function digest(obj) {
    var keys = Object.keys(obj || {}).sort();
    var s = keys.map(function (k) { return k + '=' + obj[k]; }).join('|');
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  function identify(item) {
    var parts = { v: item.variant };
    Object.keys(item.props || {}).forEach(function (k) { parts['p:' + k] = item.props[k]; });
    (item.lines || []).forEach(function (l, i) { parts['l:' + i] = l.id + 'x' + l.quantity; });
    return item.handle + ':' + digest(parts);
  }

  var store = {
    all: read,
    count: function () { return read().length; },
    has: function (id) { return read().some(function (it) { return it.id === id; }); },
    add: function (item) {
      var list = read();
      if (list.some(function (it) { return it.id === item.id; })) return list;
      /* Newest first: a wishlist is a shortlist, and the thing just saved is
         the thing being thought about. */
      list.unshift(item);
      write(list);
      return list;
    },
    remove: function (id) {
      var list = read().filter(function (it) { return it.id !== id; });
      write(list);
      return list;
    },
    note: function (id, text) {
      var list = read();
      list.forEach(function (it) { if (it.id === id) it.note = text; });
      write(list);
      return list;
    },
    replace: function (list) { write(Array.isArray(list) ? list : []); return read(); },
    identify: identify
  };

  window.FYE.wishlist = store;

  function fromCard(btn) {
    return {
      handle: btn.getAttribute('data-wish-handle'),
      variant: btn.getAttribute('data-wish-variant'),
      title: btn.getAttribute('data-wish-title') || '',
      image: btn.getAttribute('data-wish-image') || '',
      props: {}, lines: [], note: '', added: Date.now()
    };
  }

  function fromForm(btn) {
    /* The gallery heart lives outside the buy-box form, so closest() finds
       nothing. A product page has exactly one buy box, so falling back to it
       is unambiguous — and without this the overlay heart would look correct
       and do nothing at all. */
    var form = btn.closest('form');
    if (!form) {
      var island = document.querySelector('form [data-fye-variants]');
      form = island ? island.closest('form') : null;
    }
    var box = form && window.FYE.buyBox ? window.FYE.buyBox(form) : null;
    if (!box) return null;

    /* Scoped deliberately. A bare scope.querySelector('img') on a page with
       no product wrapper walks the whole document and finds the header logo,
       which would then be saved as the ring's picture. Better no image than
       the wrong one — the wishlist page fetches the real one anyway, and only
       falls back to this for a product that has since been unpublished. */
    var scope = form.closest('[data-fye-product]') || document;
    var titleEl = scope.querySelector('[data-fye-product-title]') ||
                  document.querySelector('.pdp__title') ||
                  document.querySelector('h1');
    var imgEl = scope.querySelector('[data-fye-stage] img') ||
                document.querySelector('.pdp__media img, .pdp__stage img, .pdp__gallery img');

    return {
      handle: (form.getAttribute('data-fye-handle') ||
               window.location.pathname.split('/products/')[1] || '').split('?')[0],
      variant: String(box.variant.id),
      title: titleEl ? titleEl.textContent.trim() : '',
      image: imgEl ? imgEl.getAttribute('src') : '',
      props: box.props || {},
      lines: box.lines || [],
      /* The choosers in full, including the stone's own JSON. props and lines
         are enough to BUY the ring again; only this is enough to SHOW it
         configured on the product page. */
      cfg: window.FYE.readConfig ? window.FYE.readConfig(form) : null,
      note: '', added: Date.now()
    };
  }

  function paint(btn, on) {
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.classList.toggle('is-on', !!on);
  }

  function counts(n) {
    document.querySelectorAll('[data-fye-wish-count]').forEach(function (el) {
      el.textContent = n ? String(n) : '';
      el.hidden = !n;
    });
  }

  function paintAll() {
    var list = read();
    var ids = {};
    list.forEach(function (it) { ids[it.id] = true; });

    document.querySelectorAll('[data-fye-wish="card"]').forEach(function (btn) {
      var probe = fromCard(btn);
      probe.id = identify(probe);
      paint(btn, ids[probe.id]);
    });

    /* A form heart cannot be painted from markup — it depends on the current
       configuration — so it is repainted whenever the buy box changes. */
    document.querySelectorAll('[data-fye-wish="form"]').forEach(function (btn) {
      var item = fromForm(btn);
      paint(btn, item && ids[identify(item)]);
    });

    counts(list.length);
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-fye-wish]');
    if (!btn) return;
    e.preventDefault();

    var ctx = btn.getAttribute('data-fye-wish');
    var item = ctx === 'form' ? fromForm(btn) : fromCard(btn);

    /* No variant chosen yet. Nothing to save, and nothing to say — the buy
       box is already telling them what is outstanding. */
    if (!item || !item.handle) return;

    item.id = identify(item);
    if (store.has(item.id)) {
      store.remove(item.id);
    } else {
      store.add(item);
      /* W442: counted as a shop event; see ENGAGEMENT TRACKING below. */
      if (window.FYE && window.FYE.track) {
        var wf = null;
        if (ctx === 'form') {
          wf = btn.closest('form');
          if (!wf) {
            var isl = document.querySelector('form [data-fye-variants]');
            wf = isl ? isl.closest('form') : null;
          }
        }
        var priced = wf && wf.__pdxPriced;
        window.FYE.track('fye_wishlist_add', {
          handle: item.handle,
          variant_id: item.variant,
          title: item.title,
          price: priced && priced.total ? (priced.total / 100).toFixed(2) : '',
          context: ctx === 'form' ? 'product page' : 'product card'
        });
      }
    }
    paintAll();
  });

  /* A changed buy box means the form heart now refers to a different ring, so
     its saved state has to be re-read. */
  document.addEventListener('change', function (e) {
    if (e.target.closest && e.target.closest('form [data-fye-variants]')) paintAll();
  });

  document.addEventListener(EVENT, function (e) { counts(e.detail.count); });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', paintAll);
  } else {
    paintAll();
  }
  document.addEventListener('shopify:section:load', paintAll);
})();



/* ============================================================================
   CONFIGURED LINKS — 01/09/2026
   ----------------------------------------------------------------------------
   ?fyec= carries a whole buy box: metal, quality, centre stone, side pair,
   engraving, waivers. Written by the wishlist when it links to a product, so a
   ring shared with a partner opens as the sender left it rather than as a bare
   product page.

   Before this, NOTHING on a product page read the URL — not even ?variant= —
   so every shared configuration was lost on arrival.

   The payload is trusted only as far as it goes: applyConfig sets controls
   that exist and ignores anything else, prices are recomputed by render(), and
   the add-to-cart requirement check still runs. A tampered link cannot produce
   a cheap ring, only a confused-looking one.
   ========================================================================== */
(function configuredLink() {
  var param;
  try {
    param = new URLSearchParams(window.location.search).get('fyec');
  } catch (e) {
    return;
  }
  if (!param) return;

  var cfg;
  try {
    var b64 = param.replace(/-/g, '+').replace(/_/g, '/');
    cfg = JSON.parse(decodeURIComponent(escape(window.atob(b64))));
  } catch (e) {
    return; /* a mangled link is just a normal product page */
  }

  function apply() {
    var island = document.querySelector('form [data-fye-variants]');
    var form = island ? island.closest('form') : null;
    if (!form || !window.FYE || !window.FYE.applyConfig) return;
    window.FYE.applyConfig(form, cfg);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', apply);
  } else {
    apply();
  }
})();


/* ============================================================================
   PAST PIECES GALLERY — appended 01/09/2026
   sections/past-pieces-gallery.liquid

   Four jobs: masonry layout, one media carousel per card, category filters
   with live counts, and load more.

   MASONRY. The grid's CSS default is an even three-column grid, which is what
   a visitor without JavaScript sees and is perfectly readable. This adds
   .is-masonry, which switches the rows to 1px tracks, and then gives each
   card a grid-row span matching its measured height. Cards keep their natural
   heights and stagger, and — unlike CSS columns, which balance by height —
   they still fill left to right in DOM order, which is what "newest first"
   requires.

   Everything is delegated from document, so a section re-render in the theme
   editor needs no re-binding.
   ========================================================================== */
(function () {
  function grids(scope) {
    return Array.prototype.slice.call(
      (scope || document).querySelectorAll('[data-fye-gallery-grid]')
    );
  }

  function gutter(grid) {
    var g = parseFloat(getComputedStyle(grid).columnGap);
    return isNaN(g) ? 32 : g;
  }

  function layout(grid) {
    if (!grid.classList.contains('is-masonry')) return;
    var g = gutter(grid);
    grid.querySelectorAll('.ppg__card').forEach(function (card) {
      card.style.gridRowEnd = '';
      if (card.classList.contains('is-capped') || card.style.display === 'none') return;
      var h = card.getBoundingClientRect().height;
      if (h > 0) card.style.gridRowEnd = 'span ' + Math.ceil(h + g);
    });
  }

  function relayoutAll() {
    grids().forEach(layout);
  }

  // Counts are filled in from the DOM rather than Liquid, so they cannot
  // disagree with what is actually on the page.
  function tally(root) {
    var grid = root.querySelector('[data-fye-gallery-grid]');
    if (!grid) return;
    var total = grid.querySelectorAll('[data-cat]').length;
    root.querySelectorAll('[data-fye-gallery-filter]').forEach(function (btn) {
      var f = btn.getAttribute('data-fye-gallery-filter');
      var n = f === 'all'
        ? total
        : grid.querySelectorAll('[data-cat="' + f + '"]').length;
      var slot = btn.querySelector('[data-fye-gallery-tally]');
      if (slot) slot.textContent = n;
    });
  }

  function uncap(root) {
    root.querySelectorAll('.ppg__card.is-capped').forEach(function (card) {
      card.classList.remove('is-capped');
    });
    var wrap = root.querySelector('[data-fye-gallery-more-wrap]');
    if (wrap) wrap.style.display = 'none';
  }

  function filter(root, value) {
    var grid = root.querySelector('[data-fye-gallery-grid]');
    if (!grid) return;
    // Reveal the capped cards first, or a filtered count would be a promise
    // the grid does not keep.
    uncap(root);
    root.querySelectorAll('[data-fye-gallery-filter]').forEach(function (btn) {
      btn.classList.toggle('is-on', btn.getAttribute('data-fye-gallery-filter') === value);
    });
    grid.querySelectorAll('[data-cat]').forEach(function (card) {
      var show = value === 'all' || card.getAttribute('data-cat') === value;
      card.style.display = show ? '' : 'none';
    });
    layout(grid);
  }

  function step(car, dir) {
    var track = car.querySelector('[data-fye-car-track]');
    if (!track) return;
    var n = track.children.length;
    if (n < 2) return;
    var i = (parseInt(car.getAttribute('data-fye-car-i') || '0', 10) + dir + n) % n;
    car.setAttribute('data-fye-car-i', i);
    track.style.transform = 'translateX(' + (-100 * i) + '%)';
    var count = car.querySelector('[data-fye-car-count]');
    if (count) count.textContent = (i + 1) + ' / ' + n;
    var card = car.parentElement;
    if (card) {
      card.querySelectorAll('.ppg__dash').forEach(function (dash, j) {
        dash.classList.toggle('is-on', j === i);
      });
    }
    // A video on a slide that has scrolled away keeps playing otherwise.
    track.querySelectorAll('video').forEach(function (v) { v.pause(); });
  }

  document.addEventListener('click', function (e) {
    if (!e.target || !e.target.closest) return;

    var prev = e.target.closest('[data-fye-car-prev]');
    if (prev) {
      step(prev.closest('[data-fye-car]'), -1);
      return;
    }
    var next = e.target.closest('[data-fye-car-next]');
    if (next) {
      step(next.closest('[data-fye-car]'), 1);
      return;
    }
    var btn = e.target.closest('[data-fye-gallery-filter]');
    if (btn) {
      filter(btn.closest('[data-fye-gallery]'), btn.getAttribute('data-fye-gallery-filter'));
      return;
    }
    var more = e.target.closest('[data-fye-gallery-more]');
    if (more) {
      var root = more.closest('[data-fye-gallery]');
      uncap(root);
      layout(root.querySelector('[data-fye-gallery-grid]'));
    }
  });

  /* Touch swipe. Horizontal drags only, so vertical page scrolling is
     untouched, and never when the drag starts on a video — those controls need
     the gesture. Passive listeners: preventDefault is never called. */
  var sx = 0, sy = 0, swiping = null;
  document.addEventListener('touchstart', function (e) {
    swiping = null;
    if (e.touches.length !== 1 || !e.target || !e.target.closest) return;
    if (e.target.closest('video')) return;
    var car = e.target.closest('[data-fye-car]');
    if (!car) return;
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
    swiping = car;
  }, { passive: true });

  document.addEventListener('touchend', function (e) {
    if (!swiping) return;
    var car = swiping;
    swiping = null;
    var dx = e.changedTouches[0].clientX - sx;
    var dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy)) return; // a scroll
    step(car, dx < 0 ? 1 : -1);
  }, { passive: true });

  function init(scope) {
    grids(scope).forEach(function (grid) {
      if (grid.getAttribute('data-fye-ready')) return;
      grid.setAttribute('data-fye-ready', '1');
      grid.classList.add('is-masonry');

      var root = grid.closest('[data-fye-gallery]');
      if (root) tally(root);
      layout(grid);

      // Images and videos arrive after first paint and change card heights.
      grid.querySelectorAll('img').forEach(function (im) {
        if (!im.complete) {
          im.addEventListener('load', function () { layout(grid); }, { once: true });
        }
      });
      if (window.ResizeObserver) {
        var ro = new ResizeObserver(function () {
          window.requestAnimationFrame(function () { layout(grid); });
        });
        grid.querySelectorAll('.ppg__card').forEach(function (c) { ro.observe(c); });
      }
    });
  }

  var t;
  window.addEventListener('resize', function () {
    clearTimeout(t);
    t = setTimeout(relayoutAll, 120);
  });

  init();
  document.addEventListener('shopify:section:load', function (e) { init(e.target); });
})();


/* ============================================================================
   POPUPS — appended 01/09/2026
   sections/fye-popups.liquid

   Any element with data-fye-popup="<key>" opens the <dialog> carrying
   data-fye-popup-panel="<key>". Klaviyo is gone; the form inside is Shopify's
   own contact form.

   <dialog> + showModal() is the one deliberate exception to the theme's
   data-fye-drawer pattern: it brings a focus trap, an inert background and
   Escape with it, all of which a modal over a form needs and none of which the
   drawer pattern has. Drawers are unchanged.
   ========================================================================== */
(function () {
  function panel(key) {
    if (!key) return null;
    return document.querySelector('[data-fye-popup-panel="' + key.replace(/"/g, '') + '"]');
  }

  function open(el) {
    if (!el) return;
    if (typeof el.showModal === 'function') {
      if (!el.open) el.showModal();
    } else {
      // No <dialog> support: fall back to a plain open attribute so the
      // content is at least reachable rather than invisible.
      el.setAttribute('open', '');
    }
    var first = el.querySelector('input:not([type="hidden"]), select, textarea, button, a[href]');
    if (first) {
      try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); }
    }
  }

  function close(el) {
    if (!el) return;
    if (typeof el.close === 'function' && el.open) {
      el.close();
    } else {
      el.removeAttribute('open');
    }
  }

  document.addEventListener('click', function (e) {
    if (!e.target || !e.target.closest) return;

    var trigger = e.target.closest('[data-fye-popup]');
    if (trigger) {
      var el = panel(trigger.getAttribute('data-fye-popup'));
      if (el) {
        // Only swallow the click when there is really a popup to show, so a
        // trigger whose key has drifted still behaves like whatever it is
        // (usually a link) instead of doing nothing at all.
        e.preventDefault();
        open(el);
      }
      return;
    }

    /* LINK HOOK, 25/09/2026 (the Contact us rollout, W417). A URL setting in
       the customiser cannot carry a data attribute, so a link whose href ends
       in #popup-<key> opens that popup too. Twenty-odd buttons use
       /pages/contact-us#popup-contact: the popup when JS runs, the contact
       page when it does not. Same rule as above: no popup, no swallow. */
    var hashLink = e.target.closest('a[href*="#popup-"]');
    if (hashLink) {
      var hm = /#popup-([A-Za-z0-9_-]+)$/.exec(hashLink.getAttribute('href') || '');
      var hp = hm ? panel(hm[1]) : null;
      if (hp) {
        e.preventDefault();
        open(hp);
        return;
      }
    }

    if (e.target.closest('[data-fye-popup-close]')) {
      close(e.target.closest('dialog'));
      return;
    }

    // Backdrop: a click that lands on the dialog element itself is outside the
    // panel, because .pop__in covers the whole of the inside.
    if (e.target.matches && e.target.matches('dialog[data-fye-popup-panel]')) {
      close(e.target);
    }
  });

  /* The enquiry email's whole readability depends on this.

     Shopify's notification email does not surface custom contact[...] fields
     in any useful way, so on 01/09/2026 a submission arrived with no
     indication which of seven popups had sent it. The message body IS always
     shown, so the body is composed here from everything that matters.

     Liquid has already put a usable fallback in the hidden field — the popup's
     own name — which is what a visitor with JavaScript off sends. This only
     ever adds to that. */
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || !form.closest) return;

    var pop = form.closest('[data-fye-popup-panel]');
    if (!pop) return;

    var body = form.querySelector('[data-fye-popup-body]');
    if (!body) return;

    var lines = [];

    var label = pop.getAttribute('data-fye-popup-label');
    if (label) lines.push(label);

    /* Named fields, in document order. Added 03/09/2026 for the ring sizer,
       whose postal address has to arrive in the body because custom
       contact[...] fields do not show usefully in the notification email.
       Any form opts a field in with data-fye-popup-line="Label"; empty
       fields are skipped, so the block only prints what was typed. */
    var lined = form.querySelectorAll('[data-fye-popup-line]');
    if (lined.length) {
      var block = [];
      Array.prototype.forEach.call(lined, function (f) {
        var v = (f.value || '').trim();
        if (v) block.push(f.getAttribute('data-fye-popup-line') + ': ' + v);
      });
      if (block.length) {
        lines.push('');
        lines = lines.concat(block);
      }
    }

    var msg = form.querySelector('[data-fye-popup-message]');
    if (msg && msg.value && msg.value.trim()) {
      lines.push('');
      lines.push(msg.value.trim());
    }

    var journey = form.querySelector('[data-fye-popup-journey]');
    if (journey && journey.value) {
      lines.push('');
      lines.push('Where they are in their journey: ' + journey.value);
    }

    var consent = form.querySelector('[data-fye-popup-consent]');
    if (consent) {
      if (!journey || !journey.value) lines.push('');
      lines.push('Happy to be emailed: ' + (consent.checked ? 'Yes' : 'No'));
    }

    /* Where they were when they asked. On a guide popup this is the useful
       part — the same popup opens from the blog, the ring pages and the
       guides index, and the answer changes what you say back. The title
       reads better than the path; both go in, because a title can be
       ambiguous across near-identical pages and a path never is. */
    lines.push('');
    lines.push('Sent from: ' + document.title + ' (' + window.location.pathname + ')');

    body.value = lines.join('\n');

    /* Shopify's redirect carries no popup key, so the answer is kept here for
       the next page load. sessionStorage rather than a query parameter: the
       parameter would survive sharing and reopen a stranger's "thank you". */
    try {
      sessionStorage.setItem('fye_popup_sent', pop.getAttribute('data-fye-popup-panel') || '');
    } catch (err) {}
  });

  /* Reopen the popup that was just submitted, so the visitor lands on its
     success panel and its download rather than on the page they started from
     with no acknowledgement at all. */
  function reopenAfterSend() {
    var key = null;
    try { key = sessionStorage.getItem('fye_popup_sent'); } catch (err) {}
    try { sessionStorage.removeItem('fye_popup_sent'); } catch (err) {}

    // ?fyep= is honoured as a fallback: older links and manual tests use it.
    if (!key) {
      var match = /[?&]fyep=([^&#]+)/.exec(window.location.search);
      if (match) key = decodeURIComponent(match[1]);
    }
    if (!key) return;

    var el = panel(key);
    if (!el) return;

    /* Only reopen when this popup is ACTUALLY showing its success panel.
       Without this test a stale key reopens an empty form in the visitor's
       face, which is exactly the bug this patch exists to fix. */
    /* 25/09/2026: a send Shopify REFUSED also reopens, on its error. Before
       this the page reloaded with the message inside a closed dialog and the
       visitor had no idea the enquiry had not gone. */
    var err = el.querySelector('[data-fye-popup-error]');
    if (!el.querySelector('[data-fye-popup-done]') && !err) return;

    open(el);
    var land = err || el.querySelector('[data-fye-popup-done]');
    if (land) {
      try { land.focus({ preventScroll: true }); } catch (e) { land.focus(); }
    }
  }

  /* Arriving on any URL ending #popup-<key> (an email, an ad, the contact
     page reached with JS off and then on) opens that popup once. A success
     reopen above takes precedence. */
  function openFromHash() {
    var m = /^#popup-([A-Za-z0-9_-]+)$/.exec(window.location.hash || '');
    if (!m) return;
    var el = panel(m[1]);
    if (el && !el.open) open(el);
  }

  function onReady() {
    reopenAfterSend();
    openFromHash();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onReady);
  } else {
    onReady();
  }
})();


/* ============================================================================
   SMOKE TEST LOADER — appended 02/09/2026

   Pulls in assets/fye-debug.js, which defines window.fyeSmoke(), but ONLY when
   asked for:

     ...?fyedebug=1        loads it, and remembers for the rest of the session
     ...?fyedebug=0        forgets it

   Real visitors never download it. The flag is kept in sessionStorage so a
   whole flow can be clicked through without re-adding the parameter, and dies
   with the tab.

   Deliberately not in theme.liquid: Liquid cannot read query parameters, so
   gating there would mean loading it for everyone or only in the theme editor.
   ========================================================================== */
(function () {
  var KEY = 'fye_debug';
  var on = false;

  try {
    var m = /[?&]fyedebug=([^&#]*)/.exec(location.search);
    if (m) {
      on = m[1] !== '0' && m[1] !== 'false';
      if (on) sessionStorage.setItem(KEY, '1');
      else sessionStorage.removeItem(KEY);
    } else {
      on = sessionStorage.getItem(KEY) === '1';
    }
  } catch (err) {
    on = /[?&]fyedebug=1/.test(location.search);
  }

  /* The gate now lives inline in layout/theme.liquid, where it cannot go
     stale — see the comment there. This block stays only so an old cached
     copy of THIS file does not load a second one. */
  if (window.__fyeDebugGate) return;
  if (!on || window.fyeSmoke) return;

  var el = document.createElement('script');

  /* Resolved from this script's own src so it works on the CDN without Liquid
     having to write the URL in — but the inherited ?v= MUST be stripped and
     replaced. It is fye-ui.js's version hash, not fye-debug.js's: editing the
     debug file alone leaves the URL identical and the browser serves its
     cached copy forever. That cost two runs of confusion on 02/09/2026, where
     sharpened checks appeared to have no effect at all.

     A per-load buster is right here: this asset is only ever fetched when
     someone has explicitly asked for it, so it should never be cached. */
  var mine = document.querySelector('script[src*="fye-ui.js"]');
  var base = mine
    ? mine.src.split('?')[0].replace(/fye-ui\.js$/, 'fye-debug.js')
    : '/assets/fye-debug.js';
  el.src = base + '?fyedebug=' + Date.now();
  el.onerror = function () {
    console.warn('fyeSmoke: assets/fye-debug.js did not load — is it in the theme?');
  };
  document.head.appendChild(el);
})();


/* ============================================================================
   GUIDE DOWNLOAD PAGE — appended 02/09/2026
   sections/guide-download.liquid

   Sends the browser to the PDF after a delay, once per session per guide, and
   reports the download to gtag/fbq if either is present. Ported from live's
   inline script; the numbers and the sessionStorage key semantics are
   unchanged.

   WHY THE GUARDS: a bfcache restore (back button) or a backgrounded tab both
   fire timers, and without the checks someone returning to this page gets a
   second unexpected download. Live worked that out and it is kept.
   ========================================================================== */
(function () {
  var el = document.querySelector('[data-fye-guide-dl]');
  if (!el) return;

  var pdf = el.getAttribute('data-pdf');
  if (!pdf) return;
  var name = el.getAttribute('data-name') || 'guide';
  var delay = parseInt(el.getAttribute('data-delay') || '1200', 10);
  var key = 'fye_guide_' + name;

  function track(method) {
    try {
      if (typeof gtag === 'function') {
        gtag('event', 'guide_download', { guide_name: name, guide_url: pdf, method: method });
      }
      if (typeof fbq === 'function') {
        fbq('trackCustom', 'GuideDownload', { guide_name: name, method: method });
      }
    } catch (err) {}
  }

  var btn = el.querySelector('[data-fye-guide-btn]');
  if (btn) {
    btn.addEventListener('click', function () { track('manual'); });
  }

  var restored = false;
  window.addEventListener('pageshow', function (e) { if (e.persisted) restored = true; });

  var already = false;
  try { already = sessionStorage.getItem(key) === '1'; } catch (err) {}
  if (already) return;

  window.setTimeout(function () {
    if (restored || document.visibilityState !== 'visible') return;
    try { sessionStorage.setItem(key, '1'); } catch (err) {}
    track('automatic');
    window.location.href = pdf;
  }, delay);
})();

/* ============================================================================
   RING FINDER — sections/fye-ring-finder.liquid, page.find-your-ring.
   Added 03/09/2026, results made inline the same day.

   One step at a time. Every answer becomes a native Shopify filter param;
   "I'm flexible" (empty value) adds nothing. When the last question is
   answered the matching rings are fetched from the collection itself —
   /collections/<handle>?<filters>&view=fye-finder, which is
   templates/collection.fye-finder.liquid under layout none — so the filtering
   is Shopify's own and the shopper never has to press a button to see stock.

   A param beginning fye_ is NOT sent to the collection (nothing can filter on
   it); it travels with the enquiry instead.

   Returns early when the section is absent, so this costs nothing on every
   other page. All clicks are delegated from document (conventions §6).
   ========================================================================== */
(function () {
  'use strict';
  var root = document.querySelector('[data-fye-finder]');
  if (!root) return;
  // The enquiry has just posted and the section is showing its confirmation
  // instead of the stage. Nothing to drive.
  if (root.querySelector('[data-fye-finder-posted]')) return;

  var NS = 'filter.p.m.filters.';
  var state = { journey: null, route: null, url: '', label: '', answers: [] };
  var req = 0;

  function all(sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
  function one(sel) { return root.querySelector(sel); }
  function panel(name) { return one('[data-fye-finder-panel="' + name + '"]'); }
  // The fork block for a journey, if it has one. A journey without one runs
  // its steps in plain block order.
  function forkFor(key) {
    if (!key) return null;
    return all('[data-fye-finder-fork]').filter(function (fk) {
      return (fk.getAttribute('data-fye-finder-journey') || '').trim() === key;
    })[0] || null;
  }

  // Ordered clusters. The metal leads every route (Ed, 05/09/2026) and the
  // carat stays pinned behind it — it is conditional on a gold, so asked later
  // it refers back to a choice made several questions ago and makes the step
  // total change at the end of the journey instead of immediately.
  var CLUSTERS = {
    metal:   ['fye_metal', 'metal_colour', 'fye_carat', 'carat'],
    setting: ['ring_style', 'shoulder_style', 'setting', 'eternity_style'],
    stone:   ['stone_type', 'stone_shape', 'centre_weight']
  };

  // Which cluster a step belongs to, and its position within it. A param that
  // is in no cluster sorts last in block order — a question in an odd place is
  // a far better failure than a question that vanishes.
  function clusterRank(param, order) {
    for (var c = 0; c < order.length; c++) {
      var i = CLUSTERS[order[c]].indexOf(param);
      if (i > -1) return c * 100 + i;
    }
    return 9999;
  }

  function mySteps() {
    var mine = all('[data-fye-finder-step]').filter(function (s) {
      return (s.getAttribute('data-fye-finder-journey') || '').trim() === state.journey;
    });
    if (!state.route) return mine;

    // The route decides which of setting/stone is asked first; the metal is
    // ahead of both either way.
    // The routes differ in a way that follows from what each one says. Choosing
    // "start with the stone" and then being asked about metal first breaks the
    // promise the route just made, so on that route the metal goes last. On the
    // setting route it leads, per Ed's earlier note — the alternative there was
    // metal at step six. (Ed, 05/09/2026.)
    var order = state.route === 'stone'
      ? ['stone', 'setting', 'metal']
      : ['metal', 'setting', 'stone'];

    // Stable: equal ranks keep their block order, so an unclustered step and a
    // reordered one never swap unpredictably between renders.
    return mine
      .map(function (s, i) {
        return { s: s, i: i, r: clusterRank((s.getAttribute('data-fye-finder-param') || '').trim(), order) };
      })
      .sort(function (a, b) { return a.r - b.r || a.i - b.i; })
      .map(function (x) { return x.s; });
  }

  // A step may declare that it is only worth asking given an earlier answer:
  // the carat of a gold is a question, the carat of a platinum ring is not.
  // Returns null when the step is unconditional, true/false otherwise.
  function condition(s) {
    var p = (s.getAttribute('data-fye-finder-when-param') || '').trim();
    var v = (s.getAttribute('data-fye-finder-when-value') || '').trim();
    if (!p || !v) return null;
    var asked = false;
    var met = false;
    state.answers.forEach(function (a) {
      if (a.param !== p) return;
      asked = true;
      // CONTAINS, not equals: one value ("Gold") covers yellow, white and
      // rose without listing them, and 'I'm flexible' carries no value and
      // therefore never satisfies a condition.
      if ((a.value || '').toLowerCase().indexOf(v.toLowerCase()) > -1) met = true;
    });
    return asked ? met : false;
  }

  // The steps actually to be asked, in order.
  function steps() {
    return mySteps().filter(function (s) { return condition(s) !== false; });
  }

  // The progress total. A conditional step whose dependency has not been
  // answered yet is counted optimistically, so the total can only fall as a
  // journey proceeds, never rise. A total that grows mid-journey reads as a
  // moving target; finishing one step early does not.
  function total() {
    var answered = {};
    state.answers.forEach(function (a) { if (a.param) answered[a.param] = true; });
    return mySteps().filter(function (s) {
      var p = (s.getAttribute('data-fye-finder-when-param') || '').trim();
      if (!p) return true;
      if (!answered[p]) return true;            // not yet decided — assume asked
      return condition(s) === true;
    }).length;
  }

  // One answer -> zero or more "key=value" strings, already encoded.
  function encode(param, value) {
    if (!value) return [];
    var out = [];
    if (value.indexOf('=') > -1) {
      value.split('&').forEach(function (pair) {
        var i = pair.indexOf('=');
        out.push(NS + pair.slice(0, i).trim() + '=' + encodeURIComponent(pair.slice(i + 1).trim()));
      });
      return out;
    }
    if (!param || param.indexOf('fye_') === 0) return out;
    if (value.indexOf('..') > -1) {
      var r = value.split('..');
      if (r[0]) out.push(NS + param + '.gte=' + encodeURIComponent(r[0]));
      if (r[1]) out.push(NS + param + '.lte=' + encodeURIComponent(r[1]));
      return out;
    }
    return [NS + param + '=' + encodeURIComponent(value)];
  }

  function chosen() {
    return state.answers.filter(function (a) { return a.value; });
  }

  function say(n, shown) {
    if (n === 0) return 'No exact match in stock';
    if (n === 1) return 'One design matches';
    if (shown < n) return n + ' designs match, showing the first ' + shown;
    return n + ' designs match';
  }

  // Nothing matched: drop the rings column and swap the bespoke column onto
  // its own heading. Both strings are in the HTML already, so this is a
  // visibility change rather than a rewrite — the copy stays editable in the
  // theme editor.
  var METALS = ["Platinum", "Yellow Gold", "White Gold", "Rose Gold", "Palladium"];

  // The metal the shopper chose, or null. Read off the answers rather than a
  // step id: the metal step filters on plain rings (metal_colour) and is a
  // preference elsewhere (fye_metal), so the param name is not dependable.
  function chosenMetal() {
    var hit = null;
    chosen().forEach(function (a) {
      METALS.forEach(function (m) {
        if ((a.label || '').toLowerCase() === m.toLowerCase()) hit = m;
      });
    });
    return hit;
  }

  // Ed, 05/09/2026: show the ring in the metal they asked for where a shot
  // exists. The fragment emits one data-img-<metal> per shot it holds; a ring
  // photographed only in platinum simply has none, and keeps its own image.
  function preferMetal(wrap) {
    var metal = chosenMetal();
    if (!metal) return;
    var slug = metal.toLowerCase().replace(/\s+/g, '-');
    Array.prototype.slice.call(wrap.querySelectorAll('[data-img-' + slug + ']')).forEach(function (card) {
      var img = card.querySelector('img');
      if (!img) return;
      var src = card.getAttribute('data-img-' + slug);
      if (!src || img.getAttribute('src') === src) return;
      img.setAttribute('src', src);
      // The alt described the platinum shot; say which metal is shown now.
      var t = card.querySelector('.rfd-card__title');
      img.setAttribute('alt', (t ? t.textContent.trim() : '') + ' in ' + metal);
    });
  }

  function setEmpty(on) {
    var p = panel('results');
    if (!p) return;
    if (on) p.setAttribute('data-fye-finder-empty', '');
    else p.removeAttribute('data-fye-finder-empty');
    all('[data-fye-finder-ctitle]').forEach(function (el) {
      var forEmpty = el.getAttribute('data-fye-finder-ctitle') === 'none';
      el.hidden = forEmpty !== on;
    });
    if (on) {
      // The heading that had focus is now hidden; move it to the one on screen.
      var h = one('[data-fye-finder-ctitle="none"].rfd__q');
      if (h) h.focus({ preventScroll: true });
    }
  }

  function results() {
    var parts = [];
    state.answers.forEach(function (a) { parts = parts.concat(encode(a.param, a.value)); });
    var query = parts.join('&');
    var collUrl = state.url + (query ? '?' + query : '');
    var link = one('[data-fye-finder-results]');
    var grid = one('[data-fye-finder-grid]');
    var count = one('[data-fye-finder-count]');
    var chips = one('[data-fye-finder-chips]');
    var field = one('[data-fye-finder-answers-field]');

    var picked = chosen();
    if (chips) {
      chips.textContent = picked.length
        ? picked.map(function (a) { return a.label; }).join('  \u00b7  ')
        : 'You kept every option open, so this is the whole collection.';
    }
    if (field) {
      field.value = state.label + ' — ' + (state.answers.length
        ? state.answers.map(function (a) { return a.q + ': ' + a.label; }).join('; ')
        : 'no answers given');
    }
    link.setAttribute('href', collUrl);
    link.hidden = true;

    count.textContent = 'Finding rings\u2026';
    grid.setAttribute('aria-busy', 'true');
    setEmpty(false);
    var mine = ++req;

    fetch(state.url + '?' + (query ? query + '&' : '') + 'view=fye-finder', {
      headers: { 'X-Requested-With': 'fetch' }
    })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(function (html) {
        if (mine !== req) return;
        var box = document.createElement('div');
        box.innerHTML = html;
        var wrap = box.querySelector('[data-count]');
        var n = wrap ? parseInt(wrap.getAttribute('data-count'), 10) : 0;
        var shown = wrap ? parseInt(wrap.getAttribute('data-shown'), 10) : 0;
        grid.textContent = '';
        if (wrap) grid.appendChild(wrap);
        if (wrap) preferMetal(wrap);
        grid.removeAttribute('aria-busy');
        count.textContent = say(n, shown);
        link.hidden = n === 0;
        setEmpty(n === 0);
      })
      .catch(function () {
        if (mine !== req) return;
        grid.textContent = '';
        grid.removeAttribute('aria-busy');
        count.textContent = 'We could not load the rings just now.';
        link.hidden = false;
        setEmpty(false);
      });
  }

  function render() {
    all('[data-fye-finder-panel], [data-fye-finder-step], [data-fye-finder-fork]').forEach(function (p) { p.hidden = true; });
    var prog = one('[data-fye-finder-progress]');
    var back = one('[data-fye-finder-back]');
    var bar = one('[data-fye-finder-bar]');
    var show;
    // The row is empty on the journeys screen; showing it there just holds
    // 56px open above the first question.
    if (bar) bar.hidden = !state.journey;

    if (!state.journey) {
      show = panel('journeys');
      prog.hidden = true;
      back.hidden = true;
    } else if (forkFor(state.journey) && !state.route) {
      // A ROUTE, not a step: it adds no question and applies no filter, so
      // it carries no progress line and is not counted in the step total.
      show = forkFor(state.journey);
      prog.hidden = true;
      back.hidden = false;
    } else {
      var list = steps();
      var i = state.answers.length;
      back.hidden = false;
      if (!list.length) {
        console.warn('[fye finder] no step blocks match journey key "' + state.journey +
          '". Check each step block\'s Journey key against the journey block\'s Key.');
      }
      // A condition can only be evaluated once its dependency has been
      // answered, so it must point at an EARLIER step. Warn rather than
      // silently skipping a step that can never be reached.
      if (i === 0) {
        var order = mySteps();
        order.forEach(function (s, n) {
          var p = (s.getAttribute('data-fye-finder-when-param') || '').trim();
          if (!p) return;
          var at = -1;
          order.forEach(function (o, m) {
            if ((o.getAttribute('data-fye-finder-param') || '').trim() === p) at = m;
          });
          if (at === -1) {
            console.warn('[fye finder] a step depends on "' + p + '", which no step in this journey asks. It will never be shown.');
          } else if (at > n) {
            console.warn('[fye finder] a step depends on "' + p + '", which is asked LATER in this journey. Move it earlier or the step will never be shown.');
          }
        });
      }
      if (i < list.length) {
        show = list[i];
        prog.textContent = state.label + ' \u00b7 Step ' + (i + 1) + ' of ' + Math.max(total(), list.length);
        prog.hidden = false;
      } else {
        show = panel('results');
        prog.textContent = state.label;
        prog.hidden = false;
        results();
      }
    }
    show.hidden = false;
    paintFinishColour(show);
    var q = show.querySelector('[data-fye-finder-question]');
    if (q) q.focus({ preventScroll: true });
    var top = root.getBoundingClientRect().top;
    if (top < 0) window.scrollBy({ top: top - 24, behavior: 'smooth' });
  }

  /* Hockley Mint photograph every finish in yellow, rose and white, so the
     tiles can show the metal the shopper actually chose rather than a stand-in.

     Done here, as the step is shown, because that is the first moment the metal
     answer is known — and re-done every time, so going back to change the metal
     repaints the finishes instead of leaving them on the old colour.

     Only the three colours exist. White gold, platinum, palladium and "I'm
     flexible" all take the neutral set, which is the white photography. */
  function finishColourKey() {
    var metal = '';

    state.answers.forEach(function (a) {
      if ((a.param || '') === 'metal_colour') metal = (a.value || '').toLowerCase();
    });

    if (metal.indexOf('yellow') > -1) return 'yellow';
    if (metal.indexOf('rose') > -1) return 'rose';
    return 'neutral';
  }

  function paintFinishColour(step) {
    if (!step || !step.querySelectorAll) return;

    var want = finishColourKey();

    /* slice.call, matching all() above: this file does not lean on
       NodeList.forEach anywhere. */
    Array.prototype.slice
      .call(step.querySelectorAll('[data-fye-finish-neutral]'))
      .forEach(function (img) {
        var neutral = img.getAttribute('data-fye-finish-neutral');
        var src = img.getAttribute('data-fye-finish-' + want) || neutral;

        /* A colour that has not been supplied yet falls back to the neutral
           photograph rather than showing a broken-image glyph. Liquid derives
           the -yellow and -rose names from the neutral one, so it cannot know
           whether the file exists; only the browser finds out. The error
           handler on the live-from-stock fill does not cover these, because
           these are rendered by Liquid.

           Bound once. Guarded against the neutral itself 404ing, which would
           otherwise loop. */
        if (!img.dataset.fyeFinishFallback) {
          img.dataset.fyeFinishFallback = '1';
          img.addEventListener('error', function () {
            if (neutral && img.getAttribute('src') !== neutral) {
              img.setAttribute('src', neutral);
            } else {
              img.remove();
            }
          });
        }

        /* Only touch it when it actually changes: reassigning the same src
           makes some browsers re-decode, which flickers a tile that was
           already right. */
        if (src && img.getAttribute('src') !== src) img.setAttribute('src', src);
      });
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!(t instanceof Element) || !root.contains(t)) return;

    var j = t.closest('a[data-fye-finder-journey]');
    if (j) {
      e.preventDefault();
      state = {
        route: null,
        journey: (j.getAttribute('data-fye-finder-journey') || '').trim(),
        url: j.getAttribute('data-fye-finder-collection') || j.getAttribute('href'),
        label: j.getAttribute('data-fye-finder-label') || j.textContent.trim(),
        answers: []
      };
      render();
      return;
    }

    // Fork buttons carry a route rather than an option, so they never reach
    // the answer handler below and are never recorded as an answer.
    var r = t.closest('[data-fye-finder-route]');
    if (r) {
      state.route = (r.getAttribute('data-fye-finder-route') || '').trim();
      render();
      return;
    }

    /* "Something else" on a step held back in two parts. Handled BEFORE the
       option branch and returning early, because it is not an answer: it
       un-hides tiles that were always in the markup. Nothing is pushed to
       state.answers, so the step count, the back button and the filter the
       step contributes are all untouched — and there is no re-render, so the
       openers do not flicker. */
    var more = t.closest('[data-fye-finder-reveal]');
    if (more) {
      var mstep = more.closest('[data-fye-finder-step]');
      if (mstep) {
        mstep.setAttribute('data-fye-finder-revealed', 'true');
        more.setAttribute('aria-expanded', 'true');
        /* Send focus to the first tile revealed, or a keyboard user is left
           on a button that has just been hidden. */
        var first = mstep.querySelector('[data-fye-finder-extra]');
        if (first && first.focus) first.focus();
      }
      return;
    }

    var o = t.closest('[data-fye-finder-option]');
    if (o) {
      var step = o.closest('[data-fye-finder-step]');
      var q = step.querySelector('[data-fye-finder-question]');
      state.answers.push({
        q: q ? q.textContent.trim() : '',
        label: o.getAttribute('data-fye-finder-label') || o.textContent.trim(),
        param: step.getAttribute('data-fye-finder-param') || '',
        value: o.getAttribute('data-fye-finder-value') || ''
      });
      render();
      return;
    }

    if (t.closest('[data-fye-finder-back]')) {
      // Three levels: an answer, then the route, then the journey. Someone
      // who picks "start with the stone" and thinks better of it should get
      // back to that choice, not be thrown out to the journey tiles.
      if (state.answers.length) state.answers.pop();
      else if (state.route) state.route = null;
      else state.journey = null;
      render();
      return;
    }

    if (t.closest('[data-fye-finder-restart]')) {
      state = { journey: null, route: null, url: '', label: '', answers: [] };
      render();
    }
  });
})();


/* ============================================================================
   OPTION PHOTOGRAPHS — 04/09/2026
   ----------------------------------------------------------------------------
   Each tile on a photographed step shows a real ring matching the answers so
   far, so choosing Halo makes every cut tile a halo (Ed: "wherever possible,
   subsequent choices reflect previous choices"). Hand-picking cannot reach
   that — seven styles by ten cuts is seventy photographs before shoulders are
   considered — so they are fetched.

   DELIBERATELY SELF-CONTAINED. The first version of this lived inside the
   finder's closure and called helpers I believed were there; the first line
   threw and no photograph ever appeared. This module reaches for nothing
   private:

     · the collection comes from data-fye-finder-collection on the journey the
       shopper clicked;
     · the answers so far come from watching clicks on the option tiles;
     · a step being shown is detected by watching its hidden attribute.

   So it cannot break the finder. If any assumption here is wrong the only
   consequence is tiles without photographs.

   It does track the answers a second time, which the finder already does for
   itself. That is an accepted duplication: this decides which THUMBNAIL a
   tile shows, never which rings are returned, so drift costs a stale picture
   rather than a wrong result.

   Pinned photographs (product: <handle> in the option line) are rendered by
   Liquid and never touched here.
   ========================================================================== */
(function optionPhotos() {
  var root = document.querySelector('[data-fye-finder]');
  if (!root) return;

  var PREFIX = 'filter.p.m.filters.';
  var url = '';          /* the chosen journey's collection */
  var answers = [];      /* [{ param, value }] in the order they were answered */
  var cache = {};

  function attrOf(el, name) {
    return (el && el.getAttribute('data-fye-finder-' + name)) || '';
  }

  /* The value syntax the finder documents, in one place:
       Concave                      filters.profile=Concave
       1.00..1.49                   filters.centre_weight.gte / .lte
       carat=18ct&metal_colour=Rose Gold   two keys at once
     A param beginning fye_ is carried to the enquiry, not filtered. */
  function paramsFor(param, value) {
    if (!value || !param || param.indexOf('fye_') === 0) return [];
    if (value.indexOf('=') > -1) {
      return value.split('&').map(function (pair) {
        var i = pair.indexOf('=');
        if (i < 0) return '';
        return PREFIX + pair.slice(0, i).trim() + '=' + encodeURIComponent(pair.slice(i + 1).trim());
      }).filter(Boolean);
    }
    if (value.indexOf('..') > -1) {
      var r = value.split('..');
      var out = [];
      if (r[0]) out.push(PREFIX + param + '.gte=' + encodeURIComponent(r[0].trim()));
      if (r[1]) out.push(PREFIX + param + '.lte=' + encodeURIComponent(r[1].trim()));
      return out;
    }
    return [PREFIX + param + '=' + encodeURIComponent(value)];
  }

  function query() {
    var parts = [];
    answers.forEach(function (a) { parts = parts.concat(paramsFor(a.param, a.value)); });
    return parts.join('&');
  }

  /* One request per distinct set of answers. Cached, so Back costs nothing and
     a shopper changing their mind twice costs nothing. No Accept header:
     Shopify content-negotiates /collections/... and ignores ?view= the moment
     one is sent (see the diamond feed for the same trap). */
  function fetchStock(q) {
    if (cache[q]) return cache[q];
    var to = url + '?' + (q ? q + '&' : '') + 'view=fye-options';
    cache[q] = fetch(to)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { return (d && d.products) || []; })
      .catch(function () { return []; });
    return cache[q];
  }

  /* Does this product satisfy the option? Handles list metafields, which the
     fragment joins with a pipe, and the range syntax. */
  function suits(product, param, value) {
    var got = product.v && product.v[param];
    if (!got) return false;
    if (value.indexOf('=') > -1) {
      /* Pairs are grouped by key: ALL keys must be satisfied, but any one
         of a key's values will do. Two values of the same key are an OR —
         requiring both could never be met. */
      var groups = {};
      value.split('&').forEach(function (pair) {
        var i = pair.indexOf('=');
        if (i < 0) return;
        var k = pair.slice(0, i).trim();
        (groups[k] = groups[k] || []).push(pair.slice(i + 1).trim());
      });
      return Object.keys(groups).every(function (k) {
        return groups[k].some(function (v) { return suits(product, k, v); });
      });
    }
    if (value.indexOf('..') > -1) {
      var r = value.split('..');
      var n = parseFloat(got);
      if (isNaN(n)) return false;
      if (r[0] && n < parseFloat(r[0])) return false;
      if (r[1] && n > parseFloat(r[1])) return false;
      return true;
    }
    var want = value.trim().toLowerCase();
    return String(got).toLowerCase().split('|').some(function (v) { return v.trim() === want; });
  }

  function fill(step) {
    if (!url) return;
    var param = attrOf(step, 'param');
    if (!param || param.indexOf('fye_') === 0) return;

    var slots = Array.prototype.slice.call(step.querySelectorAll('[data-fye-finder-fill]'));
    if (!slots.length) return;

    fetchStock(query()).then(function (products) {
      slots.forEach(function (slot) {
        /* A hand-picked ring is the curator's choice; never overwrite it. */
        if (slot.querySelector('[data-fye-finder-pinned]')) return;

        var btn = slot.closest('[data-fye-finder-option]');
        var value = btn ? attrOf(btn, 'value') : '';
        if (!value) return;

        var hit = null;
        for (var i = 0; i < products.length; i++) {
          if (suits(products[i], param, value)) { hit = products[i]; break; }
        }

        var have = slot.querySelector('img');
        if (!hit) { if (have) have.remove(); return; }
        if (have && have.getAttribute('src') === hit.img) return;
        if (have) have.remove();

        var img = document.createElement('img');
        img.width = 240;
        img.height = 240;
        img.alt = '';
        img.setAttribute('aria-hidden', 'true');
        img.loading = 'lazy';
        img.className = 'is-out';
        img.addEventListener('load', function () { img.classList.remove('is-out'); });
        /* A file that 404s leaves the tile with its words, not a glyph. */
        img.addEventListener('error', function () { img.remove(); });
        img.src = hit.img;
        slot.appendChild(img);
      });
    });
  }

  /* ---- following the shopper ------------------------------------------- */

  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;

    var journey = e.target.closest('[data-fye-finder-collection]');
    if (journey && root.contains(journey)) {
      url = attrOf(journey, 'collection');
      answers = [];
      return;
    }

    if (e.target.closest('[data-fye-finder-restart]')) {
      answers = [];
      url = '';
      return;
    }

    if (e.target.closest('[data-fye-finder-back]')) {
      answers.pop();
      return;
    }

    var opt = e.target.closest('[data-fye-finder-option]');
    if (opt && root.contains(opt)) {
      var step = opt.closest('[data-fye-finder-step]');
      if (!step) return;
      var param = attrOf(step, 'param');
      var value = attrOf(opt, 'value');
      /* "I'm flexible" carries no value and adds no filter. */
      if (param && value) answers.push({ param: param, value: value });
    }
  }, true);   /* capture, so this records the answer before the panel changes */

  /* A step is revealed by its hidden attribute being removed. Watching that is
     what keeps this module out of the finder's internals. */
  var seen = new WeakSet();
  new MutationObserver(function (records) {
    records.forEach(function (r) {
      var el = r.target;
      if (!el.hasAttribute || !el.hasAttribute('data-fye-finder-step')) return;
      if (el.hidden) { seen.delete(el); return; }
      if (seen.has(el)) return;
      seen.add(el);
      fill(el);
    });
  }).observe(root, { attributes: true, attributeFilter: ['hidden'], subtree: true });
})();


/* ============================================================================
   FYE PREVIEW FLAG — 07/09/2026
   ----------------------------------------------------------------------------
   ?fyedebug=1 puts .fye-preview on <html> and remembers it for the session, so
   unfinished work can be walked through across page loads. ?fyedebug=0 clears
   it. Nothing else reads it yet beyond the matchmaker's eternity tile.

   sessionStorage, not localStorage: a preview should not still be on in a
   fortnight because of a URL clicked once. Wrapped in try/catch — Safari's
   private mode throws on access, and a thrown error here would take the rest
   of this file's modules with it.
   ========================================================================== */
(function () {
  'use strict';
  var KEY = 'fye:preview';
  var on = false;
  try {
    var q = new URLSearchParams(window.location.search).get('fyedebug');
    if (q === '0') sessionStorage.removeItem(KEY);
    else if (q) sessionStorage.setItem(KEY, '1');
    on = sessionStorage.getItem(KEY) === '1';
  } catch (e) {
    /* No storage: honour the URL for this page only. */
    on = /[?&]fyedebug=[^0&]/.test(window.location.search);
  }
  if (on) document.documentElement.classList.add('fye-preview');
})();


/* ============================================================================
   GOOGLE SENDS FROM THE PAGE: 09/10/2026 (GA4 audit, problem 3)
   ----------------------------------------------------------------------------
   Until today every enquiry signal went Google-bound through the "FYE enquiry
   tracking" custom pixel. Measured on 08-09/10/2026 that loses leads:

   - A custom pixel runs in a sandboxed iframe with no access to the site's
     cookies, so its GA4 hits carry a different client id and session from
     the visitor's, and its Google Ads conversions cannot see the ad click
     (_gcl_aw). Leads arrived with no traffic source, and an ad-driven
     enquiry could never be credited to the ad.
   - On a phone a WhatsApp tap leaves the page at once, most likely before
     the publish() hop into the sandbox has sent anything: a WhatsApp
     enquiry for a 1ct Asscher on 08/10 shows two page views and no
     contact_click.
   - Its own Google tag logged pages under /web-pixels@.../sandbox/...,
     doubling rows in Pages and screens, and Tag Manager flags it as an
     "unsupported tag implementation".

   So GA4 and Google Ads are now sent from the page's own Google tag (loaded
   by the Google & YouTube app, which already sends page_view and
   add_to_cart). Consent mode on that tag governs these hits exactly as it
   governs page views, and gtag sends with keepalive, so a hit survives the
   page closing. The pixel (v6) keeps Meta only; FYE.track() still publishes
   the Shopify event for it.

   FYE.ga(name, params, done): one GA4 event; done() runs when it has gone,
   or after 350ms, whichever is first. A no-op without gtag.
   ========================================================================== */
(function () {
  'use strict';
  window.FYE = window.FYE || {};

  var GA4 = 'G-4EBBPX6EPJ';
  var ADS_ENQUIRY = 'AW-16978175893/GV_8CMycoPocEJXP6Z8_';

  window.FYE.ga = function (name, params, done) {
    var called = false;
    function finish() { if (!called) { called = true; if (done) done(); } }
    try {
      if (typeof window.gtag !== 'function') { finish(); return; }
      params = params || {};
      params.send_to = params.send_to || GA4;
      params.event_callback = finish;
      window.gtag('event', name, params);
    } catch (err) {}
    if (done) setTimeout(finish, 350);
  };

  /* The Shopify events the theme publishes, and the GA4 event each becomes. */
  window.FYE.gaFor = function (name, d) {
    d = d || {};
    if (name === 'fye_contact_click') {
      if (d.channel === 'book_consultation') return ['book_consultation_click', { link_location: d.location }];
      return ['contact_click', { method: d.channel, link_location: d.location }];
    }
    if (name === 'fye_wishlist_add') {
      var item = { item_id: String(d.variant_id || d.handle || ''), item_name: d.title || d.handle || '' };
      var p = { items: [item] };
      if (d.price) { item.price = Number(d.price); p.currency = 'GBP'; p.value = Number(d.price); }
      return ['add_to_wishlist', p];
    }
    if (name === 'fye_share') return ['share', { method: d.method, content_type: 'product', item_id: d.handle || '' }];
    if (name === 'fye_offer_claim') return ['offer_claim_start', { offer: d.offer || '', item_id: d.handle || '' }];
    return null;
  };

  /* ── select_item: a product clicked from a list ───────────────────────────
     The old theme sent this from its own code and v3 never did, so from the
     rebuild GA4 knew a collection was viewed (view_item_list, from the
     Google & YouTube app) but not which product was then opened from it.
     Covers product cards (snippets/product-card.liquid carries
     data-fye-item*) and any other product link on a collection, search or
     filter page, including the xCloud /a/search pages whose markup is the
     app's. The page then unloads; gtag sends with keepalive, so no delay. */
  document.addEventListener('click', function (e) {
    if (!e.target || !e.target.closest || e.button !== 0) return;
    var a = e.target.closest('a[href*="/products/"]');
    if (!a) return;
    var path = window.location.pathname;
    var onList = /^\/(collections|search|a\/search)(\/|$)/.test(path);
    if (!a.hasAttribute('data-fye-item') && !onList) return;
    if (/^\/products\//.test(path) && !a.hasAttribute('data-fye-item')) return;

    var handle = (a.pathname.split('/products/')[1] || '').split('/')[0];
    var item = {
      item_id: a.getAttribute('data-fye-item') || handle,
      item_name: a.getAttribute('data-fye-item-name') || a.getAttribute('title') ||
        (a.textContent || '').replace(/\s+/g, ' ').split('\u00a3')[0].trim().slice(0, 100) || handle
    };
    var price = parseFloat(a.getAttribute('data-fye-item-price'));
    if (price > 0) item.price = price;

    /* On a list page the list IS the page, so name it by its heading
       ("Engagement Rings"), not the section's generic label ("Collection").
       Elsewhere (a featured row, related products) the section label says
       which list it was. */
    var h1 = document.querySelector('h1');
    var sect = a.closest('[data-screen-label]');
    var listName = (onList && h1 && h1.textContent.replace(/\s+/g, ' ').trim()) ||
      (sect && sect.getAttribute('data-screen-label')) ||
      document.title.split('|')[0].trim();
    item.item_list_name = listName;
    var cards = document.querySelectorAll('a[data-fye-item]');
    for (var i = 0; i < cards.length; i++) { if (cards[i] === a) { item.index = i; break; } }

    window.FYE.ga('select_item', { item_list_name: listName, items: [item] });
  }, true);

  /* ── Form enquiries ────────────────────────────────────────────────────
     A Shopify contact form posts and the page reloads with
     ?contact_posted=true#<form id>. On submit we note which form it was (and
     the enquirer's email and phone, for Google's enhanced conversions, which
     gtag hashes before sending); on the reload we send generate_lead to GA4
     and the Enquiry conversion to Google Ads, then delete the stored copy.
     A rejected post (hCaptcha) never reloads with contact_posted, so nothing
     is sent for it. */
  var LEAD_FORMS = {
    'fcon-form': 'Contact page',
    'pop-form-contact': 'Contact us popup',
    'pop-form-consultation': 'Contact us popup',
    'pop-form-open-design-your-own': 'Design your own',
    'pop-form-enquire': 'Ring enquiry',
    'rsz-form': 'Free ring sizer request',
    'rfd-enquiry': 'Ring finder enquiry',
    'pop-form-pdx-enquire': 'Product enquiry'
  };
  var GUIDE_FORMS = {
    'pop-form-v9edyg': 'Engagement Ring Guide',
    'pop-form-xmznms': 'Plain Wedding Ring Guide',
    'pop-form-rch5bg': 'Diamond Wedding Ring Guide',
    'pop-form-tnb26i': 'Eternity Ring Guide',
    'pop-form-ubtxh7': 'Diamond and Gemstone Guide',
    'pop-form-ringcare': 'Ring Care Guide'
  };
  var KEY = 'fye_enquiry_pending';

  function cleanEmail(v) {
    var s = String(v || '').trim().toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? s : '';
  }
  function cleanPhone(v) {
    var s = String(v || '').replace(/[^\d+]/g, '');
    if (!s) return '';
    if (s.indexOf('00') === 0) s = '+' + s.slice(2);
    else if (s.charAt(0) === '0') s = '+44' + s.slice(1);
    else if (s.indexOf('44') === 0) s = '+' + s;
    else if (s.charAt(0) !== '+') s = '+44' + s;
    var n = s.slice(1).length;
    return n >= 10 && n <= 15 ? s : '';
  }
  function formName(form) {
    var base = LEAD_FORMS[form.id] || GUIDE_FORMS[form.id] || '';
    if (form.id !== 'pop-form-pdx-enquire') return base;
    var t = form.querySelector('#pdx-enq-topic');
    var v = t ? String(t.value || '') : '';
    if (v.indexOf('Offer claim') === 0) return 'Offer claim';
    if (v === 'Faster delivery') return 'Faster delivery enquiry';
    if (v.indexOf('Something similar') === 0) return 'Made to order enquiry';
    if (v.indexOf('Have this stone set') === 0) return 'Stone setting enquiry';
    return base;
  }

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || !form.id || !(LEAD_FORMS[form.id] || GUIDE_FORMS[form.id])) return;
    var rec = { id: form.id, name: formName(form), email: '', phone: '' };
    var els = form.elements || [];
    for (var i = 0; i < els.length; i++) {
      var f = els[i], nm = String(f.name || f.id || '').toLowerCase();
      if (!f.value) continue;
      if (!rec.email && (nm.indexOf('email') > -1 || f.type === 'email')) rec.email = cleanEmail(f.value);
      if (!rec.phone && (nm.indexOf('phone') > -1 || nm.indexOf('tel') > -1 || f.type === 'tel')) rec.phone = cleanPhone(f.value);
    }
    try { window.sessionStorage.setItem(KEY, JSON.stringify(rec)); } catch (err) {}
  }, true);

  /* 09/11/2026 (W314): two ways a real lead could still go unrecorded.

     1. The hash is a hint, not a requirement. When Shopify's hCaptcha is
        unsure it sends the visitor through its own /challenge page, which
        re-posts from a form whose action carries no #<form id>, so the
        return can arrive with ?contact_posted=true and no hash. The old test
        then threw the stored record away and sent nothing. Now the record
        decides when the hash is empty or unknown; a hash naming a DIFFERENT
        known form still wins, so a stale record is never credited.
     2. gtag is defined by the Google & YouTube app, and on a slow phone it
        can arrive after the load event. Sending waits for it, polling every
        250ms for up to 10s, instead of trying once at load and giving up.

     Proven on the live contact page the same day with one real test post:
     the return was /pages/contact-us?contact_posted=true#fcon-form and the
     stored record matched, so the normal path was already sound. The two
     genuine enquiries since 09/10 (30/10, 08/11) left no page view in GA4
     at all: those visitors had not accepted cookies, which no code can
     change. Consent is respected; see W119 for advanced consent mode.

     Guide popups now send guide_download (method: popup), the key event
     GA4 already holds, instead of guide_request, which v3 alone sent and
     which was never a key event. The guide-download page's own sends, with
     method auto or manual, are unchanged. */
  function knownForm(k) { return !!(k && (LEAD_FORMS[k] || GUIDE_FORMS[k])); }

  function whenGtag(fn) {
    var tries = 0;
    (function check() {
      if (typeof window.gtag === 'function' || tries >= 40) { fn(); return; }
      tries++;
      setTimeout(check, 250);
    })();
  }

  function onPosted() {
    if (!/[?&]contact_posted=true/.test(window.location.search)) return;
    var hash = (window.location.hash || '').replace('#', '');
    var rec = null;
    try {
      rec = JSON.parse(window.sessionStorage.getItem(KEY) || 'null');
      window.sessionStorage.removeItem(KEY);
      var once = 'fye_lead_' + window.location.href;
      if (window.sessionStorage.getItem(once)) return; /* a reload is not a second lead */
      window.sessionStorage.setItem(once, '1');
    } catch (err) {}
    if (rec && !knownForm(rec.id)) rec = null;
    var id = knownForm(hash) ? hash : '';
    if (rec && id && rec.id !== id) rec = null;
    if (!id && rec) id = rec.id;
    if (!id) return;
    var name = (rec && rec.name) || LEAD_FORMS[id] || GUIDE_FORMS[id];

    whenGtag(function () {
      if (GUIDE_FORMS[id]) {
        window.FYE.ga('guide_download', { guide_name: name, method: 'popup' });
        return;
      }
      window.FYE.ga('generate_lead', { form_name: name, form_id: id });
      try {
        if (typeof window.gtag !== 'function') return;
        var ud = {};
        if (rec && rec.email) ud.email = rec.email;
        if (rec && rec.phone) ud.phone_number = rec.phone;
        if (ud.email || ud.phone_number) window.gtag('set', 'user_data', ud);
        window.gtag('event', 'conversion', { send_to: ADS_ENQUIRY });
      } catch (err) {}
    });
  }

  if (document.readyState === 'complete') setTimeout(onPosted, 0);
  else window.addEventListener('load', function () { setTimeout(onPosted, 0); });
})();


/* ============================================================================
   CONTACT CLICK TRACKING: 25/09/2026 (W420)
   ----------------------------------------------------------------------------
   Every tap on a call, text, WhatsApp or email link anywhere on the site, and
   on the Book consultation diary link, is published as a Shopify customer
   event named `fye_contact_click`, which the "FYE enquiry tracking" custom
   pixel forwards to Meta. Since 09/10/2026 the GA4 event (contact_click /
   book_consultation_click) is sent from the page itself: see GOOGLE SENDS
   FROM THE PAGE above for why.

   Delegated from document, so links in article bodies, product descriptions,
   the header, footer and popups are all covered with no markup changes.
   Nothing identifying goes in the payload: the channel, where on the page the
   link sat, and the page path. Our own numbers are not the visitor's data, but
   there is no reason to send them either.

   If the pixel is missing or consent was refused, publish() is a no-op for
   it; the link behaves exactly as before either way.
   ========================================================================== */
(function () {
  'use strict';

  /* A link only counts as contacting US when it names a recipient. The
     product page's share panel (W442) uses mailto:?, sms:? and wa.me/?text=
     with no recipient, to send the ring to a friend; those are shares, counted
     as fye_share, and must not inflate contact taps. */
  function channelOf(href) {
    var h = (href || '').toLowerCase();
    if (h.indexOf('tel:') === 0) return 'call';
    if (/^sms:\+?\d/.test(h)) return 'sms';
    if (/^mailto:[^?]/.test(h)) return 'email';
    if (/^https?:\/\/wa\.me\/\+?\d/.test(h) || /^https?:\/\/(api|web)\.whatsapp\.com\/send\/?\?(.*&)?phone=\+?\d/.test(h)) return 'whatsapp';
    if (/^https?:\/\/calendar\.app\.google\//.test(h) || /^https?:\/\/calendar\.google\.com\/calendar\/appointments/.test(h)) return 'book_consultation';
    return null;
  }

  /* Where the link sat, in words a report can group by. */
  function placeOf(a) {
    var pop = a.closest('[data-fye-popup-panel]');
    if (pop) return 'popup:' + pop.getAttribute('data-fye-popup-panel');
    if (a.closest('header, .hdr, [data-fye-drawer]')) return 'header';
    if (a.closest('footer, .ftr')) return 'footer';
    var sect = a.closest('[data-screen-label]');
    if (sect) return sect.getAttribute('data-screen-label');
    if (a.closest('.prose, .rte, article')) return 'body copy';
    return 'page';
  }

  document.addEventListener('click', function (e) {
    if (!e.target || !e.target.closest) return;
    var a = e.target.closest('a[href]');
    if (!a || a.closest('[data-pdx-share-panel]')) return;
    var channel = channelOf(a.getAttribute('href'));
    if (!channel) return;

    var data = { channel: channel, location: placeOf(a), page_path: window.location.pathname };
    try {
      var an = window.Shopify && window.Shopify.analytics;
      if (an && typeof an.publish === 'function') an.publish('fye_contact_click', data);
    } catch (err) {}

    /* 09/10/2026: GA4 straight from the page (see GOOGLE SENDS above). A
       WhatsApp or booking link that would replace this page waits until the
       hit has gone, at most 350ms, so a phone tap is no longer lost. tel:,
       sms: and mailto: hand off to another app and leave the page alive,
       and new-tab or modified clicks are left alone. */
    var ga = window.FYE && window.FYE.gaFor && window.FYE.gaFor('fye_contact_click', data);
    if (!ga) return;
    var href = a.href;
    var replaces = /^https?:/i.test(href) &&
      (!a.target || a.target === '_self') &&
      !e.defaultPrevented && e.button === 0 &&
      !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
    if (replaces) {
      e.preventDefault();
      window.FYE.ga(ga[0], ga[1], function () { window.location.href = href; });
    } else {
      window.FYE.ga(ga[0], ga[1]);
    }
  }, true);
})();


/* ============================================================================
   PDX: THE REDESIGNED PRODUCT PAGE, 27/09/2026
   snippets/fye-pdx-ring.liquid, fye-pdx-stone.liquid and the fye-pdx-*
   snippets they share. Behind a preview gate in main-product and
   fye-stone-product: a visitor never has a [data-fye-pdx] on the page, so
   everything here returns at its first line for them.

   ── ONE SOURCE FOR EVERY NUMBER ────────────────────────────────────────────

   This block computes no totals of its own. productPage's render() fires
   `fye:priced` on the buy-box form after every repaint, carrying the variant,
   the ring price and the total it just painted. Everything below is painted
   from that, so the headline price, the "Add to bag · £x" label, the offer
   saving and the enquiry popup cannot disagree with the cart.

   The chip prices (carat, shoulder quality) are the one thing it looks up:
   the price of the variant that chip WOULD select, from the same variants
   island render() reads. A chip for a combination that is not made says so
   and is disabled, rather than pointing at a variant that does not exist.

   ── WHAT IT DOES ───────────────────────────────────────────────────────────

     live summary, metal label, quality label     from the current options
     carat and shoulder-diamond chip prices       variant lookups
     "Add to bag · £total"                         appended after render()
     the chosen mode beside each chooser heading  "Choose a diamond"
     the picker footer's ring total               pending stone + total
     engraving font tiles and their preview text  a hidden input
     delivery dates                               today + N–M working days
     share panel links                            built at the click
     the enquiry popup's product line             filled as it opens

   productPage's boot() runs before this block exists, so its first
   `fye:priced` has already fired by the time the listener is added. boot()
   below repaints from the figures it left on the form (form.__pdxPriced).
   ========================================================================== */
(function pdx() {
  if (!document.querySelector('[data-fye-pdx]')) return;

  function money(pennies) {
    return '£' + ((Number(pennies) || 0) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function rootOf(el) { return el && el.closest ? el.closest('[data-fye-pdx]') : null; }

  function variantsOf(form) {
    var island = form && form.querySelector('[data-fye-variants]');
    if (!island) return [];
    try { return JSON.parse(island.textContent); } catch (e) { return []; }
  }

  /* "14k Gold" + "Yellow" → "14ct Yellow Gold". Label only; the option value
     posted to Shopify is never touched (W325). */
  function niceMetal(form) {
    var metal = form.querySelector('[data-fye-metal-input]');
    if (!metal) return '';
    var v = metal.value || '';
    if (!/gold/i.test(v)) return v;
    var gold = form.querySelector('[data-fye-gold-input]');
    var kt = (/(\d+)/.exec(v) || [])[1];
    var colour = gold && gold.value ? gold.value + ' ' : '';
    return (kt ? kt + 'ct ' : '') + colour + 'Gold';
  }

  /* Lowest price across the other option, for a pick-all page where one
     side is still empty: metal given, any quality; or quality given, any
     metal. null if nothing is made. */
  function fromPrice(form, metal, quality) {
    var low = null;
    variantsOf(form).forEach(function (v) {
      if (!v.available) return;
      var bits = String(v.title).split(' / ');
      if (metal && bits[0] !== metal) return;
      if (quality && bits[1] !== quality) return;
      if (low == null || v.price < low) low = v.price;
    });
    return low;
  }

  /* Price of the available variant with exactly this title, or null. */
  function priceAt(form, title) {
    var hit = null;
    variantsOf(form).forEach(function (v) { if (v.title === title && v.available) hit = v; });
    return hit ? hit.price : null;
  }

  /* Price of the variant with this metal and quality, or null if not made. */
  function priceFor(form, metal, quality) {
    var hasQ = !!form.querySelector('[data-fye-quality]');
    var want = hasQ ? metal + ' / ' + quality : metal;
    var hit = null;
    variantsOf(form).forEach(function (v) { if (v.title === want && v.available) hit = v; });
    return hit ? hit.price : null;
  }

  /* ---- paint from fye:priced ------------------------------------------ */

  function paint(form, d) {
    var root = rootOf(form);
    if (!root || !d) return;

    var metalInput = form.querySelector('[data-fye-metal-input]');
    var qualInput = form.querySelector('[data-fye-quality]');
    var metal = metalInput ? metalInput.value : '';
    var quality = qualInput ? qualInput.value : '';
    var nonRing = root.hasAttribute('data-pdx-nonring');

    /* The button: its default label, then the total. requirement() owns the
       words while something is outstanding, so they are left alone. */
    var atc = form.querySelector('[data-fye-atc]');
    if (atc && !atc.disabled && !d.need && d.variant && d.variant.available) {
      var base = atc.getAttribute('data-label-default') || atc.textContent;
      atc.textContent = base + ' · ' + money(d.total);
    }

    /* Summary, metal and quality words, wherever they appear. */
    var nice = niceMetal(form);
    if (nice) {
      root.querySelectorAll('[data-pdx-sum-metal], [data-fye-metal-label]').forEach(function (el) {
        el.textContent = nice;
      });
    }
    if (quality) {
      root.querySelectorAll('[data-pdx-sum-qual], [data-pdx-qual-now]').forEach(function (el) {
        el.textContent = quality;
      });
    }

    /* Plain rings: the current carat tile shows the live ring price. */
    root.querySelectorAll('[data-pdx-live-price]').forEach(function (el) {
      el.textContent = money(d.base);
    });

    /* Carat tiles on a Metal x Quality ring, or a Metal x Size ring
       (signets): the price at the chosen size, or "From" the smallest size
       while no size is chosen. */
    var sizeOpt = form.querySelector('[data-fye-size-option]');
    if (metalInput) {
      root.querySelectorAll('[data-pdx-metal-price]').forEach(function (el) {
        var m = el.getAttribute('data-pdx-metal-price');
        var p;
        if (sizeOpt) {
          if (sizeOpt.value) {
            p = priceAt(form, m + ' / ' + sizeOpt.value);
            el.textContent = p == null ? 'Not made' : money(p);
          } else {
            p = fromPrice(form, m, '');
            el.textContent = p == null ? 'Not made' : 'From ' + money(p);
          }
        } else if (!quality && qualInput) {
          p = fromPrice(form, m, '');
          el.textContent = p == null ? 'Not made' : 'From ' + money(p);
        } else if (nonRing && metal && /gold/i.test(metal)) {
          /* Non-rings (Ed 09/10/2026): carats read like the quality tiles,
             "Selected" on the chosen one, the difference on the others. */
          p = priceFor(form, m, quality);
          var cur = priceFor(form, metal, quality);
          if (m === metal) el.textContent = 'Selected';
          else if (p == null) el.textContent = 'Not made';
          else if (cur == null) el.textContent = money(p);
          else {
            var dm = p - cur;
            el.textContent = dm === 0 ? 'Same price' : (dm > 0 ? '+' : '−') + money(Math.abs(dm));
          }
        } else {
          p = priceFor(form, m, quality);
          el.textContent = p == null ? 'Not made' : money(p);
        }
        var tile = el.closest('button');
        if (tile) tile.disabled = p == null && m !== metal;
      });
    }

    /* Shoulder-diamond tiles: "Included" on the chosen grade, the difference
       on the others, at the current metal. */
    if (qualInput) {
      var now = priceFor(form, metal, quality);
      root.querySelectorAll('[data-pdx-qual]').forEach(function (tile) {
        var q = tile.getAttribute('data-pdx-qual');
        var on = q === quality;
        tile.classList.toggle('is-on', on);
        tile.setAttribute('aria-checked', on ? 'true' : 'false');

        var out = tile.querySelector('[data-pdx-qual-price]');
        if (!metal && metalInput) {
          var fp = fromPrice(form, '', q);
          tile.disabled = fp == null;
          if (out) out.textContent = fp == null ? 'Not made' : 'From ' + money(fp);
          return;
        }
        var p = priceFor(form, metal, q);
        tile.disabled = p == null && !on;
        if (!out) return;
        if (on) { out.textContent = nonRing ? 'Selected' : 'Included'; return; }
        if (p == null) { out.textContent = 'Not made in this metal'; return; }
        if (now == null) { out.textContent = money(p); return; }
        var diff = p - now;
        out.textContent = diff === 0 ? 'Same price' : (diff > 0 ? '+' : '−') + money(Math.abs(diff));
      });
    }

    /* The mode each chooser is in, beside its heading. */
    root.querySelectorAll('[data-fye-centre], [data-fye-sides]').forEach(function (panel) {
      var label = panel.querySelector('[data-pdx-mode-now]');
      var tile = panel.querySelector('.pdp__mode.is-on .pdp__modetitle');
      if (label) label.textContent = tile ? tile.textContent.trim() : 'Choose one';

      var opener = panel.querySelector('[data-fye-picker-open]');
      if (opener) {
        if (!opener.getAttribute('data-pdx-label')) opener.setAttribute('data-pdx-label', opener.textContent.trim());
        opener.textContent = panel.getAttribute('data-stone') ? 'Change diamond' : opener.getAttribute('data-pdx-label');
      }
    });

    /* The offer's saving, from the live total. */
    var pct = parseFloat(root.getAttribute('data-offer-pct')) || 0;
    root.querySelectorAll('[data-pdx-offer-saving]').forEach(function (el) {
      el.textContent = money(Math.round(d.total * pct / 100));
      var extra = el.closest('[data-pdx-offer-extra]');
      if (extra) extra.hidden = !pct;
    });

    root.querySelectorAll('[data-pdx-enq-price]').forEach(function (el) {
      el.textContent = money(d.total);
    });

    paintFonts(root);
  }

  function paintFonts(root) {
    var input = root.querySelector('[data-pdx-font-input]');
    var text = root.querySelector('[data-fye-engrave-text]');
    var sample = text && text.value.trim();
    root.querySelectorAll('[data-pdx-font]').forEach(function (tile) {
      var on = input && tile.getAttribute('data-pdx-font') === input.value;
      tile.classList.toggle('is-on', !!on);
      tile.setAttribute('aria-checked', on ? 'true' : 'false');
      var s = tile.querySelector('[data-pdx-font-sample]');
      if (!s) return;
      if (!s.getAttribute('data-default')) s.setAttribute('data-default', s.textContent);
      s.textContent = sample || s.getAttribute('data-default');
    });
  }

  document.addEventListener('fye:priced', function (e) {
    paint(e.target, e.detail);
  });

  /* ---- the picker's footer: pending stone and ring total --------------- */

  function paintPending(panel) {
    var out = panel.querySelector('[data-pdx-pending]');
    if (!out) return;
    var form = panel.closest('form');
    var st = panel.__fyePk;
    var sel = st && st.sel;
    var stone = null;
    (panel.__fyeStones || []).forEach(function (d) {
      if (sel && String(d.variantId) === String(sel)) stone = d;
    });
    if (!stone || !form || !form.__pdxPriced) {
      out.textContent = 'Select a stone to see your ring total.';
      return;
    }
    var last = form.__pdxPriced;
    var name = [stone.shape, stone.carat ? stone.carat + 'ct' : '', stone.colour, stone.clarity]
      .filter(Boolean).join(' ');
    out.textContent = name + ' · ring total ' + money(last.total - last.centre + (Number(stone.price) || 0));
  }

  /* ---- delivery dates -------------------------------------------------- */

  function addWorkingDays(from, n) {
    var d = new Date(from.getTime());
    var k = 0;
    while (k < n) {
      d.setDate(d.getDate() + 1);
      var day = d.getDay();
      if (day !== 0 && day !== 6) k++;
    }
    return d;
  }

  function paintDelivery(scope) {
    (scope || document).querySelectorAll('[data-pdx-delivery]').forEach(function (block) {
      var lo = parseInt(block.getAttribute('data-min'), 10);
      var hi = parseInt(block.getAttribute('data-max'), 10);
      var out = block.querySelector('[data-pdx-delivery-dates]');
      if (!out || !(lo > 0) || !(hi >= lo)) return;
      var now = new Date();
      var a, b;
      if (block.getAttribute('data-unit') === 'weeks') {
        /* Rings (Ed, 27/09/2026): whole weeks from the next working day. */
        var start = addWorkingDays(now, 1);
        a = new Date(start.getTime()); a.setDate(a.getDate() + lo * 7);
        b = new Date(start.getTime()); b.setDate(b.getDate() + hi * 7);
      } else {
        a = addWorkingDays(now, lo);
        b = addWorkingDays(now, hi);
      }
      var month = function (d) { return d.toLocaleDateString('en-GB', { month: 'long' }); };
      out.textContent = month(a) === month(b)
        ? a.getDate() + '–' + b.getDate() + ' ' + month(b)
        : a.getDate() + ' ' + month(a) + ' – ' + b.getDate() + ' ' + month(b);
    });
  }

  /* ---- what the shopper has chosen, in words --------------------------- */

  function selectionWords(root) {
    var bits = [];
    var sum = root.querySelector('[data-pdx-summary]');
    if (sum) bits.push(sum.textContent.replace(/\s+/g, ' ').trim());

    var form = root.querySelector('form [data-fye-variants]');
    form = form ? form.closest('form') : root.querySelector('form');
    if (!form) return bits.join(' · ');

    var size = form.querySelector('#pdx-size');
    if (size && size.value) bits.push('Size ' + size.value);

    var centre = form.querySelector('[data-fye-centre]');
    if (centre) {
      var raw = centre.getAttribute('data-stone');
      var mode = centre.getAttribute('data-mode');
      if (mode === 'required' && raw) {
        try {
          var st = JSON.parse(raw);
          bits.push('Centre: ' + [st.shape, st.carat ? st.carat + 'ct' : '', st.colour, st.clarity, st.origin]
            .filter(Boolean).join(' '));
        } catch (e) {}
      } else if (mode === 'supplied') {
        bits.push('Centre: own diamond');
      } else if (mode === 'none') {
        bits.push('Centre: semi-mount only');
      }
    }

    var chip = form.querySelector('[data-fye-sides] [data-fye-side-qual].is-on');
    var sidesMode = form.querySelector('[data-fye-sides]');
    if (sidesMode && sidesMode.getAttribute('data-mode') === 'required' && chip) {
      bits.push('Side pair: ' + chip.getAttribute('data-fye-side-qual'));
    }

    var finish = form.querySelector('[data-fye-finish-prop]');
    if (finish && finish.value && finish.value !== 'Polished') bits.push('Finish: ' + finish.value);

    var eng = form.querySelector('[data-fye-engrave]');
    if (eng && eng.getAttribute('data-on') === 'yes') {
      var t = eng.querySelector('[data-fye-engrave-text]');
      bits.push('Engraving' + (t && t.value ? ': "' + t.value + '"' : ''));
    }
    return bits.join(' · ');
  }

  /* The made-to-order choices sit in two places, the panel under the buy box
     and the popup. One press sets both, so there is nothing to copy across
     when the popup opens. The email line is empty while the popup's choices
     are hidden, so a "Need it sooner?" enquiry never carries them. */
  function pressChip(root, chip) {
    var name = chip.getAttribute('data-pdx-chip');
    var on = chip.getAttribute('aria-pressed') !== 'true';
    root.querySelectorAll('[data-pdx-chip]').forEach(function (c) {
      if (c.getAttribute('data-pdx-chip') === name) c.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    writeChips(root);
  }

  function writeChips(root) {
    root.querySelectorAll('[data-pdx-enq-ask]').forEach(function (box) {
      var line = box.querySelector('[data-pdx-chips-line]');
      if (!line) return;
      var on = box.hidden ? [] : Array.prototype.map.call(
        box.querySelectorAll('[data-pdx-chip][aria-pressed="true"]'),
        function (c) { return c.getAttribute('data-pdx-chip'); });
      line.value = on.join(', ');
    });
  }

  function fillEnquiry(root, trigger) {
    var words = selectionWords(root);
    root.querySelectorAll('[data-pdx-enq-sel]').forEach(function (el) { el.textContent = words; });
    root.querySelectorAll('[data-pdx-enq-selection]').forEach(function (el) { el.value = words; });
    var topic = trigger && trigger.getAttribute('data-pdx-enquire-topic');

    /* The offer claim (Ed, 27/09/2026): opened from "Claim your offer", the
       popup retitles itself and states the claim in the shopper's voice, and
       the "About" line in the email carries that same sentence. Opened from
       anywhere else it is the plain enquiry again, with the claim hidden and
       its order field emptied so a stale value cannot ride along. */
    var claim = trigger && trigger.getAttribute('data-pdx-claim');
    root.querySelectorAll('[data-pdx-enq-claim]').forEach(function (el) { el.hidden = !claim; });
    root.querySelectorAll('[data-pdx-enq-claim-line]').forEach(function (el) { el.textContent = claim ? '\u201C' + claim + '\u201D' : ''; });
    if (!claim) root.querySelectorAll('[data-pdx-enq-order]').forEach(function (el) { el.value = ''; });
    root.querySelectorAll('[data-pdx-enq-heading]').forEach(function (el) {
      el.textContent = claim ? (trigger.getAttribute('data-pdx-claim-title') || 'Claim your offer') : el.getAttribute('data-default');
    });
    if (claim) topic = 'Offer claim. ' + claim;

    /* The made-to-order enquiry (Ed, 22/12/2026): any data-pdx-ask button.
       Its own title and "About" line, the choices shown and sent, and, when
       it came from a card in "Rings this diamond fits", the ring's name and
       address. Opened from anywhere else all of that is put away again. */
    var ask = !!(trigger && !claim && trigger.hasAttribute('data-pdx-ask'));
    root.querySelectorAll('[data-pdx-enq-ask]').forEach(function (el) { el.hidden = !ask; });
    if (ask) {
      root.querySelectorAll('[data-pdx-enq-heading][data-ask]').forEach(function (el) { el.textContent = el.getAttribute('data-ask'); });
      root.querySelectorAll('[data-pdx-enq-topic][data-ask]').forEach(function (el) { topic = el.getAttribute('data-ask'); });
      var ring = trigger.getAttribute('data-pdx-ask-ring');
      if (ring) {
        topic += ' in this ring: ' + ring + ' (' + trigger.getAttribute('data-pdx-ask-url') + ')';
        root.querySelectorAll('[data-pdx-enq-sel]').forEach(function (el) { el.textContent = (words ? words + ' \u00b7 ' : '') + 'For: ' + ring; });
      }
    }
    root.querySelectorAll('[data-pdx-enq-hint]').forEach(function (el) {
      if (!el.hasAttribute('data-default')) el.setAttribute('data-default', el.getAttribute('placeholder') || '');
      el.setAttribute('placeholder', el.getAttribute(ask ? 'data-pdx-enq-hint' : 'data-default'));
    });
    root.querySelectorAll('[data-pdx-enq-topic]').forEach(function (el) { el.value = topic || ''; });
    writeChips(root);
  }

  /* ---- share ------------------------------------------------------------ */

  function shareUrl(root) {
    var url = window.location.origin + window.location.pathname;
    var form = root.querySelector('form [data-fye-variants]');
    form = form ? form.closest('form') : null;
    var last = form && form.__pdxPriced;
    if (last && last.variant && !last.provisional) url += '?variant=' + last.variant.id;
    return url;
  }

  function buildShare(root) {
    var panel = root.querySelector('[data-pdx-share-panel]');
    if (!panel) return;
    var title = root.querySelector('[data-fye-product-title]');
    var name = title ? title.textContent.trim() : document.title;
    var sum = root.querySelector('[data-pdx-summary]');
    var line = sum ? sum.textContent.replace(/\s+/g, ' ').trim() : '';
    var url = shareUrl(root);
    var msg = 'Take a look at this from For Your Eternity: ' + name + (line ? ', ' + line : '') + ' ';
    var e = encodeURIComponent;
    var hrefs = {
      email: 'mailto:?subject=' + e(name + ' from For Your Eternity') + '&body=' + e(msg + url),
      whatsapp: 'https://wa.me/?text=' + e(msg + url),
      sms: 'sms:?&body=' + e(msg + url),
      facebook: 'https://www.facebook.com/sharer/sharer.php?u=' + e(url),
      pinterest: 'https://pinterest.com/pin/create/button/?url=' + e(url) + '&description=' + e(msg)
    };
    panel.querySelectorAll('a[data-pdx-share-to]').forEach(function (a) {
      var h = hrefs[a.getAttribute('data-pdx-share-to')];
      if (h) a.setAttribute('href', h);
    });
    panel.setAttribute('data-url', url);
  }

  function copyText(text, done) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fallback);
      return;
    }
    fallback();
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (err) {}
      document.body.removeChild(ta);
      done();
    }
  }

  /* ---- clicks ----------------------------------------------------------- */

  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    var root = rootOf(e.target);
    var el;

    /* Enquiry popup: fill the product line as it opens. The popup block
       above has already opened it by now; this only writes into it. The
       popup lives inside the section, so the root is the same. */
    if ((el = e.target.closest('[data-fye-popup="pdx-enquire"]'))) {
      var r = rootOf(el) || document.querySelector('[data-fye-pdx]');
      if (r) fillEnquiry(r, el);
      return;
    }

    if (!root) return;

    if ((el = e.target.closest('[data-pdx-chip]'))) {
      pressChip(root, el);
      return;
    }

    if ((el = e.target.closest('[data-pdx-qual]'))) {
      var form = el.closest('form');
      var input = form && form.querySelector('[data-fye-quality]');
      if (!input || el.disabled) return;
      input.value = el.getAttribute('data-pdx-qual');
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }

    if ((el = e.target.closest('[data-pdx-font]'))) {
      var fi = root.querySelector('[data-pdx-font-input]');
      if (fi) fi.value = el.getAttribute('data-pdx-font');
      paintFonts(root);
      return;
    }

    if ((el = e.target.closest('[data-pdx-share]'))) {
      var panel = root.querySelector('[data-pdx-share-panel]');
      if (!panel) return;
      var open = panel.hidden;
      if (open) buildShare(root);
      panel.hidden = !open;
      el.setAttribute('aria-expanded', open ? 'true' : 'false');
      el.classList.toggle('is-on', open);
      var lbl = panel.querySelector('[data-pdx-copy-label]');
      if (lbl) lbl.textContent = 'Copy link';
      return;
    }

    if ((el = e.target.closest('[data-pdx-share-to="copy"]'))) {
      var sp = el.closest('[data-pdx-share-panel]');
      var url = (sp && sp.getAttribute('data-url')) || shareUrl(root);
      copyText(url, function () {
        var l = el.querySelector('[data-pdx-copy-label]');
        if (l) l.textContent = 'Copied';
      });
      return;
    }

    if ((el = e.target.closest('[data-pdx-way]'))) {
      var group = el.closest('.pdx-enq__how');
      if (!group) return;
      group.querySelectorAll('[data-pdx-way]').forEach(function (b) {
        var on = b === el;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      var wi = group.querySelector('[data-pdx-way-input]');
      if (wi) wi.value = el.getAttribute('data-pdx-way');
      return;
    }

    /* The wishlist heart saves the configured ring, which needs a size on a
       plain ring (the size IS the variant). Rather than a heart that quietly
       does nothing, point at the question. */
    if ((el = e.target.closest('[data-fye-wish="form"]'))) {
      var wf = document.querySelector('[data-fye-pdx] form [data-fye-variants]');
      wf = wf ? wf.closest('form') : null;
      var empty = wf && wf.querySelector('select[data-fye-option][required]');
      if (empty && !empty.value && empty.reportValidity) empty.reportValidity();
      return;
    }

  });

  /* The picker's footer. Picking a card makes productPage repaint the grid,
     which REPLACES the card that was clicked, so by the time a bubbling
     listener runs the target is detached and closest() finds nothing. So
     after any click, once productPage has finished, every centre panel on
     the page repaints its footer from its own state. Cheap: two panels at
     most, a few string joins each. */
  document.addEventListener('click', function () {
    setTimeout(function () {
      document.querySelectorAll('[data-fye-pdx] [data-fye-centre]').forEach(paintPending);
    }, 0);
  });

  document.addEventListener('input', function (e) {
    if (!e.target.closest) return;
    var root = rootOf(e.target);
    if (root && e.target.closest('[data-fye-engrave-text]')) paintFonts(root);
  });

  /* ---- first paint ------------------------------------------------------ */

  function boot() {
    paintDelivery(document);
    document.querySelectorAll('[data-fye-pdx] form').forEach(function (form) {
      if (form.__pdxPriced) paint(form, form.__pdxPriced);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
  document.addEventListener('shopify:section:load', boot);
})();


/* ============================================================================
   ENGAGEMENT TRACKING: 27/09/2026 (W442)
   ----------------------------------------------------------------------------
   The same route as CONTACT CLICK TRACKING above: the theme publishes Shopify
   customer events for the custom pixel to forward to Meta, and since
   09/10/2026 sends the GA4 event itself from the page (GOOGLE SENDS above).

     fye_wishlist_add   a heart that SAVES (not one that removes), with the
                        handle, variant, title and, on a product page, the
                        configured total in pounds; published from the
                        wishlist block above
     fye_share          a share-panel link: email, whatsapp, sms, facebook,
                        pinterest, copy
     fye_offer_claim    "Claim your offer" opening the enquiry popup

   Add to bag is deliberately not here: Shopify's own standard event
   (product_added_to_cart) already reaches GA4 through the Google & YouTube
   app, and a second event would double count it.

   publish() is a no-op without the pixel or without consent; nothing on the
   page depends on it.
   ========================================================================== */
(function () {
  'use strict';

  window.FYE = window.FYE || {};
  window.FYE.track = function (name, data) {
    try {
      var an = window.Shopify && window.Shopify.analytics;
      if (an && typeof an.publish === 'function') {
        data = data || {};
        data.page_path = window.location.pathname;
        an.publish(name, data);
      }
    } catch (err) {}
    /* 09/10/2026: GA4 from the page; the pixel keeps Meta. */
    try {
      var ga = window.FYE.gaFor && window.FYE.gaFor(name, data || {});
      if (ga) window.FYE.ga(ga[0], ga[1]);
    } catch (err2) {}
  };

  function productOf(el) {
    var root = el.closest('[data-fye-pdx]') || document;
    var form = root.querySelector('form [data-fye-variants]');
    form = form ? form.closest('form') : null;
    var title = root.querySelector('[data-fye-product-title]');
    return {
      handle: (window.location.pathname.split('/products/')[1] || '').split('/')[0],
      title: title ? title.textContent.trim() : ''
    };
  }

  document.addEventListener('click', function (e) {
    if (!e.target || !e.target.closest) return;
    var el = e.target.closest('[data-pdx-share-to], [data-pdx-claim]');
    if (!el) return;
    var p = productOf(el);
    if (el.hasAttribute('data-pdx-share-to')) {
      window.FYE.track('fye_share', { method: el.getAttribute('data-pdx-share-to'), handle: p.handle, title: p.title });
    } else {
      window.FYE.track('fye_offer_claim', { offer: el.getAttribute('data-pdx-claim-title') || 'offer', handle: p.handle, title: p.title });
    }
  }, true);
})();


/* ============================================================================
   SHOP CHOOSER — 09/10/2026 (T354)
   ----------------------------------------------------------------------------
   sections/fye-shop-chooser.liquid, on /collections/all. A category tile that
   has sub-options is a real link to its collection in the markup, so it still
   goes somewhere without JavaScript. This upgrades it to a toggle:

     tile:   <a data-fye-pick="panel-id" aria-controls="panel-id">
     panel:  <div class="pick__panel" id="panel-id" hidden>
     close:  <button data-fye-pick-close>  (closes the panel it sits in)

   One panel open at a time. The reveal fades opacity only, never height
   (Claude Design handoff). Closing returns focus to the tile. On a phone the
   opened panel's question is scrolled to just below the header.
   ========================================================================== */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var phone = window.matchMedia('(max-width: 560px)');

  function upgrade(scope) {
    var tiles = (scope || document).querySelectorAll('[data-fye-pick]');
    for (var i = 0; i < tiles.length; i++) {
      tiles[i].setAttribute('role', 'button');
      tiles[i].setAttribute('aria-expanded', 'false');
    }
  }

  function tileFor(panel) {
    return document.querySelector('[data-fye-pick="' + panel.id + '"]');
  }

  function closePanel(panel, refocus) {
    if (!panel || panel.hidden) return;
    panel.hidden = true;
    panel.classList.remove('is-fading');
    var tile = tileFor(panel);
    if (tile) {
      tile.setAttribute('aria-expanded', 'false');
      if (refocus) tile.focus();
    }
  }

  /* Only a header that stays on screen hides content, so only then offset. */
  function headerOffset() {
    var hdr = document.querySelector('.hdr');
    var el = hdr;
    while (el && el !== document.body) {
      var pos = window.getComputedStyle(el).position;
      if (pos === 'sticky' || pos === 'fixed') return el.offsetHeight;
      el = el.parentElement;
    }
    return 0;
  }

  function openPanel(panel, tile) {
    var root = tile.closest('.pick') || document;
    var all = root.querySelectorAll('.pick__panel');
    for (var i = 0; i < all.length; i++) {
      if (all[i] !== panel) closePanel(all[i], false);
    }
    panel.classList.add('is-fading');
    panel.hidden = false;
    tile.setAttribute('aria-expanded', 'true');
    /* Two frames: the first paints the panel at opacity 0, the second fades. */
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () { panel.classList.remove('is-fading'); });
    });
    if (phone.matches) {
      var q = panel.querySelector('.pick__q') || panel;
      window.scrollTo({
        top: q.getBoundingClientRect().top + window.scrollY - headerOffset() - 16,
        behavior: reduceMotion.matches ? 'auto' : 'smooth'
      });
    }
  }

  function togglePick(tile) {
    var panel = document.getElementById(tile.getAttribute('data-fye-pick'));
    if (!panel) return false;
    if (panel.hidden) openPanel(panel, tile);
    else closePanel(panel, true);
    return true;
  }

  document.addEventListener('click', function (e) {
    var tile = e.target.closest('[data-fye-pick]');
    if (tile) {
      if (togglePick(tile)) e.preventDefault();
      return;
    }
    var x = e.target.closest('[data-fye-pick-close]');
    if (x) {
      e.preventDefault();
      closePanel(x.closest('.pick__panel'), true);
    }
  });

  document.addEventListener('keydown', function (e) {
    /* role="button" on a link: Space must press it, as it would a button. */
    if (e.key === ' ' || e.key === 'Spacebar') {
      var tile = e.target.closest && e.target.closest('[data-fye-pick]');
      if (tile && togglePick(tile)) e.preventDefault();
      return;
    }
    if (e.key === 'Escape') {
      var open = document.querySelector('.pick__panel:not([hidden])');
      if (open) closePanel(open, true);
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { upgrade(); });
  } else {
    upgrade();
  }
  document.addEventListener('shopify:section:load', function (e) { upgrade(e.target); });
})();


/* ============================================================================
   FACE ENGRAVING - signets, 09/11/2026 (Ed)
   ----------------------------------------------------------------------------
   The kind of engraving on a signet's face: None, Initials, Motif or crest,
   Seal. fye-pdx-ring renders the tiles and the add-on product's variants as
   JSON; this picks the variant and writes it onto [data-fye-face]
   (data-fee-variant, data-fee-price), where faceFee() and addOnLines() read
   it, then asks for a repaint through window.FYE.refresh, the same door the
   finish picker uses.

     Initials   the variant follows the number of letters typed (1 to 3)
     Motif      the style tile picks the variant; Classic until changed
     Seal       one variant

   Fields under a kind that is not chosen are disabled, so ringProps() never
   posts them. requirement() holds the button until initials are typed.
   ========================================================================== */
(function faceEngraving() {
  function variants(panel) {
    var island = panel.querySelector('[data-fye-face-variants]');
    if (!island) return [];
    try { return JSON.parse(island.textContent); } catch (e) { return []; }
  }

  function find(panel, test) {
    var hit = null;
    variants(panel).forEach(function (v) { if (!hit && v.available && test(v.title)) hit = v; });
    return hit;
  }

  function refresh(el) {
    if (window.FYE && window.FYE.refresh) window.FYE.refresh(el);
  }

  function setFee(panel, v, label) {
    panel.setAttribute('data-fee-variant', v ? String(v.id) : '');
    panel.setAttribute('data-fee-price', v ? String(v.price) : '0');
    var input = panel.querySelector('[data-fye-face-input]');
    if (input) {
      input.value = v ? v.title : '';
      input.disabled = !v;
    }
    var now = panel.querySelector('[data-fye-face-now]');
    if (now) now.textContent = label;
  }

  function show(panel, kind) {
    panel.querySelectorAll('[data-fye-face-body]').forEach(function (body) {
      var key = body.getAttribute('data-fye-face-body');
      var on = key === kind || (key === 'design' && (kind === 'motif' || kind === 'seal'));
      body.hidden = !on;
      body.querySelectorAll('input, select, textarea').forEach(function (f) { f.disabled = !on; });
    });
  }

  /* Artwork upload: refuse files over 10MB here, with a message, rather than
     let the cart call fail. */
  var FILE_MAX = 10 * 1024 * 1024;
  document.addEventListener('change', function (e) {
    var f = e.target;
    if (!f.matches || !f.matches('[data-fye-face-file]')) return;
    var msg = f.parentNode.querySelector('[data-fye-face-file-msg]');
    var file = f.files && f.files[0];
    if (file && file.size > FILE_MAX) {
      f.value = '';
      if (msg) msg.textContent = 'That file is over 10MB. Please choose a smaller one, or send it to us after you order.';
    } else if (msg) {
      msg.textContent = 'A photo, drawing or PDF, up to 10MB.';
    }
  });

  function initialsVariant(panel) {
    var field = panel.querySelector('[data-fye-face-initials]');
    var n = field ? field.value.replace(/[^A-Za-z]/g, '').length : 0;
    n = Math.max(1, Math.min(3, n || 1));
    return find(panel, function (t) { return /initials/i.test(t) && t.indexOf(String(n)) !== -1; });
  }

  function pickStyle(panel, tile) {
    panel.querySelectorAll('[data-fye-face-style]').forEach(function (b) {
      var on = b === tile;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    var title = tile.getAttribute('data-fye-face-style');
    setFee(panel, find(panel, function (t) { return t === title; }), title);
    refresh(panel);
  }

  function choose(panel, kind) {
    panel.setAttribute('data-kind', kind);
    panel.querySelectorAll('[data-fye-face-kind]').forEach(function (b) {
      var on = b.getAttribute('data-fye-face-kind') === kind;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    show(panel, kind);

    if (kind === 'motif') {
      var tile = panel.querySelector('[data-fye-face-style].is-on') || panel.querySelector('[data-fye-face-style]');
      if (tile) { pickStyle(panel, tile); return; }
      setFee(panel, null, 'None');
    } else if (kind === 'initials') {
      var iv = initialsVariant(panel);
      setFee(panel, iv, iv ? iv.title : 'Initials');
    } else if (kind === 'seal') {
      var sv = find(panel, function (t) { return /seal/i.test(t); });
      setFee(panel, sv, sv ? sv.title : 'Seal engraving');
    } else {
      setFee(panel, null, 'None');
    }
    refresh(panel);
  }

  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    var kindBtn = e.target.closest('[data-fye-face-kind]');
    if (kindBtn) {
      var panel = kindBtn.closest('[data-fye-face]');
      if (panel) choose(panel, kindBtn.getAttribute('data-fye-face-kind'));
      return;
    }
    var styleBtn = e.target.closest('[data-fye-face-style]');
    if (styleBtn) {
      var p2 = styleBtn.closest('[data-fye-face]');
      if (p2) pickStyle(p2, styleBtn);
    }
  });

  document.addEventListener('input', function (e) {
    var field = e.target.closest ? e.target.closest('[data-fye-face-initials]') : null;
    if (!field) return;
    var clean = field.value.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 3);
    if (clean !== field.value) field.value = clean;
    var panel = field.closest('[data-fye-face]');
    if (!panel) return;
    var v = initialsVariant(panel);
    setFee(panel, v, v ? v.title : 'Initials');
    refresh(panel);
  });
})();

/* ---- Jewellery panel tabs (09/11/2026) -----------------------------------
   snippets/mm-jewellery.liquid. One tab per jewellery type; every pane for a
   type (columns, guides, foot row) carries data-fye-jpane="<block id>", and
   the tabs and panes share the [data-fye-jtabs] root.

     hover     switches after a 150ms intent delay; leaving the tab sooner
               cancels it, so a diagonal path across another tab does not
               flip the type
     click     instant; tabs never navigate
     keyboard  Left/Right move and select, Home/End jump; tabindex roves so
               only the active tab is in the Tab order
     reopen    the panel opens on the FIRST type every time: hovering or
               focusing the JEWELLERY nav link resets it

   Delegated from document, so a theme-editor re-render needs no re-binding.
   ------------------------------------------------------------------------ */
(function () {
  'use strict';

  var INTENT_MS = 150;
  var timer = null;

  function select(root, id, focus) {
    clearTimeout(timer);
    var tabs = root.querySelectorAll('[data-fye-jtab]');
    Array.prototype.forEach.call(tabs, function (t) {
      var on = t.getAttribute('data-fye-jtab') === id;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    });
    var panes = root.querySelectorAll('[data-fye-jpane]');
    Array.prototype.forEach.call(panes, function (p) {
      var on = p.getAttribute('data-fye-jpane') === id;
      p.classList.toggle('is-active', on);
      if (on) p.removeAttribute('inert');
      else p.setAttribute('inert', '');
    });
  }

  function reset(root) {
    var first = root.querySelector('[data-fye-jtab]');
    if (first && first.getAttribute('aria-selected') !== 'true') {
      select(root, first.getAttribute('data-fye-jtab'), false);
    }
  }

  /* The nav item whose panel holds the tabs. */
  function rootFromNavLink(el) {
    var link = el.closest && el.closest('.hdr__nav-link');
    if (!link) return null;
    var item = link.closest('.hdr__nav-item');
    return item ? item.querySelector('[data-fye-jtabs]') : null;
  }

  document.addEventListener('mouseover', function (e) {
    if (!e.target.closest) return;
    var navRoot = rootFromNavLink(e.target);
    if (navRoot) { clearTimeout(timer); reset(navRoot); return; }

    var tab = e.target.closest('[data-fye-jtab]');
    if (!tab || tab.getAttribute('aria-selected') === 'true') return;
    if (e.relatedTarget && tab.contains(e.relatedTarget)) return;
    var root = tab.closest('[data-fye-jtabs]');
    if (!root) return;
    clearTimeout(timer);
    timer = setTimeout(function () {
      select(root, tab.getAttribute('data-fye-jtab'), false);
    }, INTENT_MS);
  });

  document.addEventListener('mouseout', function (e) {
    if (!e.target.closest) return;
    var tab = e.target.closest('[data-fye-jtab]');
    if (tab && !(e.relatedTarget && tab.contains(e.relatedTarget))) clearTimeout(timer);
  });

  document.addEventListener('focusin', function (e) {
    var navRoot = e.target.closest ? rootFromNavLink(e.target) : null;
    if (navRoot) reset(navRoot);
  });

  document.addEventListener('click', function (e) {
    var tab = e.target.closest ? e.target.closest('[data-fye-jtab]') : null;
    if (!tab) return;
    e.preventDefault();
    var root = tab.closest('[data-fye-jtabs]');
    if (root) select(root, tab.getAttribute('data-fye-jtab'), false);
  });

  document.addEventListener('keydown', function (e) {
    var tab = e.target.closest ? e.target.closest('[data-fye-jtab]') : null;
    if (!tab) return;
    var root = tab.closest('[data-fye-jtabs]');
    if (!root) return;
    var tabs = Array.prototype.slice.call(root.querySelectorAll('[data-fye-jtab]'));
    var i = tabs.indexOf(tab);
    var n = null;
    if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = tabs.length - 1;
    if (n === null) return;
    e.preventDefault();
    select(root, tabs[n].getAttribute('data-fye-jtab'), true);
  });
})();


/* ============================================================================
   RINGS THIS STONE FITS: 22/12/2026
   ----------------------------------------------------------------------------
   sections/fye-stone-rings.liquid holds the reasoning. In short: read the
   shape's settings from templates/collection.fye-fits.liquid, keep those whose
   carat window holds this stone, show up to 12, one per design with the
   styles mixed. Nothing fits: show the "Let us design a ring" band instead.

   Fetched only when the row is within 800px of the screen. Every page of the
   feed is needed before choosing, or the choice would favour whatever the
   collection happens to list first; round is the largest at four pages.

   NO Accept HEADER, for the reason given at the diamond picker's feed above.
   ========================================================================== */
(function stoneRings() {
  'use strict';

  /* solitaire, solitaire with set shoulders, halo, trilogy, hidden halo, rest */
  function bucketOf(r) {
    var style = String(r.y || '').toLowerCase();
    var set = /diamond|pav|channel|accent|grain/i.test(String(r.d || ''));
    if (style.indexOf('trilogy') > -1) return 3;
    if (style.indexOf('hidden') > -1) return 4;
    if (style.indexOf('halo') > -1) return 2;
    if (style.indexOf('solitaire') > -1) return set ? 1 : 0;
    return 5;
  }

  /* A ring family is listed once per centre size, so the title up to its first
     comma is the design. Within a design, the listing whose window sits
     closest around the stone wins; most windows open at 0.8 of the size the
     ring was drawn for. A second ring of the same design is used only when
     there are not enough designs to fill the row. */
  function pick(rings, shape, ct, yellow, limit) {
    var groups = {};
    var order = [];
    rings.forEach(function (r) {
      var lo = parseFloat(r.a);
      var hi = parseFloat(r.b);
      if (!r.o || !(lo > 0) || !(hi > 0) || ct < lo || ct > hi) return;
      var shapes = String(r.s).toLowerCase().split(',').map(function (x) { return x.trim(); });
      if (shapes.indexOf(shape) < 0) return;
      /* -fy- is the yellow diamond version of a ring. */
      if (!yellow && /-fy(-|$)/.test(r.h)) return;
      var key = String(r.t).split(',')[0].trim().toLowerCase();
      if (!groups[key]) { groups[key] = []; order.push(key); }
      groups[key].push({ r: r, lo: lo, hi: hi, off: Math.abs(lo / 0.8 - ct) });
    });

    var buckets = [[], [], [], [], [], []];
    order.forEach(function (key) {
      var best = groups[key].reduce(function (a, b) { return b.off < a.off ? b : a; });
      groups[key].filter(function (g) { return g.lo === best.lo && g.hi === best.hi; })
        .forEach(function (g, i) { g.n = i; buckets[bucketOf(g.r)].push(g); });
    });
    buckets.forEach(function (b) { b.sort(function (x, y) { return (x.n - y.n) || (x.off - y.off); }); });

    var out = [];
    var left = true;
    while (left && out.length < limit) {
      left = false;
      buckets.forEach(function (b) {
        if (b.length && out.length < limit) { out.push(b.shift().r); left = true; }
      });
    }
    return out;
  }

  function page(feed, n) {
    return fetch(feed + '?view=fye-fits&page=' + n).then(function (r) {
      if (!r.ok) throw new Error('feed ' + r.status);
      return r.json();
    });
  }

  function everyRing(feed) {
    return page(feed, 1).then(function (first) {
      var rest = [];
      for (var n = 2; n <= first.pages; n++) rest.push(page(feed, n));
      return Promise.all(rest).then(function (pages) {
        return pages.reduce(function (all, p) { return all.concat(p.rings); }, first.rings);
      });
    });
  }

  function money(p) {
    var pounds = p / 100;
    return '\u00a3' + pounds.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  /* The same encoding fye-wishlist.js writes and CONFIGURED LINKS reads. */
  function withStone(url, stone) {
    var raw = window.btoa(unescape(encodeURIComponent(JSON.stringify({ centre: { mode: 'required', stone: stone } }))));
    return url + '?fyec=' + raw.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function card(sect, r, stone) {
    var el = sect.querySelector('[data-fye-fits-card]').content.firstElementChild.cloneNode(true);
    var url = stone ? withStone(r.u, stone) : r.u;
    var link = el.querySelector('[data-fits-link]');
    link.href = url;
    link.setAttribute('data-fye-item', r.id);
    link.setAttribute('data-fye-item-name', r.t);
    link.setAttribute('data-fye-item-price', r.p / 100);
    el.querySelector('[data-fits-img]').src = r.i;
    el.querySelector('[data-fits-name]').textContent = r.t;
    el.querySelector('[data-fits-price]').textContent = money(r.p);
    var add = el.querySelector('[data-fits-add]');
    if (add) add.href = url;
    var ask = el.querySelector('[data-fits-ask]');
    if (ask) {
      ask.setAttribute('data-pdx-ask-ring', r.t);
      ask.setAttribute('data-pdx-ask-url', window.location.origin + r.u);
    }
    return el;
  }

  function nothingFits(sect) {
    sect.hidden = true;
    var band = document.querySelector('[data-fye-fits-none]');
    if (band) band.hidden = false;
    document.querySelectorAll('[data-fye-fits-jump]').forEach(function (a) { a.hidden = true; });
  }

  function fill(sect) {
    if (sect.__fyeFits) return;
    sect.__fyeFits = true;
    everyRing(sect.getAttribute('data-feed')).then(function (rings) {
      var found = pick(rings, sect.getAttribute('data-shape').toLowerCase(),
        parseFloat(sect.getAttribute('data-carat')), sect.getAttribute('data-yellow') === 'true',
        parseInt(sect.getAttribute('data-max'), 10) || 12);
      if (!found.length) { nothingFits(sect); return; }
      var island = sect.querySelector('[data-fye-fits-stone]');
      var stone = island ? JSON.parse(island.textContent) : null;
      var grid = sect.querySelector('[data-fye-fits-grid]');
      found.forEach(function (r) { grid.appendChild(card(sect, r, stone)); });
      if (found.length === 1) {
        var h = sect.querySelector('h2');
        var intro = sect.querySelector('h2 + p');
        if (h) h.textContent = sect.getAttribute('data-one-heading');
        if (intro) intro.textContent = sect.getAttribute('data-one-intro');
      }
    }).catch(function () {
      /* The heading, the stone and "See all oval settings" still stand. */
      sect.__fyeFits = false;
    });
  }

  function watch() {
    document.querySelectorAll('[data-fye-fits]').forEach(function (sect) {
      if (!('IntersectionObserver' in window)) { fill(sect); return; }
      var io = new IntersectionObserver(function (seen) {
        if (!seen.some(function (s) { return s.isIntersecting; })) return;
        io.disconnect();
        fill(sect);
      }, { rootMargin: '800px 0px' });
      io.observe(sect);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch);
  else watch();
  document.addEventListener('shopify:section:load', watch);
})();

/* ==========================================================================
   El Punto Repostero · Catálogo público (index.html)
   - Pantalla de bienvenida Full Hero (logo + botón Ingresar)
   - Carrusel de hasta 5 imágenes cada 3 segundos (editable desde Admin)
   - Modo claro (blanco) siempre predeterminado + modo oscuro opcional arriba
   ========================================================================== */
(function () {
  'use strict';

  var U = window.PRUtils;
  var S = window.PRStore;
  var BCV = window.BCVService;

  var SLIDE_INTERVAL_MS = 3000;

  var ui = {
    welcomeDismissed: false,
    category: 'all',
    brand: '',
    search: '',
    sort: 'featured',
    onlyAvailable: false,
    selectedVariants: {},
    cart: [],
    heroIndex: 0,
    heroTimer: null,
    heroPaused: false,
    lastMapsUrl: '',
    quickView: { productId: null, variantId: null, qty: 1 },
    checkout: { deliveryMode: 'pickup', zone: '', name: '', phone: '', payment: '', notes: '' },
    lastOrder: null,
    megaOpen: false,
    sheetOpen: false,
    cartOpen: false
  };

  function $(id) { return document.getElementById(id); }

  /* ---------------- Datos activos ---------------- */
  function activeCategories() {
    return (S.state.categories || []).filter(function (c) { return c.active !== false; })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  }
  function activeBrands() {
    return (S.state.brands || []).filter(function (b) { return b.active !== false; })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  }
  function activeSlides() {
    var list = (S.state.banners || []).filter(function (b) {
      if (b.active === false) return false;
      return !!(b.imageDesktop || b.imageMobile);
    }).sort(function (a, b) { return (a.order || 0) - (b.order || 0); }).slice(0, 5);
    if (list.length) return list;
    return (window.INITIAL_BANNERS || []).slice(0, 5);
  }
  function activeProducts() {
    var catActive = {};
    activeCategories().forEach(function (c) { catActive[c.id] = true; });
    return (S.state.products || []).filter(function (p) {
      return p.active !== false && (!p.categoryId || catActive[p.categoryId] || !activeCategories().length);
    }).sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  }
  function findCategory(id) {
    return (S.state.categories || []).filter(function (c) { return c.id === id; })[0] || null;
  }
  function findBrand(id) {
    return (S.state.brands || []).filter(function (b) { return b.id === id; })[0] || null;
  }
  function findProduct(id) {
    return (S.state.products || []).filter(function (p) { return p.id === id; })[0] || null;
  }
  function selectedVariantFor(p) {
    var vs = (p && p.variants) || [];
    var chosen = ui.selectedVariants[p.id];
    for (var i = 0; i < vs.length; i++) if (vs[i].id === chosen) return vs[i];
    var def = U.defaultVariant(p);
    if (def) ui.selectedVariants[p.id] = def.id;
    return def;
  }

  /* ---------------- Full Hero de Bienvenida ---------------- */
  function dismissWelcome(instant) {
    if (ui.welcomeDismissed) return;
    ui.welcomeDismissed = true;
    document.body.classList.remove('welcome-active');
    var el = $('welcome-hero');
    if (!el) return;
    if (instant) {
      el.hidden = true;
    } else {
      el.classList.add('is-leaving');
      setTimeout(function () { el.hidden = true; }, 430);
    }
    window.scrollTo({ top: 0 });
    startHeroAutoplay();
  }

  /* ---------------- Respaldo de imágenes faltantes ---------------- */
  function setupImageFallbackHandler() {
    document.addEventListener('error', function (e) {
      var img = e.target;
      if (!img || img.tagName !== 'IMG') return;
      var kind = img.getAttribute('data-fb-kind');
      if (kind === 'product') {
        var wrap = img.parentElement;
        if (wrap) {
          var ph = document.createElement('div');
          ph.innerHTML = U.placeholderHtml(img.getAttribute('data-fb-label') || 'Repostería', img.getAttribute('data-fb-icon') || 'cupcake');
          wrap.replaceChild(ph.firstChild, img);
        }
      } else if (kind === 'brand') {
        var card = img.closest('.brand-card');
        if (card) {
          var bname = img.getAttribute('data-fb-label') || 'Marca';
          card.innerHTML = '<div class="brand-wordmark"><span class="brand-wordmark-name">' + U.escapeHtml(bname) + '</span><span class="brand-wordmark-sub">Marca aliada</span></div>';
        }
      }
    }, true);
  }

  /* ---------------- Horario y tasa BCV ---------------- */
  function renderStoreStatus() {
    var cfg = S.getConfig();
    var st = U.getOpenStatus(cfg.schedule, cfg.timezone);

    var pill = $('top-status');
    if (pill) pill.classList.toggle('is-open', st.open);
    if ($('top-status-label')) $('top-status-label').textContent = st.label;
    if ($('top-status-detail')) $('top-status-detail').textContent = st.detail;

    var wStatus = $('welcome-status');
    if (wStatus) wStatus.classList.toggle('is-open', st.open);
    if ($('welcome-status-text')) $('welcome-status-text').textContent = st.text;

    var cBadge = $('contact-status-badge');
    if (cBadge) {
      cBadge.classList.toggle('is-open', st.open);
      cBadge.textContent = st.text;
    }
  }

  function renderBcvBar() {
    var st = BCV.getStatus();
    var valEl = $('bcv-value');
    var srcEl = $('bcv-source');
    var btn = $('bcv-refresh');
    if (btn) btn.classList.toggle('is-spinning', !!st.loading);

    var wBcv = $('welcome-bcv-text');
    if (U.isValidRate(st.rate)) {
      if (valEl) valEl.textContent = U.formatBs(st.rate);
      if (srcEl) {
        srcEl.textContent = st.sourceLabel;
        srcEl.classList.toggle('is-live', st.source === 'live');
        srcEl.hidden = false;
      }
      if (wBcv) wBcv.textContent = 'Tasa BCV: ' + U.formatBs(st.rate);
    } else {
      if (valEl) valEl.textContent = 'Por confirmar';
      if (srcEl) srcEl.hidden = true;
      if (wBcv) wBcv.textContent = 'Precios en USD y Bs.';
    }
  }

  function priceBsText(usd) {
    var txt = BCV.formatBs(usd);
    return txt || 'Tasa Bs. por confirmar';
  }

  /* ---------------- Identidad, contacto y mapa ---------------- */
  function renderBrandIdentity() {
    var cfg = S.getConfig();
    var waHref = 'https://wa.me/' + String(cfg.whatsappNumber || '584249230730').replace(/\D/g, '');
    var name = cfg.storeName || 'El Punto Repostero';
    if ($('header-store-name')) $('header-store-name').textContent = name;
    if ($('header-store-sub')) $('header-store-sub').textContent = (cfg.storeSubtitle || 'Cake Shop') + ' · Puerto Ordaz';
    if ($('header-wa-link')) $('header-wa-link').href = waHref;
    if ($('float-wa-link')) $('float-wa-link').href = waHref;
    if ($('footer-store-name')) $('footer-store-name').textContent = name;
    if ($('footer-store-desc')) $('footer-store-desc').textContent = cfg.storeTagline || 'Insumos de repostería al detal y al mayor en Puerto Ordaz.';
    if ($('footer-copy')) $('footer-copy').textContent = '© ' + new Date().getFullYear() + ' ' + name + ' · Puerto Ordaz, Venezuela';

    var igUrl = U.safeUrl(cfg.instagramUrl) || 'https://www.instagram.com/elpuntoreposteropzo/';
    var ttUrl = U.safeUrl(cfg.tiktokUrl) || 'https://www.tiktok.com/@elpuntoreposteropzo';
    var cards = $('contact-cards');
    if (cards) {
      cards.innerHTML =
        '<a class="contact-item" href="' + U.escapeHtml(waHref) + '" target="_blank" rel="noopener noreferrer">' +
          '<span class="contact-ico is-wa">' + U.icon('whatsapp') + '</span>' +
          '<span class="contact-info"><span class="contact-label">WhatsApp · Pedidos y consultas</span><span class="contact-val tabular">' + U.escapeHtml(cfg.whatsappDisplay || '+58 424-923-0730') + '</span></span>' +
        '</a>' +
        '<a class="contact-item" href="' + U.escapeHtml(igUrl) + '" target="_blank" rel="noopener noreferrer">' +
          '<span class="contact-ico">' + U.icon('instagram') + '</span>' +
          '<span class="contact-info"><span class="contact-label">Instagram</span><span class="contact-val">' + U.escapeHtml(cfg.instagramHandle || '@elpuntoreposteropzo') + '</span></span>' +
        '</a>' +
        '<a class="contact-item" href="' + U.escapeHtml(ttUrl) + '" target="_blank" rel="noopener noreferrer">' +
          '<span class="contact-ico is-dark">' + U.icon('tiktok') + '</span>' +
          '<span class="contact-info"><span class="contact-label">TikTok</span><span class="contact-val">' + U.escapeHtml(cfg.tiktokHandle || '@elpuntoreposteropzo') + '</span></span>' +
        '</a>';
    }

    var sList = $('schedule-list');
    if (sList) {
      var rows = U.scheduleSummary(cfg.schedule);
      sList.innerHTML = rows.map(function (r) {
        return '<div class="schedule-row' + (r.closed ? ' is-closed' : '') + '"><span>' + U.escapeHtml(r.days) + '</span><span>' + U.escapeHtml(r.hours) + '</span></div>';
      }).join('');
    }

    var maps = cfg.maps || {};
    var embedUrl = U.safeUrl(maps.embedUrl) || 'https://www.google.com/maps?q=Puerto+Ordaz,+Bolivar,+Venezuela&output=embed';
    var iframe = $('maps-iframe');
    if (iframe && ui.lastMapsUrl !== embedUrl) {
      ui.lastMapsUrl = embedUrl;
      iframe.src = embedUrl;
    }
    var addrEl = $('maps-address');
    if (addrEl) addrEl.innerHTML = U.icon('pin') + '<span>' + U.escapeHtml(maps.addressText || cfg.city || 'Puerto Ordaz, Estado Bolívar, Venezuela') + '</span>';
    var linkEl = $('maps-open-link');
    if (linkEl) linkEl.href = U.safeUrl(maps.mapsLink) || 'https://www.google.com/maps/search/?api=1&query=Puerto+Ordaz,+Bolivar,+Venezuela';

    var noticeEl = $('maps-pending-notice');
    if (noticeEl) {
      if (maps.showPendingNotice && maps.pendingNotice) {
        noticeEl.textContent = maps.pendingNotice;
        noticeEl.hidden = false;
      } else {
        noticeEl.hidden = true;
      }
    }
  }

  /* ---------------- Carrusel fotográfico (hasta 5 imágenes · 3 segundos) ---------------- */
  var renderedSlideSig = '';

  function renderShowcase(rebuildImages) {
    var slides = activeSlides();
    var sec = $('showcase-section');
    if (!slides.length) {
      if (sec) sec.hidden = true;
      return;
    }
    if (sec) sec.hidden = false;
    if (ui.heroIndex >= slides.length) ui.heroIndex = 0;

    var sig = slides.map(function (s) { return s.id + ':' + (s.imageDesktop || s.imageMobile || ''); }).join('|');
    var host = $('showcase-slides');
    if (host && (rebuildImages || sig !== renderedSlideSig)) {
      renderedSlideSig = sig;
      host.innerHTML = slides.map(function (s, idx) {
        var raw = (window.innerWidth < 768 && s.imageMobile) ? s.imageMobile : (s.imageDesktop || s.imageMobile || '');
        var src = U.safeUrl(U.resolveAsset(raw));
        return '<div class="showcase-slide' + (idx === ui.heroIndex ? ' is-active' : '') + '" data-slide-idx="' + idx + '">' +
          '<img src="' + U.escapeHtml(src) + '" alt="' + U.escapeHtml(s.title || 'Producto destacado') + '"' + (idx > 0 ? ' loading="lazy"' : '') + ' decoding="async">' +
        '</div>';
      }).join('');
    } else if (host) {
      host.querySelectorAll('.showcase-slide').forEach(function (el, idx) {
        el.classList.toggle('is-active', idx === ui.heroIndex);
      });
    }

    var cur = slides[ui.heroIndex];
    var overlay = $('showcase-overlay');
    if (overlay && cur) {
      var hasText = !!(cur.kicker || cur.title || cur.subtitle);
      var ctaHref = U.safeUrl(cur.ctaHref) || '#catalogo';
      overlay.innerHTML =
        (hasText
          ? '<div class="showcase-text">' +
              (cur.kicker ? '<span class="showcase-kicker">' + U.escapeHtml(cur.kicker) + '</span>' : '') +
              (cur.title ? '<h2 class="showcase-title">' + U.escapeHtml(cur.title) + '</h2>' : '') +
              (cur.subtitle ? '<p class="showcase-sub">' + U.escapeHtml(cur.subtitle) + '</p>' : '') +
            '</div>'
          : '<div></div>') +
        (cur.ctaLabel
          ? '<a class="btn showcase-cta" data-hero-cta href="' + U.escapeHtml(ctaHref) + '">' + U.escapeHtml(cur.ctaLabel) + '</a>'
          : '');
    }

    var nav = $('showcase-nav');
    if (nav) nav.hidden = slides.length <= 1;

    var dots = $('hero-dots');
    if (dots) {
      dots.innerHTML = slides.map(function (b, idx) {
        return '<button type="button" class="hero-dot' + (idx === ui.heroIndex ? ' is-active' : '') +
          '" data-hero-dot="' + idx + '" aria-label="Imagen ' + (idx + 1) + '" aria-selected="' + (idx === ui.heroIndex ? 'true' : 'false') + '"></button>';
      }).join('');
    }
    var cnt = $('showcase-counter');
    if (cnt) {
      cnt.textContent = (ui.heroIndex + 1) + ' / ' + slides.length;
      cnt.hidden = slides.length <= 1;
    }

    restartProgressBar(slides.length > 1 && !ui.heroPaused);
  }

  function restartProgressBar(run) {
    var bar = $('showcase-progress-bar');
    if (!bar) return;
    bar.classList.remove('is-running');
    void bar.offsetWidth;
    if (run) bar.classList.add('is-running');
  }

  function stepHero(delta) {
    var n = activeSlides().length;
    if (n <= 1) return;
    ui.heroIndex = (ui.heroIndex + delta + n) % n;
    renderShowcase(false);
  }

  function startHeroAutoplay() {
    clearInterval(ui.heroTimer);
    if (activeSlides().length <= 1) return;
    restartProgressBar(!ui.heroPaused);
    ui.heroTimer = setInterval(function () {
      if (!ui.heroPaused && activeSlides().length > 1 && !document.hidden && ui.welcomeDismissed) {
        stepHero(1);
      }
    }, SLIDE_INTERVAL_MS);
  }

  /* ---------------- Categorías ---------------- */
  function categoryCounts() {
    var counts = { all: 0 };
    activeProducts().forEach(function (p) {
      counts.all++;
      if (p.categoryId) counts[p.categoryId] = (counts[p.categoryId] || 0) + 1;
    });
    return counts;
  }

  function renderCategoryMenus() {
    var cats = activeCategories();
    var counts = categoryCounts();

    var strip = $('cat-strip');
    if (strip) {
      var html = '<button type="button" class="cat-chip' + (ui.category === 'all' ? ' is-active' : '') + '" data-cat="all" role="tab" aria-selected="' + (ui.category === 'all') + '">' +
        U.icon('grid') + '<span>Todo</span><span class="cat-chip-cnt tabular">' + (counts.all || 0) + '</span></button>';
      cats.forEach(function (c) {
        var on = ui.category === c.id;
        html += '<button type="button" class="cat-chip' + (on ? ' is-active' : '') + '" data-cat="' + U.escapeHtml(c.id) + '" role="tab" aria-selected="' + on + '">' +
          U.icon(c.icon || 'tag') + '<span>' + U.escapeHtml(c.name) + '</span><span class="cat-chip-cnt tabular">' + (counts[c.id] || 0) + '</span></button>';
      });
      strip.innerHTML = html;
    }

    var mega = $('mega-grid');
    if (mega) {
      mega.innerHTML = cats.map(function (c) {
        return '<button type="button" class="mega-item" data-mega-cat="' + U.escapeHtml(c.id) + '">' +
          '<span class="mega-ico">' + U.icon(c.icon || 'tag') + '</span>' +
          '<span class="mega-item-body">' +
            '<span class="mega-item-top"><span class="mega-item-name">' + U.escapeHtml(c.name) + '</span><span class="mega-item-count tabular">' + (counts[c.id] || 0) + '</span></span>' +
            (c.description ? '<span class="mega-item-desc">' + U.escapeHtml(c.description) + '</span>' : '') +
          '</span></button>';
      }).join('');
    }

    var sheetBody = $('mobile-sheet-body');
    if (sheetBody) {
      sheetBody.innerHTML =
        '<div>' +
          '<div class="qv-section-label">Navegación</div>' +
          '<div class="sheet-links">' +
            '<a class="sheet-link" data-sheet-nav href="#inicio">' + U.icon('home') + '<span>Destacados</span></a>' +
            '<a class="sheet-link" data-sheet-nav href="#catalogo">' + U.icon('grid') + '<span>Catálogo</span></a>' +
            '<a class="sheet-link" data-sheet-nav href="#marcas">' + U.icon('tag') + '<span>Marcas</span></a>' +
            '<a class="sheet-link" data-sheet-nav href="#contacto">' + U.icon('pin') + '<span>Ubicación</span></a>' +
          '</div>' +
        '</div>' +
        '<div>' +
          '<div class="qv-section-label">Categorías</div>' +
          '<div class="sheet-cats">' +
            '<button type="button" class="sheet-cat-btn' + (ui.category === 'all' ? ' is-active' : '') + '" data-sheet-cat="all">' +
              '<span class="sheet-cat-left">' + U.icon('grid') + '<span>Todo el catálogo</span></span>' +
              '<span class="mega-item-count tabular">' + (counts.all || 0) + '</span>' +
            '</button>' +
            cats.map(function (c) {
              return '<button type="button" class="sheet-cat-btn' + (ui.category === c.id ? ' is-active' : '') + '" data-sheet-cat="' + U.escapeHtml(c.id) + '">' +
                '<span class="sheet-cat-left">' + U.icon(c.icon || 'tag') + '<span>' + U.escapeHtml(c.name) + '</span></span>' +
                '<span class="mega-item-count tabular">' + (counts[c.id] || 0) + '</span>' +
              '</button>';
            }).join('') +
          '</div>' +
        '</div>';
    }
  }

  function renderBrandFilterSelect() {
    var sel = $('brand-filter');
    if (!sel) return;
    var brands = activeBrands();
    sel.innerHTML = '<option value="">Todas las marcas</option>' + brands.map(function (b) {
      return '<option value="' + U.escapeHtml(b.id) + '"' + (ui.brand === b.id ? ' selected' : '') + '>' + U.escapeHtml(b.name) + '</option>';
    }).join('');
  }

  /* ---------------- Catálogo y productos ---------------- */
  function filteredProducts() {
    var q = U.normalizeText(ui.search);
    var list = activeProducts().filter(function (p) {
      if (ui.category !== 'all' && p.categoryId !== ui.category) return false;
      if (ui.brand && p.brandId !== ui.brand) return false;
      if (ui.onlyAvailable && U.productStock(p) === 'out') return false;
      if (q) {
        var cat = findCategory(p.categoryId);
        var brand = findBrand(p.brandId);
        var varTxt = (p.variants || []).map(function (v) { return v.label || ''; }).join(' ');
        var hay = U.normalizeText([p.name, p.description, cat && cat.name, brand && brand.name, varTxt].join(' '));
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    if (ui.sort === 'price-asc') {
      list.sort(function (a, b) { return U.priceRange(a).min - U.priceRange(b).min; });
    } else if (ui.sort === 'price-desc') {
      list.sort(function (a, b) { return U.priceRange(b).min - U.priceRange(a).min; });
    } else if (ui.sort === 'name-asc') {
      list.sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || ''), 'es'); });
    } else {
      list.sort(function (a, b) {
        var fa = a.featured ? 0 : 1, fb = b.featured ? 0 : 1;
        if (fa !== fb) return fa - fb;
        return (a.order || 0) - (b.order || 0);
      });
    }
    return list;
  }

  function stockBadgeHtml(status) {
    if (status === 'out') return '<span class="badge badge-out">Agotado</span>';
    if (status === 'low') return '<span class="badge badge-low">Quedan pocas</span>';
    return '<span class="badge badge-ok">Disponible</span>';
  }
  function extraBadgeHtml(p) {
    var b = (p.badges || [])[0];
    var def = b && U.BADGES[b];
    return def ? '<span class="badge badge-' + def.cls + '">' + U.escapeHtml(def.label) + '</span>' : '';
  }
  function productMediaHtml(p, cat) {
    var src = p.image ? U.safeUrl(U.resolveAsset(p.image)) : '';
    var label = (cat && cat.name) || 'Repostería';
    var ico = (cat && cat.icon) || 'cupcake';
    if (!src) return U.placeholderHtml(label, ico);
    return '<img src="' + U.escapeHtml(src) + '" alt="' + U.escapeHtml(p.name) +
      '" loading="lazy" decoding="async" data-fb-kind="product" data-fb-label="' + U.escapeHtml(label) + '" data-fb-icon="' + U.escapeHtml(ico) + '">';
  }

  function cartQtyOf(productId, variantId) {
    for (var i = 0; i < ui.cart.length; i++) {
      if (ui.cart[i].productId === productId && ui.cart[i].variantId === variantId) return ui.cart[i].qty;
    }
    return 0;
  }

  function renderCardAction(p, v) {
    var st = U.variantStock(v);
    if (st === 'out') return '<button type="button" class="card-add-btn" disabled>Agotado</button>';
    var inCart = cartQtyOf(p.id, v.id);
    if (inCart > 0) {
      var max = U.maxQty(v);
      return '<div class="qty-stepper" aria-label="Cantidad en tu pedido">' +
        '<button type="button" data-step="-1" data-pid="' + U.escapeHtml(p.id) + '" data-vid="' + U.escapeHtml(v.id) + '" aria-label="Quitar uno">' + U.icon('minus') + '</button>' +
        '<span class="tabular">' + inCart + '</span>' +
        '<button type="button" data-step="1" data-pid="' + U.escapeHtml(p.id) + '" data-vid="' + U.escapeHtml(v.id) + '"' + (inCart >= max ? ' disabled' : '') + ' aria-label="Agregar uno">' + U.icon('plus') + '</button>' +
      '</div>';
    }
    return '<button type="button" class="card-add-btn" data-add-pid="' + U.escapeHtml(p.id) + '" data-add-vid="' + U.escapeHtml(v.id) + '">' + U.icon('plus') + '<span>Agregar</span></button>';
  }

  function renderProductCard(p) {
    var cat = findCategory(p.categoryId);
    var brand = findBrand(p.brandId);
    var v = selectedVariantFor(p);
    var vs = p.variants || [];
    var st = U.variantStock(v);
    var metaParts = [];
    if (cat) metaParts.push(cat.name);
    if (brand) metaParts.push(brand.name);

    var varHtml = '';
    if (vs.length > 4) {
      varHtml = '<select class="var-select" data-var-select="' + U.escapeHtml(p.id) + '" aria-label="Elegir presentación">' +
        vs.map(function (it) {
          var vst = U.variantStock(it);
          return '<option value="' + U.escapeHtml(it.id) + '"' + (v && it.id === v.id ? ' selected' : '') + '>' +
            U.escapeHtml(it.label) + (vst === 'out' ? ' (Agotado)' : '') + '</option>';
        }).join('') + '</select>';
    } else if (vs.length > 1) {
      varHtml = '<div class="card-variants">' + vs.map(function (it) {
        var vst = U.variantStock(it);
        return '<button type="button" class="var-pill' + (v && it.id === v.id ? ' is-selected' : '') + (vst === 'out' ? ' is-var-out' : '') +
          '" data-var-pid="' + U.escapeHtml(p.id) + '" data-var-id="' + U.escapeHtml(it.id) + '">' + U.escapeHtml(it.label) + '</button>';
      }).join('') + '</div>';
    } else if (v && v.label) {
      varHtml = '<div class="card-single-var">' + U.escapeHtml(v.label) + '</div>';
    }

    var usd = v ? v.priceUsd : 0;
    return '<article class="product-card' + (st === 'out' ? ' is-out' : '') + '" data-card-id="' + U.escapeHtml(p.id) + '">' +
      '<div class="card-media" data-qv="' + U.escapeHtml(p.id) + '">' +
        productMediaHtml(p, cat) +
        '<div class="card-badges">' + stockBadgeHtml(st) + extraBadgeHtml(p) + '</div>' +
      '</div>' +
      '<div class="card-body">' +
        '<div class="card-meta">' + U.escapeHtml(metaParts.join(' · ') || 'Repostería') + '</div>' +
        '<h3 class="card-title" data-qv="' + U.escapeHtml(p.id) + '">' + U.escapeHtml(p.name) + '</h3>' +
        varHtml +
        '<div class="card-foot">' +
          '<div class="price-stack">' +
            '<span class="price-usd tabular">' + U.escapeHtml(U.formatUsd(usd)) + '</span>' +
            '<span class="price-bs tabular">' + U.escapeHtml(priceBsText(usd)) + '</span>' +
          '</div>' +
          renderCardAction(p, v) +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function renderCatalog() {
    var list = filteredProducts();
    var grid = $('product-grid');
    var countEl = $('results-count');
    var clearBtn = $('clear-filters-btn');
    var hasFilter = ui.category !== 'all' || !!ui.brand || !!ui.search.trim() || ui.onlyAvailable || ui.sort !== 'featured';

    if (countEl) countEl.textContent = 'Mostrando ' + list.length + (list.length === 1 ? ' producto' : ' productos');
    if (clearBtn) clearBtn.hidden = !hasFilter;
    if ($('search-clear')) $('search-clear').hidden = !ui.search;
    if ($('avail-label')) $('avail-label').classList.toggle('is-checked', ui.onlyAvailable);

    if (!grid) return;
    if (!list.length) {
      grid.innerHTML = '<div class="empty-state">' + U.icon('search') +
        '<h3>No encontramos productos</h3>' +
        '<p>Prueba con otra palabra o quita los filtros activos para ver todo el catálogo.</p>' +
        '<button type="button" class="btn btn-primary btn-sm" id="empty-reset-btn">Ver todos los productos</button>' +
      '</div>';
      return;
    }
    grid.innerHTML = list.map(renderProductCard).join('');
  }

  function refreshSingleCard(productId) {
    var p = findProduct(productId);
    var oldCard = document.querySelector('[data-card-id="' + CSS.escape(productId) + '"]');
    if (!p || !oldCard) { renderCatalog(); return; }
    var v = selectedVariantFor(p);
    var st = U.variantStock(v);
    oldCard.classList.toggle('is-out', st === 'out');

    var badges = oldCard.querySelector('.card-badges');
    if (badges) badges.innerHTML = stockBadgeHtml(st) + extraBadgeHtml(p);

    oldCard.querySelectorAll('.var-pill').forEach(function (btn) {
      btn.classList.toggle('is-selected', btn.getAttribute('data-var-id') === (v && v.id));
    });
    var sel = oldCard.querySelector('.var-select');
    if (sel && v) sel.value = v.id;

    var usd = v ? v.priceUsd : 0;
    var uEl = oldCard.querySelector('.price-usd');
    var bEl = oldCard.querySelector('.price-bs');
    if (uEl) uEl.textContent = U.formatUsd(usd);
    if (bEl) bEl.textContent = priceBsText(usd);

    var foot = oldCard.querySelector('.card-foot');
    if (foot) {
      var prevCtrl = foot.querySelector('.card-add-btn, .qty-stepper');
      if (prevCtrl) prevCtrl.remove();
      foot.insertAdjacentHTML('beforeend', renderCardAction(p, v));
    }
  }

  /* ---------------- Marcas que vendemos ---------------- */
  function renderBrandsSection() {
    var grid = $('brands-grid');
    var section = $('marcas');
    var brands = activeBrands();
    if (!grid || !section) return;
    if (!brands.length) { section.hidden = true; return; }
    section.hidden = false;

    var counts = {};
    activeProducts().forEach(function (p) { if (p.brandId) counts[p.brandId] = (counts[p.brandId] || 0) + 1; });

    grid.innerHTML = brands.map(function (b) {
      var hasProducts = (counts[b.id] || 0) > 0;
      var logoSrc = b.logo ? U.safeUrl(U.resolveAsset(b.logo)) : '';
      var inner = logoSrc
        ? '<img src="' + U.escapeHtml(logoSrc) + '" alt="' + U.escapeHtml(b.name) + '" loading="lazy" decoding="async" data-fb-kind="brand" data-fb-label="' + U.escapeHtml(b.name) + '">'
        : '<div class="brand-wordmark"><span class="brand-wordmark-name">' + U.escapeHtml(b.name) + '</span><span class="brand-wordmark-sub">Marca aliada</span></div>';
      var tag = hasProducts ? 'button type="button"' : 'div';
      var closeTag = hasProducts ? '</button>' : '</div>';
      return '<' + tag + ' class="brand-card' + (hasProducts ? ' is-clickable' : '') + '"' +
        (hasProducts ? ' data-brand-pick="' + U.escapeHtml(b.id) + '" title="Ver productos de ' + U.escapeHtml(b.name) + '"' : '') +
        '>' + inner + closeTag;
    }).join('');
  }

  /* ---------------- Vista Rápida ---------------- */
  function openQuickView(productId) {
    var p = findProduct(productId);
    if (!p) return;
    var v = selectedVariantFor(p);
    ui.quickView = { productId: p.id, variantId: v ? v.id : null, qty: 1 };
    renderQuickView();
    var modal = $('qv-modal');
    if (modal) {
      modal.hidden = false;
      requestAnimationFrame(function () { modal.classList.add('is-open'); });
    }
    syncOverlayState();
  }

  function closeQuickView() {
    ui.quickView.productId = null;
    var modal = $('qv-modal');
    if (modal) {
      modal.classList.remove('is-open');
      setTimeout(function () { if (!ui.quickView.productId) modal.hidden = true; }, 220);
    }
    syncOverlayState();
  }

  function renderQuickView() {
    var box = $('qv-content');
    var p = findProduct(ui.quickView.productId);
    if (!box || !p) return;
    var cat = findCategory(p.categoryId);
    var brand = findBrand(p.brandId);
    var vs = p.variants || [];
    var v = vs.filter(function (x) { return x.id === ui.quickView.variantId; })[0] || U.defaultVariant(p);
    if (v) ui.quickView.variantId = v.id;
    var st = U.variantStock(v);
    var max = U.maxQty(v);
    if (ui.quickView.qty > max && max > 0) ui.quickView.qty = max;
    if (ui.quickView.qty < 1) ui.quickView.qty = 1;

    var cfg = S.getConfig();
    var usd = v ? v.priceUsd : 0;
    var waText = 'Hola, quiero consultar sobre: ' + p.name + (v && v.label ? ' (' + v.label + ')' : '') + ' — Precio: ' + U.formatUsd(usd) + '.';
    var waHref = 'https://wa.me/' + String(cfg.whatsappNumber || '584249230730').replace(/\D/g, '') + '?text=' + encodeURIComponent(waText);

    var metaItems = [];
    if (cat) metaItems.push(cat.name);
    if (brand) metaItems.push(brand.name);

    box.innerHTML =
      '<div class="qv-media">' +
        productMediaHtml(p, cat) +
        '<div class="card-badges">' + stockBadgeHtml(st) + extraBadgeHtml(p) + '</div>' +
      '</div>' +
      '<div class="qv-info">' +
        (metaItems.length ? '<div class="qv-meta">' + U.escapeHtml(metaItems.join(' · ')) + '</div>' : '') +
        '<h2 class="qv-title" id="qv-title">' + U.escapeHtml(p.name) + '</h2>' +
        (p.description ? '<p class="qv-desc">' + U.escapeHtml(p.description) + '</p>' : '') +
        '<div class="qv-price-box">' +
          '<span class="qv-price-usd tabular">' + U.escapeHtml(U.formatUsd(usd)) + '</span>' +
          '<span class="qv-price-bs tabular">' + U.escapeHtml(priceBsText(usd)) + '</span>' +
        '</div>' +
        (vs.length ? (
          '<div>' +
            '<div class="qv-section-label">Presentación</div>' +
            '<div class="qv-variants">' + vs.map(function (it) {
              var vst = U.variantStock(it);
              return '<button type="button" class="qv-var-btn' + (v && it.id === v.id ? ' is-selected' : '') + (vst === 'out' ? ' is-var-out' : '') +
                '" data-qv-var="' + U.escapeHtml(it.id) + '">' + U.escapeHtml(it.label) + '</button>';
            }).join('') + '</div>' +
          '</div>'
        ) : '') +
        (st !== 'out' ? (
          '<div class="qv-qty-row">' +
            '<span class="qv-section-label" style="margin:0">Cantidad</span>' +
            '<div class="qty-stepper">' +
              '<button type="button" data-qv-qty="-1"' + (ui.quickView.qty <= 1 ? ' disabled' : '') + ' aria-label="Disminuir">' + U.icon('minus') + '</button>' +
              '<span class="tabular">' + ui.quickView.qty + '</span>' +
              '<button type="button" data-qv-qty="1"' + (ui.quickView.qty >= max ? ' disabled' : '') + ' aria-label="Aumentar">' + U.icon('plus') + '</button>' +
            '</div>' +
            (typeof v.stockQty === 'number' && v.stockQty > 0 && v.stockQty <= 10 ? '<span class="card-meta tabular">Disponibles: ' + v.stockQty + '</span>' : '') +
          '</div>'
        ) : '') +
        '<div class="qv-actions">' +
          '<button type="button" class="btn btn-primary btn-block" id="qv-add-btn"' + (st === 'out' ? ' disabled' : '') + '>' +
            U.icon('cart') + '<span>' + (st === 'out' ? 'Presentación agotada' : 'Agregar al pedido · ' + U.formatUsd(usd * ui.quickView.qty)) + '</span>' +
          '</button>' +
          '<div class="qv-actions-row">' +
            '<a class="btn btn-wa btn-sm" href="' + U.escapeHtml(waHref) + '" target="_blank" rel="noopener noreferrer">' + U.icon('whatsapp') + '<span>Consultar por WhatsApp</span></a>' +
            '<button type="button" class="btn btn-secondary btn-sm" id="qv-copy-link">' + U.icon('link') + '<span>Compartir</span></button>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function productShareUrl(productId) {
    var base = window.location.href.split('?')[0].split('#')[0];
    return base + '?producto=' + encodeURIComponent(productId);
  }

  function checkDeepLink() {
    var id = null;
    try { id = new URLSearchParams(window.location.search).get('producto'); } catch (e) { /* noop */ }
    if (!id && window.location.hash) {
      var m = /^#producto=([^&]+)/.exec(window.location.hash);
      if (m) id = decodeURIComponent(m[1]);
    }
    if (id && findProduct(id)) {
      dismissWelcome(true);
      openQuickView(id);
    }
  }

  /* ---------------- Carrito y Pedido por WhatsApp ---------------- */
  function loadCart() {
    var saved = S.getCart();
    ui.cart = Array.isArray(saved) ? saved.filter(function (x) { return x && x.productId && x.variantId && x.qty > 0; }) : [];
    pruneCart();
  }
  function pruneCart() {
    ui.cart = ui.cart.filter(function (item) {
      var p = findProduct(item.productId);
      if (!p || p.active === false) return false;
      var v = (p.variants || []).filter(function (x) { return x.id === item.variantId; })[0];
      if (!v || U.variantStock(v) === 'out') return false;
      var max = U.maxQty(v);
      if (item.qty > max) item.qty = max;
      return item.qty > 0;
    });
    S.saveCart(ui.cart);
  }

  function cartLines() {
    var lines = [];
    ui.cart.forEach(function (item) {
      var p = findProduct(item.productId);
      if (!p) return;
      var v = (p.variants || []).filter(function (x) { return x.id === item.variantId; })[0];
      if (!v) return;
      lines.push({
        productId: p.id, variantId: v.id, product: p, variant: v,
        name: p.name, variantLabel: v.label || '', sku: v.sku || p.sku || '',
        priceUsd: U.round2(v.priceUsd), qty: item.qty, subtotalUsd: U.round2(U.round2(v.priceUsd) * item.qty)
      });
    });
    return lines;
  }

  function updateCartBadge(bump) {
    var totalQty = ui.cart.reduce(function (acc, x) { return acc + x.qty; }, 0);
    var badge = $('cart-count');
    if (!badge) return;
    badge.textContent = String(totalQty);
    badge.setAttribute('data-count', String(totalQty));
    if (bump && totalQty > 0) {
      badge.classList.remove('is-bump');
      void badge.offsetWidth;
      badge.classList.add('is-bump');
      setTimeout(function () { badge.classList.remove('is-bump'); }, 220);
    }
  }

  function addToCart(productId, variantId, deltaQty) {
    var p = findProduct(productId);
    if (!p) return;
    var v = (p.variants || []).filter(function (x) { return x.id === variantId; })[0];
    if (!v || U.variantStock(v) === 'out') {
      U.toast('Esta presentación está agotada', 'error');
      return;
    }
    var max = U.maxQty(v);
    var idx = -1;
    for (var i = 0; i < ui.cart.length; i++) {
      if (ui.cart[i].productId === productId && ui.cart[i].variantId === variantId) { idx = i; break; }
    }
    if (idx === -1) {
      if (deltaQty > 0) ui.cart.push({ productId: productId, variantId: variantId, qty: Math.min(max, deltaQty) });
    } else {
      var next = ui.cart[idx].qty + deltaQty;
      if (next > max) {
        ui.cart[idx].qty = max;
        U.toast('Es toda la cantidad disponible (' + max + ')');
      } else if (next <= 0) {
        ui.cart.splice(idx, 1);
      } else {
        ui.cart[idx].qty = next;
      }
    }
    ui.lastOrder = null;
    S.saveCart(ui.cart);
    updateCartBadge(deltaQty > 0);
    refreshSingleCard(productId);
    if (ui.cartOpen) renderCartDrawer();
  }

  function openCart() {
    ui.cartOpen = true;
    renderCartDrawer();
    var drawer = $('cart-drawer');
    if (drawer) { drawer.classList.add('is-open'); drawer.setAttribute('aria-hidden', 'false'); }
    syncOverlayState();
  }
  function closeCart() {
    ui.cartOpen = false;
    var drawer = $('cart-drawer');
    if (drawer) { drawer.classList.remove('is-open'); drawer.setAttribute('aria-hidden', 'true'); }
    syncOverlayState();
  }

  function renderCartDrawer() {
    var body = $('cart-body');
    var foot = $('cart-foot');
    if (!body || !foot) return;

    if (ui.lastOrder) {
      body.innerHTML =
        '<div class="order-done">' +
          '<div class="order-done-ico">' + U.icon('check') + '</div>' +
          '<h3>Pedido listo para enviar</h3>' +
          '<span class="order-code tabular">' + U.escapeHtml(ui.lastOrder.code) + '</span>' +
          '<p style="font-size:13.5px;color:var(--text-secondary)">Tu pedido ya quedó registrado en la tienda. Si WhatsApp no se abrió automáticamente, pulsa el botón verde.</p>' +
          '<pre class="order-msg-preview">' + U.escapeHtml(ui.lastOrder.message) + '</pre>' +
          '<div class="order-done-actions">' +
            '<a class="btn btn-wa btn-block" href="' + U.escapeHtml(ui.lastOrder.waUrl) + '" target="_blank" rel="noopener noreferrer">' + U.icon('whatsapp') + '<span>Abrir en WhatsApp</span></a>' +
            '<button type="button" class="btn btn-secondary btn-block" id="copy-order-msg">' + U.icon('copy') + '<span>Copiar mensaje del pedido</span></button>' +
            '<button type="button" class="btn btn-soft btn-block" id="clear-cart-after-order">' + U.icon('trash') + '<span>Vaciar carrito</span></button>' +
          '</div>' +
        '</div>';
      foot.innerHTML = '';
      foot.hidden = true;
      return;
    }

    var lines = cartLines();
    if (!lines.length) {
      body.innerHTML =
        '<div class="empty-state" style="margin-top:16px">' + U.icon('cart') +
          '<h3>Tu pedido está vacío</h3>' +
          '<p>Agrega los insumos que necesitas y envíalo directo por WhatsApp.</p>' +
          '<button type="button" class="btn btn-primary btn-sm" id="cart-browse-btn">Explorar catálogo</button>' +
        '</div>';
      foot.innerHTML = '';
      foot.hidden = true;
      return;
    }

    var cfg = S.getConfig();
    var methods = (cfg.paymentMethods && cfg.paymentMethods.length) ? cfg.paymentMethods : ['Pago Móvil', 'Efectivo USD', 'Transferencia', 'Punto de venta'];
    if (!ui.checkout.payment || methods.indexOf(ui.checkout.payment) === -1) ui.checkout.payment = methods[0];
    var deliv = (cfg.delivery && cfg.delivery.length) ? cfg.delivery : [
      { id: 'pickup', label: 'Retiro en tienda (Puerto Ordaz)', note: 'Sin costo' },
      { id: 'delivery', label: 'Delivery en Puerto Ordaz', note: 'Coordinar tarifa por WhatsApp' }
    ];

    var itemsHtml = lines.map(function (l) {
      var cat = findCategory(l.product.categoryId);
      var max = U.maxQty(l.variant);
      return '<div class="cart-item">' +
        '<div class="cart-thumb">' + productMediaHtml(l.product, cat) + '</div>' +
        '<div>' +
          '<div class="cart-item-name">' + U.escapeHtml(l.name) + '</div>' +
          (l.variantLabel ? '<div class="cart-item-var">' + U.escapeHtml(l.variantLabel) + '</div>' : '') +
          '<div class="cart-item-price tabular">' + U.escapeHtml(U.formatUsd(l.priceUsd)) + ' · ' + U.escapeHtml(priceBsText(l.priceUsd)) + '</div>' +
        '</div>' +
        '<div class="cart-item-right">' +
          '<span class="cart-line-sub tabular">' + U.escapeHtml(U.formatUsd(l.subtotalUsd)) + '</span>' +
          '<div class="qty-stepper" style="height:28px">' +
            '<button type="button" style="width:24px;height:24px" data-step="-1" data-pid="' + U.escapeHtml(l.productId) + '" data-vid="' + U.escapeHtml(l.variantId) + '" aria-label="Quitar uno">' + U.icon('minus') + '</button>' +
            '<span class="tabular">' + l.qty + '</span>' +
            '<button type="button" style="width:24px;height:24px" data-step="1" data-pid="' + U.escapeHtml(l.productId) + '" data-vid="' + U.escapeHtml(l.variantId) + '"' + (l.qty >= max ? ' disabled' : '') + ' aria-label="Agregar uno">' + U.icon('plus') + '</button>' +
          '</div>' +
          '<button type="button" class="cart-remove" data-remove-pid="' + U.escapeHtml(l.productId) + '" data-remove-vid="' + U.escapeHtml(l.variantId) + '">' + U.icon('trash') + '<span>Quitar</span></button>' +
        '</div>' +
      '</div>';
    }).join('');

    var formHtml =
      '<form class="checkout-form" id="checkout-form">' +
        '<div>' +
          '<span class="field-label">Modalidad de entrega</span>' +
          '<div class="delivery-options">' +
            deliv.map(function (d) {
              var checked = ui.checkout.deliveryMode === d.id;
              return '<label class="delivery-opt' + (checked ? ' is-selected' : '') + '">' +
                '<input type="radio" name="deliveryMode" value="' + U.escapeHtml(d.id) + '"' + (checked ? ' checked' : '') + '>' +
                '<span class="delivery-opt-title">' + U.escapeHtml(d.id === 'pickup' ? 'Retiro en tienda' : 'Delivery en PZO') + '</span>' +
                '<span class="delivery-opt-note">' + U.escapeHtml(d.note || d.label) + '</span>' +
              '</label>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div id="zone-field-wrap"' + (ui.checkout.deliveryMode === 'delivery' ? '' : ' hidden') + '>' +
          '<label class="field-label" for="ck-zone">Zona o punto de referencia</label>' +
          '<input class="field-input" id="ck-zone" name="zone" maxlength="140" placeholder="Ej. Alta Vista, Puerto Ordaz…" value="' + U.escapeHtml(ui.checkout.zone) + '">' +
        '</div>' +
        '<div>' +
          '<label class="field-label" for="ck-name">Tu nombre *</label>' +
          '<input class="field-input" id="ck-name" name="name" required maxlength="80" autocomplete="name" placeholder="Nombre y apellido" value="' + U.escapeHtml(ui.checkout.name) + '">' +
        '</div>' +
        '<div>' +
          '<label class="field-label" for="ck-phone">Tu WhatsApp / Teléfono *</label>' +
          '<input class="field-input" id="ck-phone" name="phone" type="tel" required maxlength="30" autocomplete="tel" placeholder="Ej. 0424-000-0000" value="' + U.escapeHtml(ui.checkout.phone) + '">' +
        '</div>' +
        '<div>' +
          '<label class="field-label" for="ck-payment">Método de pago preferido</label>' +
          '<select class="field-select" id="ck-payment" name="payment">' +
            methods.map(function (m) {
              return '<option value="' + U.escapeHtml(m) + '"' + (ui.checkout.payment === m ? ' selected' : '') + '>' + U.escapeHtml(m) + '</option>';
            }).join('') +
          '</select>' +
        '</div>' +
        '<div>' +
          '<label class="field-label" for="ck-notes">Notas adicionales (opcional)</label>' +
          '<textarea class="field-textarea" id="ck-notes" name="notes" rows="2" maxlength="300" placeholder="Hora de retiro, detalles, etc.">' + U.escapeHtml(ui.checkout.notes) + '</textarea>' +
        '</div>' +
      '</form>';

    body.innerHTML = itemsHtml + formHtml;

    var totalUsd = U.round2(lines.reduce(function (a, l) { return a + l.subtotalUsd; }, 0));
    var bcvSt = BCV.getStatus();
    var totalBs = BCV.toBs(totalUsd);

    foot.hidden = false;
    foot.innerHTML =
      '<div class="summary-box">' +
        '<div class="summary-row is-total"><span>Total USD</span><span class="tabular">' + U.escapeHtml(U.formatUsd(totalUsd)) + '</span></div>' +
        '<div class="summary-row is-bs"><span>Equivalente Bs.' + (U.isValidRate(bcvSt.rate) ? ' (Tasa ' + U.escapeHtml(U.formatBsNumber(bcvSt.rate)) + ')' : '') + '</span><span class="tabular">' + U.escapeHtml(totalBs ? U.formatBs(totalBs) : 'Por confirmar') + '</span></div>' +
        (ui.checkout.deliveryMode === 'delivery' ? '<div class="summary-note">El costo del delivery se coordina por WhatsApp según la zona.</div>' : '') +
      '</div>' +
      '<button type="submit" form="checkout-form" class="btn btn-wa btn-lg btn-block" id="submit-wa-order">' + U.icon('whatsapp') + '<span>Enviar pedido por WhatsApp</span></button>';
  }

  function submitOrder(e) {
    e.preventDefault();
    var lines = cartLines();
    if (!lines.length) return;
    var name = String(ui.checkout.name || '').trim();
    var phone = String(ui.checkout.phone || '').trim();
    if (!name) {
      U.toast('Escribe tu nombre para enviar el pedido', 'error');
      var ni = $('ck-name'); if (ni) ni.focus();
      return;
    }
    if (!phone) {
      U.toast('Escribe tu número de WhatsApp o teléfono', 'error');
      var pi = $('ck-phone'); if (pi) pi.focus();
      return;
    }

    var cfg = S.getConfig();
    var bcvSt = BCV.getStatus();
    var totalUsd = U.round2(lines.reduce(function (a, l) { return a + l.subtotalUsd; }, 0));
    var bcvRate = U.isValidRate(bcvSt.rate) ? bcvSt.rate : null;
    var totalBs = bcvRate ? U.round2(totalUsd * bcvRate) : null;
    var code = U.orderCode();

    var order = {
      code: code,
      status: 'nuevo',
      source: 'web',
      customer: { name: name.slice(0, 80), phone: phone.slice(0, 30) },
      delivery: { mode: ui.checkout.deliveryMode || 'pickup', zone: String(ui.checkout.zone || '').trim().slice(0, 140) },
      paymentMethod: ui.checkout.payment || '',
      notes: String(ui.checkout.notes || '').trim().slice(0, 300),
      items: lines.map(function (l) {
        return { productId: l.productId, variantId: l.variantId, name: l.name, variantLabel: l.variantLabel, sku: l.sku, qty: l.qty, priceUsd: l.priceUsd };
      }),
      totalUsd: totalUsd,
      bcvRate: bcvRate,
      bcvSource: bcvRate ? bcvSt.sourceLabel : '',
      totalBs: totalBs
    };

    var msgLines = [
      'Hola *' + (cfg.storeName || 'El Punto Repostero') + '*, quiero hacer este pedido:',
      '*Pedido:* ' + code,
      '*Cliente:* ' + order.customer.name,
      '*Teléfono:* ' + order.customer.phone,
      '*Entrega:* ' + (order.delivery.mode === 'delivery' ? 'Delivery en Puerto Ordaz' : 'Retiro en tienda (Puerto Ordaz)')
    ];
    if (order.delivery.mode === 'delivery' && order.delivery.zone) msgLines.push('*Zona / referencia:* ' + order.delivery.zone);
    if (order.paymentMethod) msgLines.push('*Pago preferido:* ' + order.paymentMethod);
    msgLines.push('', '*Detalle del pedido:*');
    order.items.forEach(function (it) {
      var lineSub = U.round2(it.priceUsd * it.qty);
      msgLines.push('• ' + it.qty + ' x ' + it.name + (it.variantLabel ? ' (' + it.variantLabel + ')' : '') + ' — ' + U.formatUsd(lineSub));
    });
    msgLines.push('', '*Total USD:* ' + U.formatUsd(totalUsd));
    if (totalBs && bcvRate) {
      msgLines.push('*Equivalente Bs.:* ' + U.formatBs(totalBs) + ' (Tasa ' + U.formatBsNumber(bcvRate) + ')');
    } else {
      msgLines.push('*Equivalente Bs.:* Por confirmar tasa del día');
    }
    if (order.delivery.mode === 'delivery') msgLines.push('_Nota: tarifa de delivery a coordinar._');
    if (order.notes) msgLines.push('*Nota:* ' + order.notes);

    var message = msgLines.join('\n');
    var waNum = String(cfg.whatsappNumber || '584249230730').replace(/\D/g, '');
    var waUrl = 'https://wa.me/' + waNum + '?text=' + encodeURIComponent(message);

    S.addOrder(order).then(function () {
      ui.lastOrder = { code: code, message: message, waUrl: waUrl };
      renderCartDrawer();
      U.toast('Pedido ' + code + ' enviado', 'ok');
      try { window.open(waUrl, '_blank', 'noopener,noreferrer'); } catch (err) { /* botón visible */ }
    });
  }

  /* ---------------- Mega menú y Menú móvil ---------------- */
  function toggleMega(force) {
    ui.megaOpen = typeof force === 'boolean' ? force : !ui.megaOpen;
    var menu = $('mega-menu');
    var trig = $('mega-trigger');
    if (menu) menu.hidden = !ui.megaOpen;
    if (trig) trig.setAttribute('aria-expanded', String(ui.megaOpen));
  }

  function openMobileSheet() {
    ui.sheetOpen = true;
    var sheet = $('mobile-sheet');
    var btn = $('mobile-sheet-open');
    if (sheet) { sheet.classList.add('is-open'); sheet.setAttribute('aria-hidden', 'false'); }
    if (btn) btn.setAttribute('aria-expanded', 'true');
    syncOverlayState();
  }
  function closeMobileSheet() {
    ui.sheetOpen = false;
    var sheet = $('mobile-sheet');
    var btn = $('mobile-sheet-open');
    if (sheet) { sheet.classList.remove('is-open'); sheet.setAttribute('aria-hidden', 'true'); sheet.style.transform = ''; }
    if (btn) btn.setAttribute('aria-expanded', 'false');
    syncOverlayState();
  }

  function syncOverlayState() {
    var any = ui.cartOpen || ui.sheetOpen || !!ui.quickView.productId;
    var bd = $('backdrop');
    if (bd) bd.classList.toggle('is-open', any);
    document.body.classList.toggle('no-scroll', any);
    var fl = $('float-stack');
    if (fl) fl.classList.toggle('is-hidden', any);
  }

  function selectCategory(catId, scrollToCatalog) {
    ui.category = catId || 'all';
    renderCategoryMenus();
    renderCatalog();
    if (scrollToCatalog) {
      var el = $('catalogo');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function resetFilters() {
    ui.category = 'all';
    ui.brand = '';
    ui.search = '';
    ui.sort = 'featured';
    ui.onlyAvailable = false;
    if ($('search-input')) $('search-input').value = '';
    if ($('mob-search-input')) $('mob-search-input').value = '';
    if ($('brand-filter')) $('brand-filter').value = '';
    if ($('sort-select')) $('sort-select').value = 'featured';
    if ($('avail-only')) $('avail-only').checked = false;
    renderCategoryMenus();
    renderCatalog();
  }

  /* ---------------- Íconos estáticos ---------------- */
  function hydrateStaticIcons() {
    var map = {
      'welcome-enter-ico': 'arrowRight',
      'bcv-refresh': 'refresh',
      'top-location-ico': 'pin',
      'mega-chevron': 'chevronDown',
      'search-jump-btn': 'search',
      'header-wa-ico': 'whatsapp',
      'header-cart-ico': 'cart',
      'mobile-sheet-open': 'menu',
      'mob-search-ico': 'search',
      'mob-search-close': 'close',
      'hero-prev': 'chevronLeft',
      'hero-next': 'chevronRight',
      'search-ico': 'search',
      'search-clear': 'close',
      'float-wa-ico': 'whatsapp',
      'scroll-top-btn': 'arrowUp',
      'qv-close': 'close',
      'cart-close-btn': 'close',
      'mobile-sheet-close': 'close'
    };
    Object.keys(map).forEach(function (id) {
      var el = $(id);
      if (el) el.innerHTML = U.icon(map[id]);
    });
    if ($('schedule-title')) $('schedule-title').innerHTML = U.icon('clock') + '<span>Horario de atención</span>';
  }

  /* ---------------- Eventos ---------------- */
  function bindEvents() {
    // Entrar desde el Full Hero
    var enterBtn = $('welcome-enter-btn');
    if (enterBtn) enterBtn.addEventListener('click', function () { dismissWelcome(false); });

    // Cambio de tema (claro predeterminado / oscuro opcional)
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-theme-toggle]')) {
        U.toggleTheme();
      }
    });

    // BCV refresh
    $('bcv-refresh').addEventListener('click', function () {
      BCV.refreshRate(true).then(function (st) {
        if (st.source === 'live') U.toast('Tasa BCV actualizada: ' + U.formatBs(st.rate), 'ok');
        else if (st.source === 'manual') U.toast('Tasa fija activa: ' + U.formatBs(st.rate));
        else U.toast('Tasa actual: ' + (U.isValidRate(st.rate) ? U.formatBs(st.rate) : 'por confirmar'));
      });
    });

    // Mega menú
    $('mega-trigger').addEventListener('click', function (e) { e.stopPropagation(); toggleMega(); });
    $('mega-view-all').addEventListener('click', function () { toggleMega(false); selectCategory('all', true); });
    document.addEventListener('click', function (e) {
      if (ui.megaOpen && !e.target.closest('#mega-menu') && !e.target.closest('#mega-trigger')) toggleMega(false);
    });

    // Buscador
    $('search-jump-btn').addEventListener('click', function () {
      if (window.innerWidth < 768) {
        var bar = $('mobile-search-bar');
        bar.hidden = !bar.hidden;
        if (!bar.hidden) { $('mob-search-input').value = ui.search; $('mob-search-input').focus(); }
      } else {
        var inp = $('search-input');
        inp.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(function () { inp.focus(); }, 250);
      }
    });
    $('mob-search-close').addEventListener('click', function () { $('mobile-search-bar').hidden = true; });

    var onSearchInput = U.debounce(function (val) {
      ui.search = val;
      if ($('search-input').value !== val) $('search-input').value = val;
      if ($('mob-search-input').value !== val) $('mob-search-input').value = val;
      renderCatalog();
    }, 150);
    $('search-input').addEventListener('input', function (e) { onSearchInput(e.target.value); });
    $('mob-search-input').addEventListener('input', function (e) { onSearchInput(e.target.value); });
    $('search-clear').addEventListener('click', function () {
      ui.search = '';
      $('search-input').value = '';
      $('mob-search-input').value = '';
      renderCatalog();
      $('search-input').focus();
    });

    $('brand-filter').addEventListener('change', function (e) { ui.brand = e.target.value; renderCatalog(); });
    $('sort-select').addEventListener('change', function (e) { ui.sort = e.target.value; renderCatalog(); });
    $('avail-only').addEventListener('change', function (e) { ui.onlyAvailable = e.target.checked; renderCatalog(); });
    $('clear-filters-btn').addEventListener('click', resetFilters);

    // Carrusel de 5 fotos (3 s)
    $('hero-prev').addEventListener('click', function () { stepHero(-1); startHeroAutoplay(); });
    $('hero-next').addEventListener('click', function () { stepHero(1); startHeroAutoplay(); });
    $('hero-dots').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-hero-dot]');
      if (!btn) return;
      ui.heroIndex = parseInt(btn.getAttribute('data-hero-dot'), 10) || 0;
      renderShowcase(false);
      startHeroAutoplay();
    });

    var frame = $('showcase-frame');
    if (frame) {
      frame.addEventListener('mouseenter', function () { ui.heroPaused = true; restartProgressBar(false); });
      frame.addEventListener('mouseleave', function () { ui.heroPaused = false; startHeroAutoplay(); });
      var swipeX0 = null;
      frame.addEventListener('touchstart', function (e) { swipeX0 = e.touches[0].clientX; }, { passive: true });
      frame.addEventListener('touchend', function (e) {
        if (swipeX0 == null) return;
        var dx = e.changedTouches[0].clientX - swipeX0;
        swipeX0 = null;
        if (Math.abs(dx) > 45) { stepHero(dx < 0 ? 1 : -1); startHeroAutoplay(); }
      }, { passive: true });
    }

    // Overlays
    $('cart-open-btn').addEventListener('click', openCart);
    $('cart-close-btn').addEventListener('click', closeCart);
    $('mobile-sheet-open').addEventListener('click', openMobileSheet);
    $('mobile-sheet-close').addEventListener('click', closeMobileSheet);
    $('qv-close').addEventListener('click', closeQuickView);
    $('backdrop').addEventListener('click', function () {
      if (ui.cartOpen) closeCart();
      if (ui.sheetOpen) closeMobileSheet();
      if (ui.quickView.productId) closeQuickView();
    });

    var handle = $('sheet-handle'), sheetEl = $('mobile-sheet'), y0 = null;
    handle.addEventListener('touchstart', function (e) { y0 = e.touches[0].clientY; sheetEl.style.transition = 'none'; }, { passive: true });
    handle.addEventListener('touchmove', function (e) {
      if (y0 == null) return;
      var dy = Math.max(0, e.touches[0].clientY - y0);
      sheetEl.style.transform = 'translateY(' + dy + 'px)';
    }, { passive: true });
    handle.addEventListener('touchend', function (e) {
      if (y0 == null) return;
      var dy = e.changedTouches[0].clientY - y0;
      y0 = null;
      sheetEl.style.transition = '';
      if (dy > 90) closeMobileSheet(); else sheetEl.style.transform = '';
    }, { passive: true });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (ui.megaOpen) toggleMega(false);
      if (ui.quickView.productId) closeQuickView();
      if (ui.cartOpen) closeCart();
      if (ui.sheetOpen) closeMobileSheet();
    });

    // Delegación de clics
    document.addEventListener('click', function (e) {
      var t = e.target;

      var hCta = t.closest('[data-hero-cta]');
      if (hCta) {
        var href = hCta.getAttribute('href') || '';
        var m = /categoria=([^&#]+)/.exec(href);
        if (m) { e.preventDefault(); selectCategory(decodeURIComponent(m[1]), true); }
        return;
      }

      var chip = t.closest('[data-cat]');
      if (chip) { selectCategory(chip.getAttribute('data-cat'), false); return; }

      var mCat = t.closest('[data-mega-cat]');
      if (mCat) { toggleMega(false); selectCategory(mCat.getAttribute('data-mega-cat'), true); return; }

      var sCat = t.closest('[data-sheet-cat]');
      if (sCat) { closeMobileSheet(); selectCategory(sCat.getAttribute('data-sheet-cat'), true); return; }
      if (t.closest('[data-sheet-nav]')) { closeMobileSheet(); return; }

      var vBtn = t.closest('[data-var-pid]');
      if (vBtn) {
        var pid = vBtn.getAttribute('data-var-pid');
        ui.selectedVariants[pid] = vBtn.getAttribute('data-var-id');
        refreshSingleCard(pid);
        return;
      }

      var addBtn = t.closest('[data-add-pid]');
      if (addBtn) {
        addToCart(addBtn.getAttribute('data-add-pid'), addBtn.getAttribute('data-add-vid'), 1);
        U.toast('Agregado a tu pedido');
        return;
      }

      var stepBtn = t.closest('[data-step]');
      if (stepBtn) {
        addToCart(stepBtn.getAttribute('data-pid'), stepBtn.getAttribute('data-vid'), parseInt(stepBtn.getAttribute('data-step'), 10));
        return;
      }

      var remBtn = t.closest('[data-remove-pid]');
      if (remBtn) {
        var rpid = remBtn.getAttribute('data-remove-pid'), rvid = remBtn.getAttribute('data-remove-vid');
        ui.cart = ui.cart.filter(function (x) { return !(x.productId === rpid && x.variantId === rvid); });
        S.saveCart(ui.cart);
        updateCartBadge(false);
        refreshSingleCard(rpid);
        renderCartDrawer();
        return;
      }

      var qvTrig = t.closest('[data-qv]');
      if (qvTrig) { openQuickView(qvTrig.getAttribute('data-qv')); return; }

      var qvVar = t.closest('[data-qv-var]');
      if (qvVar) {
        ui.quickView.variantId = qvVar.getAttribute('data-qv-var');
        ui.selectedVariants[ui.quickView.productId] = ui.quickView.variantId;
        ui.quickView.qty = 1;
        renderQuickView();
        refreshSingleCard(ui.quickView.productId);
        return;
      }

      var qvQty = t.closest('[data-qv-qty]');
      if (qvQty) {
        ui.quickView.qty += parseInt(qvQty.getAttribute('data-qv-qty'), 10);
        renderQuickView();
        return;
      }

      if (t.closest('#qv-add-btn')) {
        addToCart(ui.quickView.productId, ui.quickView.variantId, ui.quickView.qty);
        U.toast('Agregado a tu pedido', 'ok');
        closeQuickView();
        return;
      }

      if (t.closest('#qv-copy-link')) {
        U.copyText(productShareUrl(ui.quickView.productId)).then(function (ok) {
          U.toast(ok ? 'Enlace copiado' : 'No se pudo copiar el enlace', ok ? 'ok' : 'error');
        });
        return;
      }

      var bPick = t.closest('[data-brand-pick]');
      if (bPick) {
        ui.brand = bPick.getAttribute('data-brand-pick');
        ui.category = 'all';
        renderBrandFilterSelect();
        renderCategoryMenus();
        renderCatalog();
        $('catalogo').scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }

      if (t.closest('#empty-reset-btn')) { resetFilters(); return; }
      if (t.closest('#cart-browse-btn')) { closeCart(); $('catalogo').scrollIntoView({ behavior: 'smooth' }); return; }
      if (t.closest('#copy-order-msg') && ui.lastOrder) {
        U.copyText(ui.lastOrder.message).then(function (ok) {
          U.toast(ok ? 'Mensaje del pedido copiado' : 'No se pudo copiar', ok ? 'ok' : 'error');
        });
        return;
      }
      if (t.closest('#clear-cart-after-order')) {
        ui.cart = [];
        ui.lastOrder = null;
        S.saveCart([]);
        updateCartBadge(false);
        renderCatalog();
        renderCartDrawer();
        U.toast('Carrito vaciado');
        return;
      }
    });

    document.addEventListener('change', function (e) {
      var sel = e.target.closest('[data-var-select]');
      if (sel) {
        var pid = sel.getAttribute('data-var-select');
        ui.selectedVariants[pid] = sel.value;
        refreshSingleCard(pid);
        return;
      }
      if (e.target.name === 'deliveryMode') {
        ui.checkout.deliveryMode = e.target.value;
        renderCartDrawer();
      } else if (e.target.id === 'ck-payment') {
        ui.checkout.payment = e.target.value;
      }
    });

    document.addEventListener('input', function (e) {
      if (e.target.id === 'ck-name') ui.checkout.name = e.target.value;
      else if (e.target.id === 'ck-phone') ui.checkout.phone = e.target.value;
      else if (e.target.id === 'ck-zone') ui.checkout.zone = e.target.value;
      else if (e.target.id === 'ck-notes') ui.checkout.notes = e.target.value;
    });

    document.addEventListener('submit', function (e) {
      if (e.target && e.target.id === 'checkout-form') submitOrder(e);
    });

    var topBtn = $('scroll-top-btn');
    window.addEventListener('scroll', function () {
      if (topBtn) topBtn.classList.toggle('is-visible', window.scrollY > 420);
    }, { passive: true });
    topBtn.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });

    window.addEventListener('pr:bcv', function () {
      renderBcvBar();
      renderCatalog();
      if (ui.quickView.productId) renderQuickView();
      if (ui.cartOpen) renderCartDrawer();
    });

    S.on(function (evt) {
      if (evt.type === 'cart') {
        loadCart();
        updateCartBadge(false);
        renderCatalog();
        if (ui.cartOpen) renderCartDrawer();
        return;
      }
      if (evt.type === 'sync' || evt.type === 'data') {
        pruneCart();
        renderAll();
      }
    });

    // Actualiza datos en vivo al regresar a la pestaña
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) S.refreshRemote();
    });

    window.addEventListener('hashchange', checkDeepLink);
  }

  function renderAll() {
    renderStoreStatus();
    renderBcvBar();
    renderBrandIdentity();
    renderShowcase(false);
    renderBrandFilterSelect();
    renderCategoryMenus();
    renderCatalog();
    renderBrandsSection();
    updateCartBadge(false);
    if (ui.quickView.productId) renderQuickView();
    if (ui.cartOpen) renderCartDrawer();
  }

  function init() {
    // Siempre inicia en fondo claro (blanco) por defecto
    U.setTheme('light');
    hydrateStaticIcons();
    setupImageFallbackHandler();
    bindEvents();

    S.loadAll().then(function () {
      loadCart();
      renderAll();
      checkDeepLink();
      setInterval(renderStoreStatus, 60000);
      BCV.init();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

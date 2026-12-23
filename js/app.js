/* ==========================================================================
   El Punto del Repostero · Lógica del catálogo público (index.html)
   --------------------------------------------------------------------------
   Depende de: SITE_CONFIG, INITIAL_*, PRUtils, supabase, PRStore, BCVService,
   PRHero3D. Compatible 100% con file:// y GitHub Pages.
   ========================================================================== */
(function () {
  'use strict';

  var U = window.PRUtils;
  var S = window.PRStore;
  var BCV = window.BCVService;

  var ENTERED_KEY = S.PREFIX + 'entered_v2';
  var ACTIVE_ORDER_KEY = 'active_order';

  var ui = {
    category: 'all',
    brand: '',
    search: '',
    sort: 'featured',
    onlyAvailable: false,
    selectedVariants: {}, // productId -> variantId
    cardSlide: {},        // productId -> image index (0..2)
    cart: [],             // [{ productId, variantId, qty }]
    emptyCartArmed: false,
    emptyCartTimer: null,
    heroIndex: 0,
    heroTimer: null,
    heroPaused: false,
    lastHero3dKey: '',
    lastMapsUrl: '',
    quickView: { productId: null, variantId: null, qty: 1, imgIdx: 0 },
    lightbox: { open: false, images: [], index: 0, title: '', scale: 1, tx: 0, ty: 0, dragging: false, startX: 0, startY: 0, lastTap: 0, pinchDist: 0, pinchScale: 1 },
    checkout: { firstName: '', lastName: '', phone: '', deliveryMode: 'pickup', zone: '', payment: '', notes: '', acceptedPolicies: false, errors: {}, submitting: false },
    activeOrder: null,     // pedido en seguimiento en tiempo real
    unsubOrder: null,
    trackerOpen: false,
    legalOpen: false,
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
  function activeBanners() {
    var list = (S.state.banners || []).filter(function (b) { return b.active !== false; })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
    if (list.length) return list;
    return [{
      id: 'fallback-hero',
      kicker: 'Puerto Ordaz · Cake Shop',
      title: 'Insumos de repostería al detal y al mayor en Puerto Ordaz',
      subtitle: 'Coberturas, esencias, cajas, toppers y utensilios con disponibilidad actualizada.',
      ctaLabel: 'Ver catálogo',
      ctaHref: '#catalogo',
      imageDesktop: '',
      imageMobile: ''
    }];
  }
  function activeProducts() {
    var catActive = {};
    activeCategories().forEach(function (c) { catActive[c.id] = true; });
    return (S.state.products || []).filter(function (p) {
      return p.active !== false && (!p.categoryId || catActive[p.categoryId] || !activeCategories().length);
    }).sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  }
  function findCategory(id) { return (S.state.categories || []).filter(function (c) { return c.id === id; })[0] || null; }
  function findBrand(id) { return (S.state.brands || []).filter(function (b) { return b.id === id; })[0] || null; }
  function findProduct(id) { return (S.state.products || []).filter(function (p) { return p.id === id; })[0] || null; }
  function selectedVariantFor(p) {
    var vs = (p && p.variants) || [];
    var chosen = ui.selectedVariants[p.id];
    for (var i = 0; i < vs.length; i++) if (vs[i].id === chosen) return vs[i];
    var def = U.defaultVariant(p);
    if (def) ui.selectedVariants[p.id] = def.id;
    return def;
  }
  function resolvedProductImages(p) {
    return U.productImages(p).map(function (src) { return U.safeUrl(U.resolveAsset(src)); }).filter(Boolean);
  }

  /* ---------------- Animación de llegada (Welcome Curtain + Stagger Reveal) ---------------- */
  function revealCatalogPage() {
    document.body.classList.remove('app-pre-reveal');
    requestAnimationFrame(function () {
      document.body.classList.add('app-revealed');
    });
  }

  function setupArrivalExperience() {
    var curtain = $('welcome-curtain');
    if (!curtain) { revealCatalogPage(); return; }

    var hasDeepLink = /[?&]producto=|^#producto=/.test(window.location.search + window.location.hash);
    var alreadyEntered = false;
    try { alreadyEntered = sessionStorage.getItem(ENTERED_KEY) === '1'; } catch (e) {}

    if (alreadyEntered || hasDeepLink) {
      curtain.classList.add('is-gone');
      revealCatalogPage();
      return;
    }

    document.body.classList.add('no-scroll');
    var enterBtn = $('welcome-enter-btn');
    if (enterBtn) {
      enterBtn.addEventListener('click', function () {
        U.unlockAudio();
        try { sessionStorage.setItem(ENTERED_KEY, '1'); } catch (e) {}
        curtain.classList.add('is-entering');
        document.body.classList.remove('no-scroll');
        revealCatalogPage();
        setTimeout(function () {
          curtain.classList.add('is-gone');
        }, 520);
      });
    }
  }

  /* ---------------- Logos reales con fallback .png → .webp → .jpg → SVG ---------------- */
  var LOGO_CANDIDATES = [
    './assets/logo-punto-repostero.png',
    './assets/logo-punto-repostero.webp',
    './assets/logo-punto-repostero.jpg'
  ];
  var resolvedLogoUrl = null;
  var logoProbed = false;

  function renderLogoInto(el, size) {
    if (!el) return;
    if (resolvedLogoUrl) {
      el.innerHTML = '<img class="brand-logo-img" src="' + U.escapeHtml(resolvedLogoUrl) + '" alt="El Punto del Repostero">';
    } else {
      el.innerHTML = U.logoFallbackSvg(size);
    }
  }
  function probeLogo() {
    if (logoProbed) return;
    logoProbed = true;
    var i = 0;
    function tryNext() {
      if (i >= LOGO_CANDIDATES.length) return;
      var src = U.resolveAsset(LOGO_CANDIDATES[i++]);
      U.probeImage(src, 3500).then(function (r) {
        if (r.ok) {
          resolvedLogoUrl = src;
          renderLogoInto($('welcome-logo'), 86);
          renderLogoInto($('header-logo'), 44);
          renderLogoInto($('footer-logo'), 44);
        } else tryNext();
      });
    }
    tryNext();
  }

  /* ---------------- Fallback de imágenes rotas ---------------- */
  function setupImageFallbackHandler() {
    document.addEventListener('error', function (e) {
      var img = e.target;
      if (!img || img.tagName !== 'IMG') return;
      var kind = img.getAttribute('data-fb-kind');
      if (kind === 'product') {
        var wrap = img.parentElement;
        if (wrap) {
          var ph = document.createElement('div');
          ph.innerHTML = U.placeholderHtml(img.getAttribute('data-fb-label') || 'Foto pendiente', img.getAttribute('data-fb-icon') || 'cupcake');
          wrap.replaceChild(ph.firstChild, img);
        }
      } else if (kind === 'brand') {
        var card = img.closest('.brand-card');
        if (card) {
          card.classList.add('is-pending');
          var bname = img.getAttribute('data-fb-label') || 'Marca';
          card.innerHTML = '<div class="brand-pending"><span class="brand-pending-top">' + U.icon('image') +
            '<span>' + U.escapeHtml(bname) + '</span></span><span class="brand-pending-note">Logo pendiente</span></div>';
        }
      } else if (kind === 'banner') {
        var bwrap = img.closest('.hero-banner-wrap');
        if (bwrap) bwrap.remove();
        var stage = $('hero3d-stage');
        if (stage) { stage.hidden = false; syncHero3D(true); }
      }
    }, true);
  }

  /* ---------------- Barra integrada de Horario + Tasa BCV (sin palabra "fija") ---------------- */
  function renderStoreStatus() {
    var cfg = S.getConfig();
    var st = U.getOpenStatus(cfg.schedule, cfg.timezone);
    var pill = $('top-status');
    if (pill) pill.classList.toggle('is-open', st.open);
    if ($('top-status-label')) $('top-status-label').textContent = st.label;
    if ($('top-status-detail')) $('top-status-detail').textContent = st.detail;

    var cBadge = $('contact-status-badge');
    if (cBadge) {
      cBadge.classList.toggle('is-open', st.open);
      cBadge.textContent = st.text;
    }
  }

  function renderBcvBar() {
    var st = BCV.getStatus();
    var valEl = $('bcv-value');
    var btn = $('bcv-refresh');
    if (btn) btn.classList.toggle('is-spinning', !!st.loading);
    if (!valEl) return;
    valEl.textContent = U.isValidRate(st.rate) ? U.formatBs(st.rate) : 'Por confirmar';
  }

  function priceBsText(usd) {
    var txt = BCV.formatBs(usd);
    return txt || 'Tasa Bs. por confirmar';
  }

  function generalWaUrl(customText) {
    var cfg = S.getConfig();
    var num = String(cfg.whatsappNumber || '584249230730').replace(/\D/g, '');
    var text = customText || 'Hola, El Punto del Repostero. Tengo una consulta sobre sus productos y disponibilidad.';
    return 'https://wa.me/' + num + '?text=' + encodeURIComponent(text);
  }

  /* ---------------- Identidad, enlaces y contacto ---------------- */
  function renderBrandIdentity() {
    var cfg = S.getConfig();
    var consultHref = generalWaUrl();
    var storeTitle = cfg.storeName || 'El Punto del Repostero';
    if ($('header-store-name')) $('header-store-name').textContent = storeTitle;
    if ($('header-store-sub')) $('header-store-sub').textContent = (cfg.storeSubtitle || 'Cake Shop') + ' · PZO';
    if ($('welcome-title')) $('welcome-title').textContent = storeTitle;
    if ($('header-wa-link')) $('header-wa-link').href = consultHref;
    if ($('float-wa-link')) $('float-wa-link').href = consultHref;
    if ($('footer-store-name')) $('footer-store-name').textContent = storeTitle + ' · PZO';
    if ($('footer-store-desc')) $('footer-store-desc').textContent = cfg.storeTagline || 'Insumos de repostería al detal y al mayor en Puerto Ordaz.';
    if ($('footer-copy')) $('footer-copy').textContent = '© ' + new Date().getFullYear() + ' ' + storeTitle + ' · Puerto Ordaz, Venezuela';

    var igUrl = U.safeUrl(cfg.instagramUrl) || 'https://www.instagram.com/elpuntoreposteropzo/';
    var ttUrl = U.safeUrl(cfg.tiktokUrl) || 'https://www.tiktok.com/@elpuntoreposteropzo';
    var cards = $('contact-cards');
    if (cards) {
      cards.innerHTML =
        '<a class="contact-item" href="' + U.escapeHtml(consultHref) + '" target="_blank" rel="noopener noreferrer">' +
          '<span class="contact-ico is-wa">' + U.icon('whatsapp') + '</span>' +
          '<span class="contact-info"><span class="contact-label">WhatsApp · Asesoría y consultas generales</span><span class="contact-val tabular">' + U.escapeHtml(cfg.whatsappDisplay || '+58 424-923-0730') + '</span></span>' +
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
    if (iframe && ui.lastMapsUrl !== embedUrl) { ui.lastMapsUrl = embedUrl; iframe.src = embedUrl; }
    var addrEl = $('maps-address');
    if (addrEl) addrEl.innerHTML = U.icon('pin') + '<span>' + U.escapeHtml(maps.addressText || cfg.city || 'Puerto Ordaz, Estado Bolívar, Venezuela') + '</span>';
    var linkEl = $('maps-open-link');
    if (linkEl) linkEl.href = U.safeUrl(maps.mapsLink) || 'https://www.google.com/maps/search/?api=1&query=Puerto+Ordaz,+Bolivar,+Venezuela';

    var noticeEl = $('maps-pending-notice');
    if (noticeEl) {
      if (maps.showPendingNotice && maps.pendingNotice) { noticeEl.textContent = maps.pendingNotice; noticeEl.hidden = false; }
      else noticeEl.hidden = true;
    }
  }

  /* ---------------- Hero carrusel + Three.js + Zoom en banners ---------------- */
  function syncHero3D(force) {
    var cfg = S.getConfig();
    var h3 = cfg.hero3d || { enabled: true, intensity: 'normal' };
    var key = String(!!h3.enabled) + '|' + String(h3.intensity || 'normal');
    var stage = $('hero3d-stage');
    if (!stage || stage.hidden) return;
    if (!force && ui.lastHero3dKey === key && stage.children.length) return;
    ui.lastHero3dKey = key;
    if (window.PRHero3D) window.PRHero3D.mount(stage, h3);
  }

  function renderHero() {
    var banners = activeBanners();
    if (ui.heroIndex >= banners.length) ui.heroIndex = 0;
    var slide = banners[ui.heroIndex];
    var waHref = generalWaUrl();
    var ctaHref = U.safeUrl(slide.ctaHref) || '#catalogo';

    var copy = $('hero-copy');
    if (copy) {
      copy.innerHTML =
        (slide.kicker ? '<span class="hero-kicker"><span class="hero-kicker-dot" aria-hidden="true"></span>' + U.escapeHtml(slide.kicker) + '</span>' : '') +
        '<h1 class="hero-title">' + U.escapeHtml(slide.title || 'Insumos de repostería en Puerto Ordaz') + '</h1>' +
        (slide.subtitle ? '<p class="hero-subtitle">' + U.escapeHtml(slide.subtitle) + '</p>' : '') +
        '<div class="hero-ctas">' +
          '<a class="btn btn-primary btn-lg" data-hero-cta href="' + U.escapeHtml(ctaHref) + '">' + U.escapeHtml(slide.ctaLabel || 'Ver catálogo') + '</a>' +
          '<a class="btn btn-secondary btn-lg" href="' + U.escapeHtml(waHref) + '" target="_blank" rel="noopener noreferrer">' + U.icon('whatsapp') + '<span>Asesoría por WhatsApp</span></a>' +
        '</div>';
    }

    var visual = $('hero-visual');
    var stage = $('hero3d-stage');
    if (visual && stage) {
      var prevWrap = visual.querySelector('.hero-banner-wrap');
      if (prevWrap) prevWrap.remove();
      var imgPath = (window.innerWidth < 768 && slide.imageMobile) ? slide.imageMobile : (slide.imageDesktop || slide.imageMobile || '');
      var resolved = imgPath ? U.safeUrl(U.resolveAsset(imgPath)) : '';
      if (resolved) {
        stage.hidden = true;
        if (window.PRHero3D) window.PRHero3D.destroy();
        var wrap = document.createElement('div');
        wrap.className = 'hero-banner-wrap';
        wrap.setAttribute('data-hero-zoom', resolved);
        wrap.setAttribute('data-hero-title', slide.title || 'Destacado');
        wrap.setAttribute('role', 'button');
        wrap.setAttribute('tabindex', '0');
        wrap.setAttribute('aria-label', 'Ampliar imagen del carrusel');
        wrap.innerHTML =
          '<img class="hero-banner-img" src="' + U.escapeHtml(resolved) + '" alt="' + U.escapeHtml(slide.title || 'Banner') + '" data-fb-kind="banner">' +
          '<span class="hero-zoom-hint">' + U.icon('zoomIn') + '<span>Ampliar</span></span>';
        visual.appendChild(wrap);
      } else {
        stage.hidden = false;
        syncHero3D(false);
      }
    }

    var controls = $('hero-controls');
    if (controls) controls.hidden = banners.length <= 1;
    var dots = $('hero-dots');
    if (dots) {
      dots.innerHTML = banners.map(function (b, idx) {
        return '<button type="button" class="hero-dot' + (idx === ui.heroIndex ? ' is-active' : '') +
          '" data-hero-dot="' + idx + '" aria-label="Ver banner ' + (idx + 1) + '" aria-selected="' + (idx === ui.heroIndex ? 'true' : 'false') + '"></button>';
      }).join('');
    }
  }

  function stepHero(delta) {
    var n = activeBanners().length;
    if (n <= 1) return;
    ui.heroIndex = (ui.heroIndex + delta + n) % n;
    renderHero();
  }
  function startHeroAutoplay() {
    clearInterval(ui.heroTimer);
    ui.heroTimer = setInterval(function () {
      if (!ui.heroPaused && activeBanners().length > 1 && !document.hidden && !ui.lightbox.open) stepHero(1);
    }, 6500);
  }

  /* ---------------- Categorías con flechas ‹ / › ---------------- */
  function categoryCounts() {
    var counts = { all: 0 };
    activeProducts().forEach(function (p) {
      counts.all++;
      if (p.categoryId) counts[p.categoryId] = (counts[p.categoryId] || 0) + 1;
    });
    return counts;
  }

  function updateCatNavButtons() {
    var strip = $('cat-strip'), prev = $('cat-prev'), next = $('cat-next');
    if (!strip || !prev || !next) return;
    var maxScroll = Math.max(0, strip.scrollWidth - strip.clientWidth);
    prev.disabled = strip.scrollLeft <= 2;
    next.disabled = maxScroll <= 2 || strip.scrollLeft >= maxScroll - 2;
  }

  function scrollCategoryStrip(dir) {
    var strip = $('cat-strip');
    if (!strip) return;
    // Desplaza suavemente categoría por categoría (ancho promedio del chip + gap)
    var chips = strip.querySelectorAll('.cat-chip');
    var step = 165;
    if (chips.length > 1) {
      var targetChip = null;
      var curLeft = strip.scrollLeft;
      if (dir > 0) {
        for (var i = 0; i < chips.length; i++) {
          if (chips[i].offsetLeft > curLeft + 18) { targetChip = chips[i]; break; }
        }
        step = targetChip ? Math.max(120, targetChip.offsetLeft - curLeft) : Math.max(160, Math.round(strip.clientWidth * 0.55));
      } else {
        for (var j = chips.length - 1; j >= 0; j--) {
          if (chips[j].offsetLeft < curLeft - 18) { targetChip = chips[j]; break; }
        }
        step = targetChip ? Math.max(120, curLeft - targetChip.offsetLeft) : Math.max(160, Math.round(strip.clientWidth * 0.55));
      }
    }
    strip.scrollBy({ left: dir * step, behavior: 'smooth' });
    setTimeout(updateCatNavButtons, 320);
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
      requestAnimationFrame(updateCatNavButtons);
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
          '<div class="qv-section-label">Navegación rápida</div>' +
          '<div class="sheet-links">' +
            '<a class="sheet-link" data-sheet-nav href="#inicio">' + U.icon('home') + '<span>Inicio</span></a>' +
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

  /* ---------------- Catálogo: tarjetas con hasta 3 fotos (object-fit: contain) ---------------- */
  function filteredProducts() {
    var q = U.normalizeText(ui.search);
    var list = activeProducts().filter(function (p) {
      if (ui.category !== 'all' && p.categoryId !== ui.category) return false;
      if (ui.brand && p.brandId !== ui.brand) return false;
      if (ui.onlyAvailable && U.productStock(p) === 'out') return false;
      if (q) {
        var cat = findCategory(p.categoryId);
        var brand = findBrand(p.brandId);
        var varTxt = (p.variants || []).map(function (v) { return (v.label || '') + ' ' + (v.sku || ''); }).join(' ');
        var hay = U.normalizeText([p.name, p.sku, p.description, cat && cat.name, brand && brand.name, varTxt].join(' '));
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    if (ui.sort === 'price-asc') list.sort(function (a, b) { return U.priceRange(a).min - U.priceRange(b).min; });
    else if (ui.sort === 'price-desc') list.sort(function (a, b) { return U.priceRange(b).min - U.priceRange(a).min; });
    else if (ui.sort === 'name-asc') list.sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || ''), 'es'); });
    else list.sort(function (a, b) {
      var fa = a.featured ? 0 : 1, fb = b.featured ? 0 : 1;
      if (fa !== fb) return fa - fb;
      return (a.order || 0) - (b.order || 0);
    });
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

  function productSingleImgHtml(p, cat, imgIdx) {
    var imgs = resolvedProductImages(p);
    var idx = Math.max(0, Math.min(imgIdx || 0, Math.max(0, imgs.length - 1)));
    var src = imgs[idx] || '';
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

  /** Conteo de PRODUCTOS DISTINTOS en el carrito (ej.: 6 Cacao + 6 Arequipe = 2). */
  function uniqueCartCount() {
    var seen = {};
    ui.cart.forEach(function (x) { if (x && x.qty > 0 && x.productId) seen[x.productId] = true; });
    return Object.keys(seen).length;
  }

  function renderCardAction(p, v) {
    var st = U.variantStock(v);
    if (st === 'out') return '<button type="button" class="card-add-btn" disabled>Agotado</button>';
    var inCart = cartQtyOf(p.id, v.id);
    if (inCart > 0) {
      var max = U.maxQty(v);
      return '<div class="qty-stepper" aria-label="Cantidad en el carrito">' +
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
    var imgs = resolvedProductImages(p);
    var slideIdx = ui.cardSlide[p.id] || 0;
    if (slideIdx >= imgs.length) slideIdx = 0;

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

    var multiNav = imgs.length > 1
      ? '<button type="button" class="card-slide-btn is-prev" data-card-slide="-1" data-pid="' + U.escapeHtml(p.id) + '" aria-label="Foto anterior">‹</button>' +
        '<button type="button" class="card-slide-btn is-next" data-card-slide="1" data-pid="' + U.escapeHtml(p.id) + '" aria-label="Foto siguiente">›</button>' +
        '<div class="card-slide-dots" aria-hidden="true">' + imgs.map(function (_, i) {
          return '<span class="card-slide-dot' + (i === slideIdx ? ' is-active' : '') + '"></span>';
        }).join('') + '</div>'
      : '';

    var usd = v ? v.priceUsd : 0;
    return '<article class="product-card' + (st === 'out' ? ' is-out' : '') + '" data-card-id="' + U.escapeHtml(p.id) + '">' +
      '<div class="card-media" data-zoom-pid="' + U.escapeHtml(p.id) + '" title="Toca para ampliar imagen">' +
        productSingleImgHtml(p, cat, slideIdx) +
        '<div class="card-badges">' + stockBadgeHtml(st) + extraBadgeHtml(p) + '</div>' +
        multiNav +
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
        '<p>Prueba con otra palabra o limpia los filtros activos para ver todo el catálogo.</p>' +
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

  function stepCardImage(productId, delta) {
    var p = findProduct(productId);
    if (!p) return;
    var imgs = resolvedProductImages(p);
    if (imgs.length <= 1) return;
    var next = ((ui.cardSlide[productId] || 0) + delta + imgs.length) % imgs.length;
    ui.cardSlide[productId] = next;

    var card = document.querySelector('[data-card-id="' + CSS.escape(productId) + '"]');
    if (!card) return;
    var img = card.querySelector('.card-media > img');
    if (img) img.src = imgs[next];
    card.querySelectorAll('.card-slide-dot').forEach(function (d, i) { d.classList.toggle('is-active', i === next); });
  }

  /* ---------------- Visor ampliado con Zoom (Lightbox) ---------------- */
  function applyLightboxTransform() {
    var lb = ui.lightbox;
    var img = $('lb-img'), vp = $('lb-viewport'), zVal = $('lb-zoom-val');
    if (lb.scale <= 1) { lb.scale = 1; lb.tx = 0; lb.ty = 0; }
    if (img) img.style.transform = 'translate3d(' + lb.tx + 'px,' + lb.ty + 'px,0) scale(' + lb.scale + ')';
    if (vp) {
      vp.classList.toggle('is-zoomed', lb.scale > 1);
      vp.classList.toggle('is-dragging', lb.dragging);
    }
    if (zVal) zVal.textContent = Math.round(lb.scale * 100) + '%';
  }

  function renderLightboxImage() {
    var lb = ui.lightbox;
    if (!lb.images.length) return;
    lb.scale = 1; lb.tx = 0; lb.ty = 0;
    var img = $('lb-img');
    if (img) { img.src = lb.images[lb.index]; img.alt = lb.title; }
    if ($('lb-title')) $('lb-title').textContent = lb.title || '';
    if ($('lb-counter')) $('lb-counter').textContent = lb.images.length > 1 ? ((lb.index + 1) + ' / ' + lb.images.length) : '';
    if ($('lb-prev')) $('lb-prev').hidden = lb.images.length <= 1;
    if ($('lb-next')) $('lb-next').hidden = lb.images.length <= 1;
    applyLightboxTransform();
  }

  function openLightbox(images, startIndex, title) {
    var clean = (images || []).filter(Boolean);
    if (!clean.length) return;
    ui.lightbox.open = true;
    ui.lightbox.images = clean;
    ui.lightbox.index = Math.max(0, Math.min(startIndex || 0, clean.length - 1));
    ui.lightbox.title = title || '';
    renderLightboxImage();
    var modal = $('lightbox-modal');
    if (modal) {
      modal.hidden = false;
      void modal.offsetWidth;
      modal.classList.add('is-open');
    }
    syncOverlayState();
  }

  function closeLightbox() {
    ui.lightbox.open = false;
    var modal = $('lightbox-modal');
    if (modal) {
      modal.classList.remove('is-open');
      setTimeout(function () { if (!ui.lightbox.open) modal.hidden = true; }, 220);
    }
    syncOverlayState();
  }

  function stepLightbox(delta) {
    var lb = ui.lightbox;
    if (lb.images.length <= 1) return;
    lb.index = (lb.index + delta + lb.images.length) % lb.images.length;
    renderLightboxImage();
  }

  function setLightboxZoom(nextScale) {
    ui.lightbox.scale = Math.max(1, Math.min(4, Math.round(nextScale * 100) / 100));
    if (ui.lightbox.scale === 1) { ui.lightbox.tx = 0; ui.lightbox.ty = 0; }
    applyLightboxTransform();
  }

  function bindLightboxGestures() {
    var vp = $('lb-viewport');
    if (!vp) return;

    vp.addEventListener('dblclick', function (e) {
      e.preventDefault();
      setLightboxZoom(ui.lightbox.scale > 1.2 ? 1 : 2.2);
    });

    vp.addEventListener('wheel', function (e) {
      if (!ui.lightbox.open) return;
      e.preventDefault();
      setLightboxZoom(ui.lightbox.scale + (e.deltaY < 0 ? 0.35 : -0.35));
    }, { passive: false });

    vp.addEventListener('mousedown', function (e) {
      if (ui.lightbox.scale <= 1) return;
      ui.lightbox.dragging = true;
      ui.lightbox.startX = e.clientX - ui.lightbox.tx;
      ui.lightbox.startY = e.clientY - ui.lightbox.ty;
      applyLightboxTransform();
    });
    window.addEventListener('mousemove', function (e) {
      if (!ui.lightbox.dragging) return;
      ui.lightbox.tx = e.clientX - ui.lightbox.startX;
      ui.lightbox.ty = e.clientY - ui.lightbox.startY;
      applyLightboxTransform();
    });
    window.addEventListener('mouseup', function () {
      if (!ui.lightbox.dragging) return;
      ui.lightbox.dragging = false;
      applyLightboxTransform();
    });

    // Gestos táctiles: doble toque, pellizco (pinch-to-zoom) y arrastre
    vp.addEventListener('touchstart', function (e) {
      if (e.touches.length === 2) {
        var dx = e.touches[0].clientX - e.touches[1].clientX;
        var dy = e.touches[0].clientY - e.touches[1].clientY;
        ui.lightbox.pinchDist = Math.hypot(dx, dy);
        ui.lightbox.pinchScale = ui.lightbox.scale;
        ui.lightbox.dragging = false;
      } else if (e.touches.length === 1) {
        var now = Date.now();
        if (now - ui.lightbox.lastTap < 300) {
          setLightboxZoom(ui.lightbox.scale > 1.2 ? 1 : 2.2);
          ui.lightbox.lastTap = 0;
          return;
        }
        ui.lightbox.lastTap = now;
        if (ui.lightbox.scale > 1) {
          ui.lightbox.dragging = true;
          ui.lightbox.startX = e.touches[0].clientX - ui.lightbox.tx;
          ui.lightbox.startY = e.touches[0].clientY - ui.lightbox.ty;
        }
      }
    }, { passive: true });

    vp.addEventListener('touchmove', function (e) {
      if (e.touches.length === 2 && ui.lightbox.pinchDist > 0) {
        e.preventDefault();
        var dx = e.touches[0].clientX - e.touches[1].clientX;
        var dy = e.touches[0].clientY - e.touches[1].clientY;
        var dist = Math.hypot(dx, dy);
        setLightboxZoom(ui.lightbox.pinchScale * (dist / ui.lightbox.pinchDist));
      } else if (e.touches.length === 1 && ui.lightbox.dragging && ui.lightbox.scale > 1) {
        e.preventDefault();
        ui.lightbox.tx = e.touches[0].clientX - ui.lightbox.startX;
        ui.lightbox.ty = e.touches[0].clientY - ui.lightbox.startY;
        applyLightboxTransform();
      }
    }, { passive: false });

    vp.addEventListener('touchend', function () {
      ui.lightbox.dragging = false;
      ui.lightbox.pinchDist = 0;
      applyLightboxTransform();
    }, { passive: true });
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
        : '<div class="brand-pending"><span class="brand-pending-top">' + U.icon('image') + '<span>' + U.escapeHtml(b.name) + '</span></span><span class="brand-pending-note">Logo pendiente</span></div>';
      var tag = hasProducts ? 'button type="button"' : 'div';
      var closeTag = hasProducts ? '</button>' : '</div>';
      return '<' + tag + ' class="brand-card' + (hasProducts ? ' is-clickable' : '') + (!logoSrc ? ' is-pending' : '') + '"' +
        (hasProducts ? ' data-brand-pick="' + U.escapeHtml(b.id) + '" title="Filtrar productos de ' + U.escapeHtml(b.name) + '"' : '') +
        '>' + inner + closeTag;
    }).join('');
  }

  /* ---------------- Modal de Vista Rápida ---------------- */
  function openQuickView(productId) {
    var p = findProduct(productId);
    if (!p) return;
    var v = selectedVariantFor(p);
    ui.quickView = { productId: p.id, variantId: v ? v.id : null, qty: 1, imgIdx: ui.cardSlide[p.id] || 0 };
    renderQuickView();
    var modal = $('qv-modal');
    if (modal) { modal.hidden = false; void modal.offsetWidth; modal.classList.add('is-open'); }
    syncOverlayState();
  }
  function closeQuickView() {
    ui.quickView.productId = null;
    var modal = $('qv-modal');
    if (modal) { modal.classList.remove('is-open'); setTimeout(function () { if (!ui.quickView.productId) modal.hidden = true; }, 220); }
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

    var imgs = resolvedProductImages(p);
    if (ui.quickView.imgIdx >= imgs.length) ui.quickView.imgIdx = 0;

    var sku = (v && v.sku) || p.sku || '';
    var usd = v ? v.priceUsd : 0;
    var waHref = generalWaUrl('Hola, El Punto del Repostero. Tengo una consulta sobre: ' + p.name + (v && v.label ? ' (' + v.label + ')' : '') + '.');

    var metaItems = [];
    if (cat) metaItems.push(cat.name);
    if (brand) metaItems.push(brand.name);
    if (sku) metaItems.push('SKU: ' + sku);

    var thumbsHtml = imgs.length > 1
      ? '<div class="qv-thumbs">' + imgs.map(function (src, i) {
          return '<button type="button" class="qv-thumb' + (i === ui.quickView.imgIdx ? ' is-active' : '') + '" data-qv-thumb="' + i + '" aria-label="Ver foto ' + (i + 1) + '"><img src="' + U.escapeHtml(src) + '" alt=""></button>';
        }).join('') + '</div>'
      : '';

    box.innerHTML =
      '<div class="qv-media-col">' +
        '<div class="qv-media" data-qv-zoom="1" title="Toca para hacer zoom">' +
          productSingleImgHtml(p, cat, ui.quickView.imgIdx) +
          '<div class="card-badges">' + stockBadgeHtml(st) + extraBadgeHtml(p) + '</div>' +
        '</div>' +
        thumbsHtml +
      '</div>' +
      '<div class="qv-info">' +
        '<div class="qv-meta">' + U.escapeHtml(metaItems.join(' · ')) + '</div>' +
        '<h2 class="qv-title" id="qv-title">' + U.escapeHtml(p.name) + '</h2>' +
        (p.description ? '<p class="qv-desc">' + U.escapeHtml(p.description) + '</p>' : '') +
        '<div class="qv-price-box">' +
          '<span class="qv-price-usd tabular">' + U.escapeHtml(U.formatUsd(usd)) + '</span>' +
          '<span class="qv-price-bs tabular">' + U.escapeHtml(priceBsText(usd)) + '</span>' +
        '</div>' +
        (vs.length ? (
          '<div><div class="qv-section-label">Presentación</div><div class="qv-variants">' + vs.map(function (it) {
            var vst = U.variantStock(it);
            return '<button type="button" class="qv-var-btn' + (v && it.id === v.id ? ' is-selected' : '') + (vst === 'out' ? ' is-var-out' : '') +
              '" data-qv-var="' + U.escapeHtml(it.id) + '">' + U.escapeHtml(it.label) + '</button>';
          }).join('') + '</div></div>'
        ) : '') +
        (st !== 'out' ? (
          '<div class="qv-qty-row">' +
            '<span class="qv-section-label" style="margin:0">Cantidad</span>' +
            '<div class="qty-stepper">' +
              '<button type="button" data-qv-qty="-1"' + (ui.quickView.qty <= 1 ? ' disabled' : '') + ' aria-label="Disminuir">' + U.icon('minus') + '</button>' +
              '<span class="tabular">' + ui.quickView.qty + '</span>' +
              '<button type="button" data-qv-qty="1"' + (ui.quickView.qty >= max ? ' disabled' : '') + ' aria-label="Aumentar">' + U.icon('plus') + '</button>' +
            '</div>' +
          '</div>'
        ) : '') +
        '<div class="qv-actions">' +
          '<button type="button" class="btn btn-primary btn-block" id="qv-add-btn"' + (st === 'out' ? ' disabled' : '') + '>' +
            U.icon('cart') + '<span>' + (st === 'out' ? 'Presentación agotada' : 'Agregar al carrito · ' + U.formatUsd(usd * ui.quickView.qty)) + '</span>' +
          '</button>' +
          '<div class="qv-actions-row">' +
            '<a class="btn btn-secondary btn-sm" href="' + U.escapeHtml(waHref) + '" target="_blank" rel="noopener noreferrer">' + U.icon('whatsapp') + '<span>Asesoría / Dudas</span></a>' +
            '<button type="button" class="btn btn-secondary btn-sm" id="qv-copy-link">' + U.icon('link') + '<span>Copiar enlace</span></button>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function productShareUrl(productId) {
    return window.location.href.split('?')[0].split('#')[0] + '?producto=' + encodeURIComponent(productId);
  }
  function checkDeepLink() {
    var id = null;
    try { id = new URLSearchParams(window.location.search).get('producto'); } catch (e) {}
    if (!id && window.location.hash) {
      var m = /^#producto=([^&]+)/.exec(window.location.hash);
      if (m) id = decodeURIComponent(m[1]);
    }
    if (id && findProduct(id)) openQuickView(id);
  }

  /* ---------------- Carrito (conteo por producto único + botón Vaciar) ---------------- */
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
    // Regla obligatoria: conteo por PRODUCTOS ÚNICOS, NO por suma de unidades
    var count = uniqueCartCount();
    [$('cart-count'), $('float-cart-count')].forEach(function (badge) {
      if (!badge) return;
      badge.textContent = String(count);
      badge.setAttribute('data-count', String(count));
      if (bump && count > 0) {
        badge.classList.remove('is-bump');
        void badge.offsetWidth;
        badge.classList.add('is-bump');
        setTimeout(function () { badge.classList.remove('is-bump'); }, 220);
      }
    });
    var emptyBtn = $('cart-empty-btn');
    if (emptyBtn) {
      emptyBtn.hidden = count === 0;
      if (!ui.emptyCartArmed) emptyBtn.textContent = 'Vaciar';
    }
  }

  function addToCart(productId, variantId, deltaQty) {
    var p = findProduct(productId);
    if (!p) return;
    var v = (p.variants || []).filter(function (x) { return x.id === variantId; })[0];
    if (!v || U.variantStock(v) === 'out') { U.toast('Esta presentación está agotada', 'error'); return; }
    var max = U.maxQty(v), idx = -1;
    for (var i = 0; i < ui.cart.length; i++) {
      if (ui.cart[i].productId === productId && ui.cart[i].variantId === variantId) { idx = i; break; }
    }
    if (idx === -1) {
      if (deltaQty > 0) ui.cart.push({ productId: productId, variantId: variantId, qty: Math.min(max, deltaQty) });
    } else {
      var next = ui.cart[idx].qty + deltaQty;
      if (next > max) { ui.cart[idx].qty = max; U.toast('Es todo el stock disponible (' + max + ')'); }
      else if (next <= 0) ui.cart.splice(idx, 1);
      else ui.cart[idx].qty = next;
    }
    S.saveCart(ui.cart);
    updateCartBadge(deltaQty > 0);
    refreshSingleCard(productId);
    if (ui.cartOpen) renderCartDrawer();
  }

  function openCart() {
    ui.cartOpen = true;
    ui.emptyCartArmed = false;
    renderCartDrawer();
    var drawer = $('cart-drawer');
    if (drawer) { drawer.classList.add('is-open'); drawer.setAttribute('aria-hidden', 'false'); }
    syncOverlayState();
  }
  function closeCart() {
    ui.cartOpen = false;
    ui.emptyCartArmed = false;
    var drawer = $('cart-drawer');
    if (drawer) { drawer.classList.remove('is-open'); drawer.setAttribute('aria-hidden', 'true'); }
    syncOverlayState();
  }

  function renderCartDrawer() {
    var body = $('cart-body'), foot = $('cart-foot');
    if (!body || !foot) return;
    var lines = cartLines();
    updateCartBadge(false);

    if (!lines.length) {
      body.innerHTML =
        '<div class="empty-state" style="margin-top:16px">' + U.icon('cart') +
          '<h3>Tu carrito está vacío</h3>' +
          '<p>Agrega insumos desde el catálogo para enviar tu pedido en tiempo real.</p>' +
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
      { id: 'delivery', label: 'Delivery en Puerto Ordaz', note: 'Coordinar tarifa aparte' }
    ];
    var errs = ui.checkout.errors || {};

    var itemsHtml = lines.map(function (l) {
      var cat = findCategory(l.product.categoryId);
      var max = U.maxQty(l.variant);
      return '<div class="cart-item">' +
        '<div class="cart-thumb">' + productSingleImgHtml(l.product, cat, 0) + '</div>' +
        '<div>' +
          '<div class="cart-item-name">' + U.escapeHtml(l.name) + '</div>' +
          (l.variantLabel ? '<div class="cart-item-var">' + U.escapeHtml(l.variantLabel) + '</div>' : '') +
          '<div class="cart-item-price tabular">' + U.escapeHtml(U.formatUsd(l.priceUsd)) + ' c/u · ' + l.qty + (l.qty === 1 ? ' unidad' : ' unidades') + '</div>' +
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
      '<form class="checkout-form" id="checkout-form" novalidate>' +
        '<div class="checkout-row-2">' +
          '<div>' +
            '<label class="field-label" for="ck-first">Nombre *</label>' +
            '<input class="field-input' + (errs.firstName ? ' is-invalid' : '') + '" id="ck-first" name="firstName" required maxlength="50" autocomplete="given-name" placeholder="Tu nombre" value="' + U.escapeHtml(ui.checkout.firstName) + '">' +
            (errs.firstName ? '<span class="field-error">' + U.escapeHtml(errs.firstName) + '</span>' : '') +
          '</div>' +
          '<div>' +
            '<label class="field-label" for="ck-last">Apellido *</label>' +
            '<input class="field-input' + (errs.lastName ? ' is-invalid' : '') + '" id="ck-last" name="lastName" required maxlength="50" autocomplete="family-name" placeholder="Tu apellido" value="' + U.escapeHtml(ui.checkout.lastName) + '">' +
            (errs.lastName ? '<span class="field-error">' + U.escapeHtml(errs.lastName) + '</span>' : '') +
          '</div>' +
        '</div>' +
        '<div>' +
          '<label class="field-label" for="ck-phone">Teléfono (WhatsApp) *</label>' +
          '<input class="field-input tabular' + (errs.phone ? ' is-invalid' : '') + '" id="ck-phone" name="phone" type="tel" required maxlength="25" autocomplete="tel" placeholder="Ej. 0424-123-4567" value="' + U.escapeHtml(ui.checkout.phone) + '">' +
          (errs.phone ? '<span class="field-error">' + U.escapeHtml(errs.phone) + '</span>' : '') +
        '</div>' +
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
          '<label class="field-label" for="ck-zone">Zona / punto de referencia</label>' +
          '<input class="field-input" id="ck-zone" name="zone" maxlength="140" placeholder="Ej. Alta Vista, Puerto Ordaz…" value="' + U.escapeHtml(ui.checkout.zone) + '">' +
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
          '<textarea class="field-textarea" id="ck-notes" name="notes" rows="2" maxlength="300" placeholder="Hora aproximada de retiro, detalles, etc.">' + U.escapeHtml(ui.checkout.notes) + '</textarea>' +
        '</div>' +
        '<div class="legal-check-box">' +
          '<div class="legal-check-row">' +
            '<input type="checkbox" id="ck-legal"' + (ui.checkout.acceptedPolicies ? ' checked' : '') + '>' +
            '<span><label for="ck-legal" style="cursor:pointer">He leído y acepto las </label><button type="button" class="legal-link-btn" id="open-legal-btn">Políticas de Privacidad y los Términos y Condiciones</button>.</span>' +
          '</div>' +
          (errs.acceptedPolicies ? '<span class="field-error">' + U.escapeHtml(errs.acceptedPolicies) + '</span>' : '') +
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
        '<div class="summary-row is-bs"><span>Equivalente Bs.' + (U.isValidRate(bcvSt.rate) ? ' (BCV ' + U.escapeHtml(U.formatBsNumber(bcvSt.rate)) + ')' : '') + '</span><span class="tabular">' + U.escapeHtml(totalBs ? U.formatBs(totalBs) : 'Por confirmar') + '</span></div>' +
      '</div>' +
      '<button type="submit" form="checkout-form" class="btn btn-primary btn-lg btn-block" id="submit-order-btn"' + (ui.checkout.submitting ? ' disabled' : '') + '>' +
        '<span>' + (ui.checkout.submitting ? 'Enviando pedido…' : 'Enviar pedido') + '</span>' +
      '</button>';
  }

  /* ---------------- Envío de pedido + Pantalla de Espera en Tiempo Real ---------------- */
  function validateCheckout() {
    var e = {};
    if (!String(ui.checkout.firstName || '').trim()) e.firstName = 'Rellena este campo';
    if (!String(ui.checkout.lastName || '').trim()) e.lastName = 'Rellena este campo';
    var ph = String(ui.checkout.phone || '').trim();
    if (!ph) e.phone = 'Rellena este campo';
    else if (!U.isValidPhone(ph)) e.phone = 'Ingresa un teléfono válido (ej. 0424-123-4567)';
    if (!ui.checkout.acceptedPolicies) e.acceptedPolicies = 'Debes aceptar las Políticas de Privacidad y Términos y Condiciones';
    ui.checkout.errors = e;
    return Object.keys(e).length === 0;
  }

  function submitOrder(e) {
    e.preventDefault();
    var lines = cartLines();
    if (!lines.length || ui.checkout.submitting) return;

    // Desbloquear Web Audio y solicitar notificaciones dentro del gesto del usuario
    U.unlockAudio();
    U.requestNotificationPermission();

    if (!validateCheckout()) {
      renderCartDrawer();
      var firstErr = document.querySelector('#checkout-form .is-invalid, #checkout-form .field-error');
      if (firstErr) firstErr.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    var bcvSt = BCV.getStatus();
    var totalUsd = U.round2(lines.reduce(function (a, l) { return a + l.subtotalUsd; }, 0));
    var bcvRate = U.isValidRate(bcvSt.rate) ? bcvSt.rate : null;
    var totalBs = bcvRate ? U.round2(totalUsd * bcvRate) : null;
    var fullName = (ui.checkout.firstName.trim() + ' ' + ui.checkout.lastName.trim()).trim().slice(0, 120);

    var order = {
      code: U.orderCode(),
      status: 'pendiente',
      source: 'web',
      customer: { name: fullName, phone: ui.checkout.phone.trim().slice(0, 30) },
      delivery: { mode: ui.checkout.deliveryMode || 'pickup', zone: String(ui.checkout.zone || '').trim().slice(0, 160) },
      paymentMethod: ui.checkout.payment || '',
      notes: String(ui.checkout.notes || '').trim().slice(0, 400),
      acceptedPolicies: true,
      rejectReason: '',
      adminNote: '',
      items: lines.map(function (l) {
        return { productId: l.productId, variantId: l.variantId, name: l.name, variantLabel: l.variantLabel, sku: l.sku, qty: l.qty, priceUsd: l.priceUsd };
      }),
      totalUsd: totalUsd,
      bcvRate: bcvRate,
      bcvSource: bcvRate ? bcvSt.sourceLabel : '',
      totalBs: totalBs
    };

    ui.checkout.submitting = true;
    renderCartDrawer();

    S.addOrder(order).then(function (saved) {
      ui.checkout.submitting = false;
      if (saved._remoteSaved === false) {
        U.toast('No pudimos conectar con la tienda en línea. Intenta de nuevo en unos segundos.', 'error');
        renderCartDrawer();
        return;
      }
      // Limpia el carrito y abre la pantalla de espera en tiempo real
      ui.cart = [];
      S.saveCart([]);
      updateCartBadge(false);
      renderCatalog();
      closeCart();
      startTrackingOrder(saved, true);
    });
  }

  function startTrackingOrder(order, openModalNow) {
    stopTrackingOrder();
    ui.activeOrder = order;
    S.set(ACTIVE_ORDER_KEY, { code: order.code, order: order, at: Date.now() });
    updateActiveOrderPill();
    if (openModalNow) openTrackerModal();

    if (order.status === 'pendiente' && S.supabase.isActive()) {
      ui.unsubOrder = S.supabase.subscribeCustomerOrder(order.code, function (updated) {
        var prevStatus = ui.activeOrder && ui.activeOrder.status;
        ui.activeOrder = updated;
        S.set(ACTIVE_ORDER_KEY, { code: updated.code, order: updated, at: Date.now() });
        updateActiveOrderPill();

        if (prevStatus === 'pendiente' && updated.status !== 'pendiente') {
          var isRej = updated.status === 'rechazado';
          U.playAlertSound(isRej ? 'rejected' : 'accepted');
          var notifTitle = isRej ? 'Pedido rechazado' : (updated.status === 'aceptado_con_condiciones' ? 'Pedido aceptado con condiciones' : '¡Pedido aceptado!');
          U.notifyUser(notifTitle + ' · ' + updated.code, isRej ? (updated.rejectReason || '') : 'El Punto del Repostero respondió a tu pedido.');
          if (!ui.trackerOpen) openTrackerModal();
          else renderTrackerModal();
          stopTrackingOrder(); // estado final alcanzado
        } else if (ui.trackerOpen) {
          renderTrackerModal();
        }
      });
    }
  }

  function stopTrackingOrder() {
    if (ui.unsubOrder) { try { ui.unsubOrder(); } catch (e) {} ui.unsubOrder = null; }
  }

  function updateActiveOrderPill() {
    var pill = $('active-order-pill'), txt = $('active-order-pill-text');
    if (!pill || !txt) return;
    if (!ui.activeOrder) { pill.hidden = true; return; }
    var stMap = { pendiente: 'Esperando…', aceptado: 'Aceptado', aceptado_con_condiciones: 'Con condiciones', rechazado: 'Rechazado' };
    txt.textContent = ui.activeOrder.code + ' · ' + (stMap[ui.activeOrder.status] || 'Ver pedido');
    pill.hidden = false;
  }

  function openTrackerModal() {
    ui.trackerOpen = true;
    renderTrackerModal();
    var m = $('tracker-modal');
    if (m) { m.hidden = false; void m.offsetWidth; m.classList.add('is-open'); }
    syncOverlayState();
  }
  function closeTrackerModal() {
    ui.trackerOpen = false;
    var m = $('tracker-modal');
    if (m) { m.classList.remove('is-open'); setTimeout(function () { if (!ui.trackerOpen) m.hidden = true; }, 220); }
    syncOverlayState();
  }

  function renderTrackerModal() {
    var box = $('tracker-body'), o = ui.activeOrder;
    if (!box || !o) return;
    var cfg = S.getConfig();
    var waNum = String(cfg.whatsappNumber || '584249230730').replace(/\D/g, '');
    var itemsSummary = (o.items || []).map(function (it) {
      return '• ' + it.qty + ' × ' + it.name + (it.variantLabel ? ' (' + it.variantLabel + ')' : '') + ' — ' + U.formatUsd(U.round2(it.priceUsd * it.qty));
    }).join('<br>');

    if (o.status === 'pendiente') {
      box.innerHTML =
        '<div class="tracker-spinner" aria-hidden="true"></div>' +
        '<span class="tracker-live-pill"><span class="pulse-dot"></span>Conectado en tiempo real</span>' +
        '<h2 id="tracker-title">Esperando confirmación de El Punto del Repostero…</h2>' +
        '<span class="tracker-code tabular">Código: ' + U.escapeHtml(o.code) + '</span>' +
        '<p style="font-size:13.5px;color:var(--text-secondary)">Tu pedido ya fue enviado al panel del local. Mantén esta pantalla abierta: te avisaremos con sonido en cuanto respondan.</p>' +
        '<div class="tracker-box is-neutral">' +
          '<span class="tracker-box-label">Resumen (' + U.escapeHtml(U.formatUsd(o.totalUsd)) + (o.totalBs ? ' · ' + U.escapeHtml(U.formatBs(o.totalBs)) : '') + ')</span>' +
          itemsSummary +
        '</div>' +
        '<div class="tracker-actions">' +
          '<button type="button" class="btn btn-secondary btn-block" id="tracker-minimize">Seguir viendo el catálogo mientras espero</button>' +
        '</div>';
      return;
    }

    if (o.status === 'aceptado') {
      var msgAcc = 'Hola, El Punto del Repostero. Gracias por aceptar mi pedido ' + o.code + '. Quedo atento(a) para coordinar el pago y la hora de retiro.';
      var hrefAcc = 'https://wa.me/' + waNum + '?text=' + encodeURIComponent(msgAcc);
      box.innerHTML =
        '<div class="tracker-icon-circle is-ok">' + U.icon('checkCircle') + '</div>' +
        '<h2 id="tracker-title">Pedido aceptado</h2>' +
        '<span class="tracker-code tabular">Código: ' + U.escapeHtml(o.code) + '</span>' +
        '<p style="font-size:14px;color:var(--text-primary)"><strong>¡Confirmado!</strong> El Punto del Repostero se pondrá en contacto contigo por WhatsApp para coordinar el pago y la hora de retiro en el local.</p>' +
        '<div class="tracker-box is-neutral">' +
          '<span class="tracker-box-label">Total confirmado: ' + U.escapeHtml(U.formatUsd(o.totalUsd)) + (o.totalBs ? ' · ' + U.escapeHtml(U.formatBs(o.totalBs)) : '') + '</span>' +
          itemsSummary +
        '</div>' +
        '<div class="tracker-actions">' +
          '<a class="btn btn-wa btn-block" href="' + U.escapeHtml(hrefAcc) + '" target="_blank" rel="noopener noreferrer">' + U.icon('whatsapp') + '<span>Escribir primero por WhatsApp (opcional)</span></a>' +
          '<button type="button" class="btn btn-secondary btn-block" id="tracker-finish-btn">Volver al catálogo</button>' +
        '</div>';
      return;
    }

    if (o.status === 'aceptado_con_condiciones') {
      var msgCond = 'Hola, El Punto del Repostero. Mi pedido ' + o.code + ' fue aceptado con condiciones. ¿Me podrían indicar cuáles son las condiciones para coordinar?';
      var hrefCond = 'https://wa.me/' + waNum + '?text=' + encodeURIComponent(msgCond);
      box.innerHTML =
        '<div class="tracker-icon-circle is-cond">' + U.icon('alert') + '</div>' +
        '<h2 id="tracker-title">Pedido aceptado con condiciones</h2>' +
        '<span class="tracker-code tabular">Código: ' + U.escapeHtml(o.code) + '</span>' +
        '<p style="font-size:14px;color:var(--text-secondary)">Tu pedido fue aprobado con observaciones. Escríbenos por WhatsApp para confirmar los detalles.</p>' +
        (o.adminNote ? '<div class="tracker-box is-cond"><span class="tracker-box-label">Nota del administrador</span>' + U.escapeHtml(o.adminNote) + '</div>' : '') +
        '<div class="tracker-actions">' +
          '<a class="btn btn-wa btn-block" href="' + U.escapeHtml(hrefCond) + '" target="_blank" rel="noopener noreferrer">' + U.icon('whatsapp') + '<span>Consultar condiciones por WhatsApp</span></a>' +
          '<button type="button" class="btn btn-secondary btn-block" id="tracker-finish-btn">Volver al catálogo</button>' +
        '</div>';
      return;
    }

    // Rechazado
    box.innerHTML =
      '<div class="tracker-icon-circle is-rej">' + U.icon('xCircle') + '</div>' +
      '<h2 id="tracker-title" style="color:var(--state-danger)">Pedido rechazado</h2>' +
      '<span class="tracker-code tabular">Código: ' + U.escapeHtml(o.code) + '</span>' +
      '<div class="tracker-box is-rej">' +
        '<span class="tracker-box-label">Motivo indicado por la tienda</span>' +
        '<strong>' + U.escapeHtml(o.rejectReason || 'No fue posible procesar el pedido en este momento.') + '</strong>' +
      '</div>' +
      '<div class="tracker-actions">' +
        '<a class="btn btn-secondary btn-block" href="' + U.escapeHtml(generalWaUrl('Hola, El Punto del Repostero. Tengo una duda sobre mi pedido ' + o.code + '.')) + '" target="_blank" rel="noopener noreferrer">' + U.icon('whatsapp') + '<span>Consultar por WhatsApp</span></a>' +
        '<button type="button" class="btn btn-primary btn-block" id="tracker-finish-btn">Volver al catálogo</button>' +
      '</div>';
  }

  function restoreActiveOrderIfRecent() {
    var saved = S.get(ACTIVE_ORDER_KEY, null);
    if (!saved || !saved.code || !saved.order) return;
    // Conserva el seguimiento hasta por 12 horas
    if (Date.now() - (saved.at || 0) > 12 * 3600 * 1000) { S.remove(ACTIVE_ORDER_KEY); return; }
    ui.activeOrder = saved.order;
    updateActiveOrderPill();
    if (S.supabase.isActive()) {
      S.supabase.fetchOrderByCode(saved.code).then(function (fresh) {
        if (!fresh) return;
        ui.activeOrder = fresh;
        S.set(ACTIVE_ORDER_KEY, { code: fresh.code, order: fresh, at: Date.now() });
        updateActiveOrderPill();
        if (fresh.status === 'pendiente') startTrackingOrder(fresh, false);
      }, function () {});
    }
  }

  /* ---------------- Modal Bases Legales ---------------- */
  function openLegalModal() {
    ui.legalOpen = true;
    var m = $('legal-modal');
    if (m) { m.hidden = false; void m.offsetWidth; m.classList.add('is-open'); }
    syncOverlayState();
  }
  function closeLegalModal() {
    ui.legalOpen = false;
    var m = $('legal-modal');
    if (m) { m.classList.remove('is-open'); setTimeout(function () { if (!ui.legalOpen) m.hidden = true; }, 220); }
    syncOverlayState();
  }

  /* ---------------- Mega menú, Bottom Sheet y Backdrop ---------------- */
  function toggleMega(force) {
    ui.megaOpen = typeof force === 'boolean' ? force : !ui.megaOpen;
    if ($('mega-menu')) $('mega-menu').hidden = !ui.megaOpen;
    if ($('mega-trigger')) $('mega-trigger').setAttribute('aria-expanded', String(ui.megaOpen));
  }
  function openMobileSheet() {
    ui.sheetOpen = true;
    var sheet = $('mobile-sheet');
    if (sheet) { sheet.classList.add('is-open'); sheet.setAttribute('aria-hidden', 'false'); }
    if ($('mobile-sheet-open')) $('mobile-sheet-open').setAttribute('aria-expanded', 'true');
    syncOverlayState();
  }
  function closeMobileSheet() {
    ui.sheetOpen = false;
    var sheet = $('mobile-sheet');
    if (sheet) { sheet.classList.remove('is-open'); sheet.setAttribute('aria-hidden', 'true'); sheet.style.transform = ''; }
    if ($('mobile-sheet-open')) $('mobile-sheet-open').setAttribute('aria-expanded', 'false');
    syncOverlayState();
  }
  function syncOverlayState() {
    var any = ui.cartOpen || ui.sheetOpen || !!ui.quickView.productId || ui.legalOpen || ui.trackerOpen || ui.lightbox.open;
    if ($('backdrop')) $('backdrop').classList.toggle('is-open', any && !ui.lightbox.open);
    document.body.classList.toggle('no-scroll', any);
    if ($('float-stack')) $('float-stack').classList.toggle('is-hidden', any);
    if ($('float-left-stack')) $('float-left-stack').classList.toggle('is-hidden', any);
  }

  function selectCategory(catId, scrollToCatalog) {
    ui.category = catId || 'all';
    renderCategoryMenus();
    renderCatalog();
    if (scrollToCatalog && $('catalogo')) $('catalogo').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function resetFilters() {
    ui.category = 'all'; ui.brand = ''; ui.search = ''; ui.sort = 'featured'; ui.onlyAvailable = false;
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
      'welcome-enter-ico': 'chevronRight',
      'bcv-refresh': 'refresh',
      'top-location-ico': 'pin',
      'mega-chevron': 'chevronDown',
      'search-jump-btn': 'search',
      'header-wa-ico': 'whatsapp',
      'header-cart-ico': 'cart',
      'float-cart-ico': 'cart',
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
      'legal-close': 'close',
      'legal-ico': 'shield',
      'tracker-close': 'close',
      'cart-close-btn': 'close',
      'mobile-sheet-close': 'close'
    };
    Object.keys(map).forEach(function (id) { var el = $(id); if (el) el.innerHTML = U.icon(map[id]); });
    if ($('schedule-title')) $('schedule-title').innerHTML = U.icon('clock') + '<span>Horario de atención</span>';
  }

  /* ---------------- Enlace de eventos ---------------- */
  function bindEvents() {
    $('bcv-refresh').addEventListener('click', function () {
      BCV.refreshRate(true).then(function (st) {
        if (U.isValidRate(st.rate)) U.toast('Tasa BCV: ' + U.formatBs(st.rate), 'ok');
      });
    });

    // Flechas de categorías ‹ / ›
    $('cat-prev').addEventListener('click', function () { scrollCategoryStrip(-1); });
    $('cat-next').addEventListener('click', function () { scrollCategoryStrip(1); });
    $('cat-strip').addEventListener('scroll', U.debounce(updateCatNavButtons, 60), { passive: true });
    window.addEventListener('resize', U.debounce(updateCatNavButtons, 120), { passive: true });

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
      ui.search = ''; $('search-input').value = ''; $('mob-search-input').value = '';
      renderCatalog(); $('search-input').focus();
    });

    $('brand-filter').addEventListener('change', function (e) { ui.brand = e.target.value; renderCatalog(); });
    $('sort-select').addEventListener('change', function (e) { ui.sort = e.target.value; renderCatalog(); });
    $('avail-only').addEventListener('change', function (e) { ui.onlyAvailable = e.target.checked; renderCatalog(); });
    $('clear-filters-btn').addEventListener('click', resetFilters);

    // Hero carrusel
    $('hero-prev').addEventListener('click', function () { stepHero(-1); startHeroAutoplay(); });
    $('hero-next').addEventListener('click', function () { stepHero(1); startHeroAutoplay(); });
    $('hero-dots').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-hero-dot]');
      if (!btn) return;
      ui.heroIndex = parseInt(btn.getAttribute('data-hero-dot'), 10) || 0;
      renderHero(); startHeroAutoplay();
    });
    var heroShell = $('hero-shell');
    heroShell.addEventListener('mouseenter', function () { ui.heroPaused = true; });
    heroShell.addEventListener('mouseleave', function () { ui.heroPaused = false; });
    var swipeX0 = null;
    heroShell.addEventListener('touchstart', function (e) { swipeX0 = e.touches[0].clientX; }, { passive: true });
    heroShell.addEventListener('touchend', function (e) {
      if (swipeX0 == null) return;
      var dx = e.changedTouches[0].clientX - swipeX0; swipeX0 = null;
      if (Math.abs(dx) > 48) { stepHero(dx < 0 ? 1 : -1); startHeroAutoplay(); }
    }, { passive: true });

    // Carrito (botón header + botón flotante esquina inferior derecha + botón Vaciar)
    $('cart-open-btn').addEventListener('click', openCart);
    $('float-cart-btn').addEventListener('click', openCart);
    $('cart-close-btn').addEventListener('click', closeCart);
    $('cart-empty-btn').addEventListener('click', function () {
      if (!ui.cart.length) return;
      if (!ui.emptyCartArmed) {
        ui.emptyCartArmed = true;
        this.textContent = '¿Confirmar vaciar?';
        clearTimeout(ui.emptyCartTimer);
        var self = this;
        ui.emptyCartTimer = setTimeout(function () { ui.emptyCartArmed = false; self.textContent = 'Vaciar'; }, 4000);
        return;
      }
      clearTimeout(ui.emptyCartTimer);
      ui.emptyCartArmed = false;
      ui.cart = [];
      S.saveCart([]);
      updateCartBadge(false);
      renderCatalog();
      renderCartDrawer();
      U.toast('Carrito vaciado');
    });

    // Lightbox controles
    $('lb-close').addEventListener('click', closeLightbox);
    $('lb-prev').addEventListener('click', function () { stepLightbox(-1); });
    $('lb-next').addEventListener('click', function () { stepLightbox(1); });
    $('lb-zoom-in').addEventListener('click', function () { setLightboxZoom(ui.lightbox.scale + 0.5); });
    $('lb-zoom-out').addEventListener('click', function () { setLightboxZoom(ui.lightbox.scale - 0.5); });
    $('lb-zoom-reset').addEventListener('click', function () { setLightboxZoom(1); });
    $('lb-stage').addEventListener('click', function (e) {
      if (e.target === $('lb-stage') || e.target === $('lb-viewport')) closeLightbox();
    });
    bindLightboxGestures();

    // Modales auxiliares
    $('mobile-sheet-open').addEventListener('click', openMobileSheet);
    $('mobile-sheet-close').addEventListener('click', closeMobileSheet);
    $('qv-close').addEventListener('click', closeQuickView);
    $('legal-close').addEventListener('click', closeLegalModal);
    $('legal-modal').addEventListener('click', function (e) { if (e.target === $('legal-modal')) closeLegalModal(); });
    $('legal-accept-btn').addEventListener('click', function () {
      ui.checkout.acceptedPolicies = true;
      delete ui.checkout.errors.acceptedPolicies;
      closeLegalModal();
      if (ui.cartOpen) renderCartDrawer();
    });
    $('tracker-close').addEventListener('click', closeTrackerModal);
    $('tracker-modal').addEventListener('click', function (e) { if (e.target === $('tracker-modal')) closeTrackerModal(); });
    $('active-order-pill').addEventListener('click', openTrackerModal);

    $('backdrop').addEventListener('click', function () {
      if (ui.legalOpen) { closeLegalModal(); return; }
      if (ui.trackerOpen) { closeTrackerModal(); return; }
      if (ui.cartOpen) closeCart();
      if (ui.sheetOpen) closeMobileSheet();
      if (ui.quickView.productId) closeQuickView();
    });

    // Bottom sheet swipe down
    var handle = $('sheet-handle'), sheetEl = $('mobile-sheet'), y0 = null;
    handle.addEventListener('touchstart', function (e) { y0 = e.touches[0].clientY; sheetEl.style.transition = 'none'; }, { passive: true });
    handle.addEventListener('touchmove', function (e) { if (y0 != null) sheetEl.style.transform = 'translateY(' + Math.max(0, e.touches[0].clientY - y0) + 'px)'; }, { passive: true });
    handle.addEventListener('touchend', function (e) {
      if (y0 == null) return;
      var dy = e.changedTouches[0].clientY - y0; y0 = null; sheetEl.style.transition = '';
      if (dy > 90) closeMobileSheet(); else sheetEl.style.transform = '';
    }, { passive: true });

    // Teclado
    document.addEventListener('keydown', function (e) {
      if (ui.lightbox.open) {
        if (e.key === 'Escape') closeLightbox();
        else if (e.key === 'ArrowLeft') stepLightbox(-1);
        else if (e.key === 'ArrowRight') stepLightbox(1);
        else if (e.key === '+' || e.key === '=') setLightboxZoom(ui.lightbox.scale + 0.5);
        else if (e.key === '-') setLightboxZoom(ui.lightbox.scale - 0.5);
        return;
      }
      if (e.key === 'Escape') {
        if (ui.legalOpen) closeLegalModal();
        else if (ui.trackerOpen) closeTrackerModal();
        else if (ui.megaOpen) toggleMega(false);
        else if (ui.quickView.productId) closeQuickView();
        else if (ui.cartOpen) closeCart();
        else if (ui.sheetOpen) closeMobileSheet();
      }
    });

    // Delegación general de clics
    document.addEventListener('click', function (e) {
      var t = e.target;

      // Hero banner → Zoom Lightbox
      var hZoom = t.closest('[data-hero-zoom]');
      if (hZoom) {
        var allHeroImgs = activeBanners().map(function (b) {
          var p = (window.innerWidth < 768 && b.imageMobile) ? b.imageMobile : (b.imageDesktop || b.imageMobile || '');
          return p ? U.safeUrl(U.resolveAsset(p)) : '';
        }).filter(Boolean);
        var curSrc = hZoom.getAttribute('data-hero-zoom');
        var idx = Math.max(0, allHeroImgs.indexOf(curSrc));
        openLightbox(allHeroImgs.length ? allHeroImgs : [curSrc], idx, hZoom.getAttribute('data-hero-title') || 'Destacado');
        return;
      }

      // Flechas de foto en tarjeta de producto (hasta 3 fotos)
      var cSlide = t.closest('[data-card-slide]');
      if (cSlide) {
        e.stopPropagation();
        stepCardImage(cSlide.getAttribute('data-pid'), parseInt(cSlide.getAttribute('data-card-slide'), 10));
        return;
      }

      // Clic en imagen de producto en tarjeta → Zoom Lightbox (o Vista Rápida si no tiene foto)
      var pZoom = t.closest('[data-zoom-pid]');
      if (pZoom) {
        var zpid = pZoom.getAttribute('data-zoom-pid');
        var zp = findProduct(zpid);
        if (zp) {
          var zImgs = resolvedProductImages(zp);
          if (zImgs.length) openLightbox(zImgs, ui.cardSlide[zpid] || 0, zp.name);
          else openQuickView(zpid);
        }
        return;
      }

      // CTA de hero con filtro de categoría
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
        U.toast('Agregado al carrito');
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
        S.saveCart(ui.cart); updateCartBadge(false); refreshSingleCard(rpid); renderCartDrawer();
        return;
      }

      var qvTrig = t.closest('[data-qv]');
      if (qvTrig) { openQuickView(qvTrig.getAttribute('data-qv')); return; }

      var qvThumb = t.closest('[data-qv-thumb]');
      if (qvThumb) { ui.quickView.imgIdx = parseInt(qvThumb.getAttribute('data-qv-thumb'), 10) || 0; renderQuickView(); return; }

      if (t.closest('[data-qv-zoom]')) {
        var qp = findProduct(ui.quickView.productId);
        if (qp) {
          var qImgs = resolvedProductImages(qp);
          if (qImgs.length) openLightbox(qImgs, ui.quickView.imgIdx, qp.name);
        }
        return;
      }

      var qvVar = t.closest('[data-qv-var]');
      if (qvVar) {
        ui.quickView.variantId = qvVar.getAttribute('data-qv-var');
        ui.selectedVariants[ui.quickView.productId] = ui.quickView.variantId;
        ui.quickView.qty = 1;
        renderQuickView(); refreshSingleCard(ui.quickView.productId);
        return;
      }

      var qvQty = t.closest('[data-qv-qty]');
      if (qvQty) { ui.quickView.qty += parseInt(qvQty.getAttribute('data-qv-qty'), 10); renderQuickView(); return; }

      if (t.closest('#qv-add-btn')) {
        addToCart(ui.quickView.productId, ui.quickView.variantId, ui.quickView.qty);
        U.toast('Agregado al carrito', 'ok');
        closeQuickView();
        return;
      }
      if (t.closest('#qv-copy-link')) {
        U.copyText(productShareUrl(ui.quickView.productId)).then(function (ok) {
          U.toast(ok ? 'Enlace copiado al portapapeles' : 'No se pudo copiar el enlace', ok ? 'ok' : 'error');
        });
        return;
      }

      if (t.closest('#open-legal-btn')) { e.preventDefault(); openLegalModal(); return; }
      if (t.closest('#tracker-minimize')) { closeTrackerModal(); return; }
      if (t.closest('#tracker-finish-btn')) {
        stopTrackingOrder();
        ui.activeOrder = null;
        S.remove(ACTIVE_ORDER_KEY);
        updateActiveOrderPill();
        closeTrackerModal();
        return;
      }

      var bPick = t.closest('[data-brand-pick]');
      if (bPick) {
        ui.brand = bPick.getAttribute('data-brand-pick');
        ui.category = 'all';
        renderBrandFilterSelect(); renderCategoryMenus(); renderCatalog();
        $('catalogo').scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }

      if (t.closest('#empty-reset-btn')) { resetFilters(); return; }
      if (t.closest('#cart-browse-btn')) { closeCart(); $('catalogo').scrollIntoView({ behavior: 'smooth' }); return; }
    });

    document.addEventListener('change', function (e) {
      var sel = e.target.closest('[data-var-select]');
      if (sel) {
        var pid = sel.getAttribute('data-var-select');
        ui.selectedVariants[pid] = sel.value;
        refreshSingleCard(pid);
        return;
      }
      if (e.target.name === 'deliveryMode') { ui.checkout.deliveryMode = e.target.value; renderCartDrawer(); }
      else if (e.target.id === 'ck-payment') { ui.checkout.payment = e.target.value; }
      else if (e.target.id === 'ck-legal') {
        ui.checkout.acceptedPolicies = e.target.checked;
        if (e.target.checked && ui.checkout.errors.acceptedPolicies) { delete ui.checkout.errors.acceptedPolicies; renderCartDrawer(); }
      }
    });

    document.addEventListener('input', function (e) {
      if (e.target.id === 'ck-first') { ui.checkout.firstName = e.target.value; delete ui.checkout.errors.firstName; e.target.classList.remove('is-invalid'); }
      else if (e.target.id === 'ck-last') { ui.checkout.lastName = e.target.value; delete ui.checkout.errors.lastName; e.target.classList.remove('is-invalid'); }
      else if (e.target.id === 'ck-phone') { ui.checkout.phone = e.target.value; delete ui.checkout.errors.phone; e.target.classList.remove('is-invalid'); }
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
      if (evt.type === 'cart') { loadCart(); updateCartBadge(false); renderCatalog(); if (ui.cartOpen) renderCartDrawer(); return; }
      if (evt.type === 'sync' || evt.type === 'data') { pruneCart(); renderAll(); }
    });

    window.addEventListener('hashchange', checkDeepLink);
  }

  function renderAll() {
    renderStoreStatus();
    renderBcvBar();
    renderBrandIdentity();
    renderHero();
    renderBrandFilterSelect();
    renderCategoryMenus();
    renderCatalog();
    renderBrandsSection();
    updateCartBadge(false);
    if (ui.quickView.productId) renderQuickView();
    if (ui.cartOpen) renderCartDrawer();
  }

  function init() {
    hydrateStaticIcons();
    renderLogoInto($('welcome-logo'), 86);
    renderLogoInto($('header-logo'), 44);
    renderLogoInto($('footer-logo'), 44);
    probeLogo();
    setupArrivalExperience();
    setupImageFallbackHandler();
    bindEvents();

    S.loadAll().then(function () {
      loadCart();
      renderAll();
      startHeroAutoplay();
      checkDeepLink();
      restoreActiveOrderIfRecent();
      setInterval(renderStoreStatus, 60000);
      BCV.init();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

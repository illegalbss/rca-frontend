/* ============================================
   MAIN.JS — Royal Crystal Academy
   Hero slider, scroll reveal, counter animation,
   navbar scroll behaviour, mobile menu, back to top
   ============================================ */

document.addEventListener('DOMContentLoaded', () => {

  /* ============================================
     HERO SLIDER
     ============================================ */
  const slides   = document.querySelectorAll('.hero-slide');
  const dots     = document.querySelectorAll('.hero-dot');
  const prevBtn  = document.getElementById('heroPrev');
  const nextBtn  = document.getElementById('heroNext');

  let currentSlide = 0;
  let sliderTimer  = null;

  function goToSlide(index) {
    slides[currentSlide].classList.remove('active');
    dots[currentSlide]?.classList.remove('active');
    currentSlide = (index + slides.length) % slides.length;
    slides[currentSlide].classList.add('active');
    dots[currentSlide]?.classList.add('active');
  }

  function startSlider() {
    sliderTimer = setInterval(() => goToSlide(currentSlide + 1), 5000);
  }

  function stopSlider() {
    clearInterval(sliderTimer);
  }

  if (slides.length > 0) {
    prevBtn?.addEventListener('click', () => { stopSlider(); goToSlide(currentSlide - 1); startSlider(); });
    nextBtn?.addEventListener('click', () => { stopSlider(); goToSlide(currentSlide + 1); startSlider(); });

    dots.forEach(dot => {
      dot.addEventListener('click', () => {
        stopSlider();
        goToSlide(parseInt(dot.dataset.index));
        startSlider();
      });
    });

    // Pause on hover
    const hero = document.getElementById('hero');
    hero?.addEventListener('mouseenter', stopSlider);
    hero?.addEventListener('mouseleave', startSlider);

    // Touch swipe support
    let touchStartX = 0;
    hero?.addEventListener('touchstart', e => { touchStartX = e.touches[0].clientX; }, { passive: true });
    hero?.addEventListener('touchend', e => {
      const diff = touchStartX - e.changedTouches[0].clientX;
      if (Math.abs(diff) > 50) {
        stopSlider();
        goToSlide(diff > 0 ? currentSlide + 1 : currentSlide - 1);
        startSlider();
      }
    });

    startSlider();
  }

  /* ============================================
     NAVBAR SCROLL BEHAVIOUR
     ============================================ */
  const header = document.getElementById('siteHeader');

  function handleScroll() {
    if (window.scrollY > 80) {
      header?.classList.add('scrolled');
    } else {
      header?.classList.remove('scrolled');
    }

    // Back to top
    const backToTop = document.getElementById('backToTop');
    if (backToTop) {
      if (window.scrollY > 400) {
        backToTop.classList.add('visible');
      } else {
        backToTop.classList.remove('visible');
      }
    }
  }

  window.addEventListener('scroll', handleScroll, { passive: true });
  handleScroll();

  /* ============================================
     MOBILE DRAWER
     ============================================ */
  const navToggle   = document.getElementById('navToggle');
  const navDrawer   = document.getElementById('navDrawer');
  const navOverlay  = document.getElementById('navOverlay');
  const drawerClose = document.getElementById('navDrawerClose');

  function openDrawer() {
    navDrawer?.classList.add('open');
    navOverlay?.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeDrawer() {
    navDrawer?.classList.remove('open');
    navOverlay?.classList.remove('open');
    document.body.style.overflow = '';
  }

  navToggle?.addEventListener('click', openDrawer);
  drawerClose?.addEventListener('click', closeDrawer);
  navOverlay?.addEventListener('click', closeDrawer);

  // Close drawer on nav link click
  document.querySelectorAll('.nav-drawer-links a').forEach(link => {
    link.addEventListener('click', closeDrawer);
  });

  /* ============================================
     BACK TO TOP
     ============================================ */
  document.getElementById('backToTop')?.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  /* ============================================
     SCROLL REVEAL
     ============================================ */
  const revealElements = document.querySelectorAll('.reveal');

  if ('IntersectionObserver' in window) {
    const revealObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

    revealElements.forEach(el => revealObserver.observe(el));
  } else {
    // Fallback for older browsers
    revealElements.forEach(el => el.classList.add('visible'));
  }

  /* ============================================
     COUNTER ANIMATION
     ============================================ */
  const counters = document.querySelectorAll('.stat-number[data-target]');

  function animateCounter(el) {
    const target = parseInt(el.dataset.target);
    const duration = 2000;
    const step = target / (duration / 16);
    let current = 0;

    const timer = setInterval(() => {
      current += step;
      if (current >= target) {
        current = target;
        clearInterval(timer);
      }
      el.textContent = Math.round(current);
    }, 16);
  }

  if ('IntersectionObserver' in window && counters.length > 0) {
    const counterObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          animateCounter(entry.target);
          counterObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.5 });

    counters.forEach(counter => counterObserver.observe(counter));
  }

  /* ============================================
     NEWSLETTER FORM
     ============================================ */
  document.querySelectorAll('.newsletter-form').forEach(form => {
    form.addEventListener('submit', e => {
      e.preventDefault();
      const input = form.querySelector('input');
      if (input?.value) {
        input.value = '';
        const btn = form.querySelector('button');
        if (btn) {
          btn.textContent = '✓ Subscribed!';
          setTimeout(() => { btn.textContent = 'Subscribe'; }, 3000);
        }
      }
    });
  });

  /* ============================================
     ACTIVE NAV LINK
     ============================================ */
  const currentPath = window.location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.nav-links a, .nav-drawer-links a').forEach(link => {
    const href = link.getAttribute('href');
    if (href === currentPath || (currentPath === '' && href === 'index.html')) {
      link.classList.add('active');
    } else {
      link.classList.remove('active');
    }
  });

});


/* ============================================
   GALLERY FILTER
   ============================================ */
document.querySelectorAll('.gallery-filter-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    // Update active button
    document.querySelectorAll('.gallery-filter-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    const filter = btn.dataset.filter;
    document.querySelectorAll('.gallery-card').forEach(card => {
      if (filter === 'all' || card.dataset.cat === filter) {
        card.classList.remove('hidden');
      } else {
        card.classList.add('hidden');
      }
    });
  });
});


/* ============================================
   HOMEPAGE — Dynamic Events
   Loads from the real database via GET /api/public/events
   (events the ICT Administrator/Head Teacher creates with
   audience "Everyone" in the admin Announcements → Events tab) —
   previously read from a localStorage key nothing ever wrote to,
   so an admin-created event never actually appeared here.
   ============================================ */
(async function loadHomepageEvents() {
  const box = document.getElementById('homepageEventsList');
  if (!box) return;
  const apiUrl = window.RCA_CONFIG?.API_URL || 'http://localhost:3000/api';
  const msg = t => { box.innerHTML = `<p style="color:rgba(255,255,255,0.6);font-size:0.9rem;text-align:center;padding:20px">${t}</p>`; };

  // The ONE next thing coming up, from events + School Calendar
  // (/public/events) and the term Programme of Events (/public/programme-events).
  const [ev, pr] = await Promise.all([
    fetch(`${apiUrl}/public/events`).then(r => r.ok ? r.json() : { events: [] }).catch(() => ({ events: [] })),
    fetch(`${apiUrl}/public/programme-events`).then(r => r.ok ? r.json() : { events: [] }).catch(() => ({ events: [] }))
  ]);
  const day = d => String(d || '').slice(0, 10);
  const lagosToday = new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 10);
  const today = pr.today || lagosToday;
  const all = [
    ...(ev.events || []).map(e => ({ title: e.title, start: day(e.event_date), end: day(e.end_date || e.event_date), time: e.time || '', place: e.location || '', note: e.description || '', kind: 'School Event' })),
    ...(pr.events || []).map(e => ({ title: e.title, start: e.start_date, end: e.end_date, time: e.time || '', place: '', note: '', kind: { exam: 'Test / Exam', holiday: 'Holiday', sports: 'Sports', special: 'Special Day', closing: 'Closing' }[e.type] || 'Programme' }))
  ].filter(e => e.start && e.end >= today).sort((a, b) => a.start.localeCompare(b.start));
  const next = all[0];
  if (!next) { msg('No upcoming events at this time.'); return; }

  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MONTHS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
  const [y, m, d] = next.start.split('-').map(Number);
  const [, m2, d2] = next.end.split('-').map(Number);
  const days = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(...today.split('-').map((v, i) => i === 1 ? v - 1 : +v))) / 86400000);
  const when = next.start <= today ? 'Happening today!' : days === 1 ? 'Tomorrow' : `In ${days} days`;
  const Mon = i => MONTHS[i].charAt(0) + MONTHS[i].slice(1).toLowerCase();
  const range = next.start === next.end ? '' : ` – ${d2} ${Mon(m2 - 1)}`;
  const weekday = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });

  box.innerHTML = `
    <article class="rca-spot" aria-live="polite">
      <div class="rca-spot-glow" aria-hidden="true"></div>
      <div class="rca-spot-date">
        <span class="rca-spot-day">${d}</span>
        <span class="rca-spot-month">${MONTHS[m - 1]}</span>
      </div>
      <div class="rca-spot-body">
        <span class="rca-spot-badge"><span class="rca-spot-dot"></span>Coming up · ${esc(when)}</span>
        <h3 class="rca-spot-title">${esc(next.title)}</h3>
        <p class="rca-spot-meta">${weekday}, ${d} ${Mon(m - 1)}${range}${next.time ? ' · ' + esc(next.time) : ''}${next.place ? ' · ' + esc(next.place) : ''}</p>
        ${next.note ? `<p class="rca-spot-note">${esc(next.note)}</p>` : ''}
        <span class="rca-spot-kind">${esc(next.kind)}</span>
      </div>
    </article>`;

  // Pop in when it scrolls into view.
  const card = box.querySelector('.rca-spot');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting) { card.classList.add('in'); io.disconnect(); } }), { threshold: 0.3 });
    io.observe(card);
  } else card.classList.add('in');
})();

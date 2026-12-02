/* Shared behaviour of every page: footer year, header line, gallery lightbox, FAQ, mobile menu, map links. */

// Keep the copyright year current across all pages.
document.addEventListener('DOMContentLoaded', function() {
    const currentYear = new Date().getFullYear();
    document.querySelectorAll('[data-current-year]').forEach(function(element) {
        element.textContent = currentYear;
    });
});

// Header: show the line under it once the page is scrolled (css: .header.is-scrolled::after).
// Also checked on load, so a reload halfway down or an anchor link shows it straight away.
(function() {
    const header = document.querySelector('.header');
    if (!header) return;
    let scrolled = null;
    const update = () => {
        const now = window.scrollY > 0;
        if (now !== scrolled) {
            scrolled = now;
            header.classList.toggle('is-scrolled', now);
        }
    };
    window.addEventListener('scroll', update, { passive: true });
    update();
})();

// Enlarge office photos without loading the large version until it is requested.
document.addEventListener('DOMContentLoaded', function() {
    const gallery = document.querySelector('.office-gallery');
    const lightbox = document.getElementById('officeLightbox');
    const lightboxImage = document.getElementById('officeLightboxImage');
    const lightboxCaption = document.getElementById('officeLightboxCaption');
    const lightboxCounter = document.getElementById('officeLightboxCounter');
    const closeButton = lightbox ? lightbox.querySelector('.office-lightbox-close') : null;
    const previousButton = lightbox ? lightbox.querySelector('.office-lightbox-prev') : null;
    const nextButton = lightbox ? lightbox.querySelector('.office-lightbox-next') : null;
    const galleryButtons = gallery ? Array.from(gallery.querySelectorAll('.office-gallery-open')) : [];
    let lightboxTrigger = null;
    let previousBodyOverflow = '';
    let currentPhotoIndex = 0;
    let swipeStartX = null;
    let swipeStartY = null;

    if (!gallery || !lightbox || !lightboxImage || !lightboxCaption || !lightboxCounter || !closeButton || !previousButton || !nextButton || !galleryButtons.length) return;

    function setBackgroundInert(shouldBeInert) {
        if (shouldBeInert) {
            Array.from(document.body.children).forEach(function(element) {
                if (element === lightbox || element.tagName === 'SCRIPT' || element.hasAttribute('inert')) return;
                element.setAttribute('inert', '');
                element.dataset.officeLightboxInert = 'true';
            });
            return;
        }

        document.querySelectorAll('[data-office-lightbox-inert="true"]').forEach(function(element) {
            element.removeAttribute('inert');
            delete element.dataset.officeLightboxInert;
        });
    }

    function showPhoto(index) {
        const normalizedIndex = (index + galleryButtons.length) % galleryButtons.length;
        const button = galleryButtons[normalizedIndex];
        const thumbnail = button.querySelector('img');
        const fullImage = button.dataset.lightboxSrc;
        if (!thumbnail || !fullImage) return;

        currentPhotoIndex = normalizedIndex;
        lightboxImage.src = fullImage;
        lightboxImage.alt = thumbnail.alt;
        lightboxCaption.textContent = thumbnail.alt;
        lightboxCounter.textContent = (currentPhotoIndex + 1) + ' / ' + galleryButtons.length;
    }

    function openLightbox(button) {
        const selectedIndex = galleryButtons.indexOf(button);
        if (selectedIndex < 0) return;

        lightboxTrigger = button;
        previousBodyOverflow = document.body.style.overflow;
        swipeStartX = null;
        swipeStartY = null;
        showPhoto(selectedIndex);
        lightbox.hidden = false;
        lightbox.setAttribute('aria-hidden', 'false');
        setBackgroundInert(true);
        document.body.style.overflow = 'hidden';

        window.requestAnimationFrame(function() {
            closeButton.focus();
        });
    }

    function closeLightbox() {
        if (lightbox.hidden) return;

        lightbox.hidden = true;
        lightbox.setAttribute('aria-hidden', 'true');
        swipeStartX = null;
        swipeStartY = null;
        setBackgroundInert(false);
        document.body.style.overflow = previousBodyOverflow;

        const trigger = lightboxTrigger;
        lightboxTrigger = null;
        if (trigger && trigger.isConnected) {
            window.requestAnimationFrame(function() {
                trigger.focus();
            });
        }
    }

    gallery.addEventListener('click', function(event) {
        const button = event.target.closest('.office-gallery-open');
        if (button && gallery.contains(button)) openLightbox(button);
    });

    closeButton.addEventListener('click', closeLightbox);
    previousButton.addEventListener('click', function() {
        showPhoto(currentPhotoIndex - 1);
    });
    nextButton.addEventListener('click', function() {
        showPhoto(currentPhotoIndex + 1);
    });

    lightboxImage.addEventListener('pointerdown', function(event) {
        if (event.pointerType === 'mouse') return;
        swipeStartX = event.clientX;
        swipeStartY = event.clientY;
        if (lightboxImage.setPointerCapture) lightboxImage.setPointerCapture(event.pointerId);
    });

    lightboxImage.addEventListener('pointerup', function(event) {
        if (swipeStartX === null || swipeStartY === null || event.pointerType === 'mouse') return;

        const horizontalDistance = event.clientX - swipeStartX;
        const verticalDistance = event.clientY - swipeStartY;
        swipeStartX = null;
        swipeStartY = null;
        if (lightboxImage.hasPointerCapture && lightboxImage.hasPointerCapture(event.pointerId)) {
            lightboxImage.releasePointerCapture(event.pointerId);
        }

        if (Math.abs(horizontalDistance) < 50 || Math.abs(horizontalDistance) <= Math.abs(verticalDistance)) return;
        showPhoto(currentPhotoIndex + (horizontalDistance < 0 ? 1 : -1));
    });

    lightboxImage.addEventListener('pointercancel', function() {
        swipeStartX = null;
        swipeStartY = null;
    });

    lightbox.addEventListener('click', function(event) {
        if (event.target === lightbox) closeLightbox();
    });

    document.addEventListener('keydown', function(event) {
        if (lightbox.hidden) return;

        if (event.key === 'Escape') {
            event.preventDefault();
            closeLightbox();
        } else if (event.key === 'ArrowLeft') {
            event.preventDefault();
            showPhoto(currentPhotoIndex - 1);
        } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            showPhoto(currentPhotoIndex + 1);
        } else if (event.key === 'Tab') {
            const focusableButtons = [closeButton, previousButton, nextButton];
            const firstButton = focusableButtons[0];
            const lastButton = focusableButtons[focusableButtons.length - 1];

            if (event.shiftKey && document.activeElement === firstButton) {
                event.preventDefault();
                lastButton.focus();
            } else if (!event.shiftKey && document.activeElement === lastButton) {
                event.preventDefault();
                firstButton.focus();
            }
        }
    });
});

// FAQ accordion: keep at most one answer open and preserve a useful no-JS fallback.
document.addEventListener('DOMContentLoaded', function() {
    const faqList = document.querySelector('.faq-list');
    if (!faqList) return;

    const faqItems = Array.from(faqList.querySelectorAll('.faq-item'));

    function setFaqState(item, isOpen) {
        const button = item.querySelector('.faq-question');
        const answer = item.querySelector('.faq-answer');
        if (!button || !answer) return;

        button.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        answer.hidden = !isOpen;
        item.classList.toggle('is-open', isOpen);
    }

    faqItems.forEach(function(item) {
        setFaqState(item, false);
    });

    faqList.addEventListener('click', function(event) {
        const button = event.target.closest('.faq-question');
        if (!button || !faqList.contains(button)) return;

        const selectedItem = button.closest('.faq-item');
        const shouldOpen = button.getAttribute('aria-expanded') !== 'true';

        faqItems.forEach(function(item) {
            setFaqState(item, item === selectedItem && shouldOpen);
        });
    });
});

// Mobile Navigation Toggle
document.addEventListener('DOMContentLoaded', function() {
    const navToggle = document.querySelector('.nav-toggle');
    const navMenu = document.querySelector('.nav-menu');
    if (!navToggle || !navMenu) return;

    const navLinks = navMenu.querySelectorAll('a');
    const toggleLines = navToggle.querySelectorAll('span');

    function setMobileNavigationState(isOpen) {
        navMenu.classList.toggle('active', isOpen);
        // The open menu covers the screen: the page behind it must not scroll (css: html.nav-open).
        document.documentElement.classList.toggle('nav-open', isOpen);
        navToggle.setAttribute('aria-expanded', String(isOpen));
        navToggle.setAttribute('aria-label', isOpen ? 'Zavřít navigaci' : 'Otevřít navigaci');

        toggleLines[0].style.transform = isOpen ? 'rotate(45deg) translate(5px, 5px)' : 'none';
        toggleLines[1].style.opacity = isOpen ? '0' : '1';
        toggleLines[2].style.transform = isOpen ? 'rotate(-45deg) translate(7px, -6px)' : 'none';
    }

    setMobileNavigationState(false);
    navToggle.addEventListener('click', function() {
        setMobileNavigationState(!navMenu.classList.contains('active'));
    });

    // Close mobile menu when clicking a link
    navLinks.forEach(link => {
        link.addEventListener('click', () => {
            if (navMenu.classList.contains('active')) {
                setMobileNavigationState(false);
            }
        });
    });

    // Close mobile menu when clicking outside
    document.addEventListener('click', function(event) {
        if (navMenu.classList.contains('active') &&
            !navMenu.contains(event.target) &&
            !navToggle.contains(event.target)) {
            setMobileNavigationState(false);
        }
    });

    document.addEventListener('keydown', function(event) {
        if (event.key === 'Escape' && navMenu.classList.contains('active')) {
            setMobileNavigationState(false);
            navToggle.focus();
        }
    });

    // The open menu covers the whole screen, so Tab past its last item would reach links hidden
    // behind it: close the menu once focus leaves it. Focus stays where the visitor tabbed to.
    document.addEventListener('focusin', function(event) {
        if (navMenu.classList.contains('active') &&
            !navMenu.contains(event.target) &&
            !navToggle.contains(event.target)) {
            setMobileNavigationState(false);
        }
    });
});

// Address links: computers open Google Maps directions in a new tab (the href).
// Android gets a geo: link, which opens the visitor's default maps app (or asks
// which one: Google Maps, Mapy.cz, Waze...). iPhones and iPads get Apple Maps,
// as a web page can't ask iOS for the visitor's preferred maps app.
(function openAddressInMapsApp() {
    const ua = navigator.userAgent;
    const android = /Android/i.test(ua);
    const iOS = /iPad|iPhone|iPod/.test(ua) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!android && !iOS) return;
    document.querySelectorAll('a[href^="https://www.google.com/maps/dir/"]').forEach(link => {
        const destination = new URL(link.href).searchParams.get('destination');
        if (!destination) return;
        if (android) {
            link.href = 'geo:0,0?q=' + encodeURIComponent(destination);
            link.removeAttribute('target');   // a new tab would be left blank
        } else {
            link.href = 'https://maps.apple.com/?daddr=' + encodeURIComponent(destination);
        }
    });
})();

// Add active state to current nav item based on scroll position
const isHomepage = window.location.pathname === '/' || window.location.pathname.endsWith('/index.html');

if (isHomepage) {
    const scrollSpyLinks = Array.from(document.querySelectorAll('.nav-link')).filter(link => {
        const url = new URL(link.href, window.location.href);
        return url.hash && (url.pathname === '/' || url.pathname.endsWith('/index.html'));
    });
    const sectionIds = new Set(scrollSpyLinks.map(link => new URL(link.href, window.location.href).hash.slice(1)));
    const sections = Array.from(document.querySelectorAll('section[id]')).filter(section => sectionIds.has(section.id));

    const updateActiveNavLink = () => {
        let current = '';

        sections.forEach(section => {
            if (window.scrollY >= section.offsetTop - 200) {
                current = section.id;
            }
        });

        scrollSpyLinks.forEach(link => {
            const isCurrent = new URL(link.href, window.location.href).hash === `#${current}`;
            link.classList.toggle('active', isCurrent);

            if (isCurrent) {
                link.setAttribute('aria-current', 'location');
            } else {
                link.removeAttribute('aria-current');
            }
        });
    };

    window.addEventListener('scroll', updateActiveNavLink, { passive: true });
    updateActiveNavLink();
}

// Extra session (homepage Služby): the same message panel as on the booking page.
// The link goes to the Ceník card without JS; with JS it opens the panel (WhatsApp + SMS on phones, WhatsApp + e-mail elsewhere).
document.addEventListener('DOMContentLoaded', function() {
    const triggers = document.querySelectorAll('[data-x24]');
    if (!triggers.length || typeof HTMLDialogElement !== 'function') return;
    const msg = encodeURIComponent('Dobrý den, mám zájem o mimořádný termín. Mohu v tyto dny a časy: ');
    const icon = function(path) { return '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">' + path + '</svg>'; };
    let dialog = null;
    const open = function() {
        if (!dialog) {
            dialog = document.createElement('dialog');
            dialog.className = 'xs';
            dialog.setAttribute('aria-labelledby', 'xs-h');
            dialog.innerHTML = '<button type="button" class="xs-x" aria-label="Zavřít">×</button><h2 id="xs-h">Mimořádný termín</h2>' +
                '<p>Dřív, než je volno v kalendáři: v pracovní den za 1&nbsp;800&nbsp;Kč, o víkendu a ve svátek za 2&nbsp;200&nbsp;Kč. Když to půjde, pošlu potvrzení a odkaz k platbě.</p>' +
                '<div class="xs-b"><a href="https://wa.me/420605990980?text=' + msg + '" target="_blank" rel="noopener">' +
                icon('<path d="M4.5 19.5l1.2-3.6A8 8 0 1 1 8.2 18.4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9.3 9.2c.2 1.9 1.6 3.4 3.5 3.9l.9-.8 1.6.7-.2 1.2c-2.8 0-5.6-2.6-5.9-5.4l1.1-.4.8 1.5z" fill="currentColor"/>') + 'WhatsApp</a>' +
                '<a class="x-sms" href="sms:+420605990980?&amp;body=' + msg + '">' +
                icon('<path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 17H10l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>') + 'SMS</a>' +
                '<a class="x-mail" href="mailto:kristyna@khgporadenstvi.cz?subject=' + encodeURIComponent('Mimořádný termín') + '&amp;body=' + msg + '">' +
                icon('<rect x="3.5" y="5.5" width="17" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 7l8 6 8-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>') + 'E-mail</a></div>' +
                '<a class="xs-l" href="/cenik.html#mimoradny-termin">Cena a podmínky</a>';
            dialog.addEventListener('click', function(e) {
                if (e.target === dialog || e.target.closest('.xs-x')) dialog.close();
            });
            document.body.appendChild(dialog);
        }
        dialog.showModal();
        dialog.querySelector('.xs-b a').focus();
    };
    triggers.forEach(function(t) {
        t.addEventListener('click', function(e) { e.preventDefault(); open(); });
    });
});

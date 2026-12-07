import { motion } from 'motion/react';
import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import { SEOHead } from '../components/SEOHead';
import { Navbar } from '../components/Navbar';
import { Hero } from '../components/Hero';
import { Stats } from '../components/Stats';


// Lazy load below-the-fold sections for optimized performance
const Packages = lazy(() => import('../components/Packages').then(m => ({ default: m.Packages })));
const Facilities = lazy(() => import('../components/Facilities').then(m => ({ default: m.Facilities })));
const Gallery = lazy(() => import('../components/Gallery').then(m => ({ default: m.Gallery })));
const Events = lazy(() => import('../components/Events').then(m => ({ default: m.Events })));
const FAQ = lazy(() => import('../components/FAQ').then(m => ({ default: m.FAQ })));
const Location = lazy(() => import('../components/Location').then(m => ({ default: m.Location })));
const Footer = lazy(() => import('../components/Footer').then(m => ({ default: m.Footer })));
const sectionIds = ['facilities', 'packages', 'events', 'gallery', 'faq', 'location'];

const SectionLoader = () => (
  <div className="w-full py-20 flex justify-center items-center" style={{ minHeight: '300px' }}>
    <motion.div
      animate={{ rotate: [0, 360] }}
      transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
      className="w-8 h-8 rounded-full"
      style={{ border: '3px solid #537517', borderTopColor: 'transparent' }}
    />
  </div>
);

function DeferredSection({ id, children, forceVisible }: { id: string; children: ReactNode; forceVisible: boolean }) {
  const target = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(() => forceVisible || !('IntersectionObserver' in window));
  useEffect(() => { if (forceVisible) setVisible(true); }, [forceVisible]);
  useEffect(() => {
    if (visible || !target.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setVisible(true);
    }, { rootMargin: '850px' });
    observer.observe(target.current);
    return () => observer.disconnect();
  }, [visible]);
  return <div data-deferred-section={id} id={visible ? undefined : id} ref={target} style={visible ? undefined : { minHeight: 480 }}>
    {visible && <Suspense fallback={<SectionLoader />}>{children}</Suspense>}
  </div>;
}

export function MainWebsite() {
  const [navigation, setNavigation] = useState(() => ({ id: window.location.hash.slice(1), sequence: 0 }));
  const forceThrough = sectionIds.indexOf(navigation.id);

  useEffect(() => {
    const navigateToSection = (event: Event) => {
      const id = event instanceof CustomEvent ? String(event.detail) : window.location.hash.slice(1);
      setNavigation((current) => ({ id, sequence: current.sequence + 1 }));
    };
    window.addEventListener('hashchange', navigateToSection);
    window.addEventListener('popstate', navigateToSection);
    window.addEventListener('da:navigate-section', navigateToSection);
    return () => {
      window.removeEventListener('hashchange', navigateToSection);
      window.removeEventListener('popstate', navigateToSection);
      window.removeEventListener('da:navigate-section', navigateToSection);
    };
  }, []);

  useEffect(() => {
    if (navigation.id === 'home') { window.scrollTo({ top: 0, behavior: 'auto' }); return; }
    const index = sectionIds.indexOf(navigation.id);
    if (index < 0) return;
    const target = document.querySelector<HTMLElement>(`[data-deferred-section="${navigation.id}"]`);
    if (!target) return;
    let active = true;
    const root = document.documentElement;
    const previousScrollBehavior = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    const align = () => {
      if (!active) return;
      const top = target.getBoundingClientRect().top;
      if (Math.abs(top - 80) > 2) window.scrollTo({ top: Math.max(0, window.scrollY + top - 80), behavior: 'auto' });
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => requestAnimationFrame(align));
    document.querySelectorAll<HTMLElement>('[data-deferred-section]').forEach((section, sectionIndex) => {
      if (sectionIndex <= index) observer?.observe(section);
    });
    const interval = window.setInterval(align, 120);
    const stop = () => {
      if (!active) return;
      active = false;
      observer?.disconnect();
      clearInterval(interval);
      root.style.scrollBehavior = previousScrollBehavior;
    };
    window.addEventListener('wheel', stop, { once: true, passive: true });
    window.addEventListener('touchstart', stop, { once: true, passive: true });
    window.addEventListener('keydown', stop, { once: true });
    const frame = requestAnimationFrame(align);
    const timeout = window.setTimeout(stop, 8000);
    return () => {
      stop();
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('keydown', stop);
    };
  }, [navigation]);

  return (
    <div className="editorial-page public-theme min-h-screen" style={{ background: 'var(--hall-bg)', color: 'var(--hall-ink)' }}>
      {/* SEO Meta Tags */}
      <SEOHead />

      {/* Critical above-the-fold content */}
      <Navbar />
      <Hero />
      <Stats />

      {/* Below-the-fold sections */}
      <DeferredSection id="facilities" forceVisible={forceThrough >= 0}><Facilities /></DeferredSection>
      <DeferredSection id="packages" forceVisible={forceThrough >= 1}><Packages /></DeferredSection>
      <DeferredSection id="events" forceVisible={forceThrough >= 2}><Events /></DeferredSection>
      <DeferredSection id="gallery" forceVisible={forceThrough >= 3}><Gallery /></DeferredSection>
      <DeferredSection id="faq" forceVisible={forceThrough >= 4}><FAQ /></DeferredSection>
      <DeferredSection id="location" forceVisible={forceThrough >= 5}><Location /></DeferredSection>

      <Suspense fallback={<SectionLoader />}>
        <Footer />
      </Suspense>
    </div>
  );
}

import { Link } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowRight,
  Building2,
  ChartNoAxesCombined,
  Compass,
  Droplets,
  Eye,
  Handshake,
  Leaf,
  ShieldCheck,
  ShoppingBasket,
  Sprout,
  Tractor,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';

type Portal = {
  id: string;
  title: string;
  description: string;
  image: string;
  icon: LucideIcon;
  login?: string;
  register?: string;
  loginLabel?: string;
  registerLabel?: string;
  guest?: boolean;
};

const portals: Portal[] = [
  {
    id: 'farmer',
    title: 'Farmer Portal',
    description: 'Access smart farming tools, manage your farm, monitor irrigation, discover buyers, and manage agricultural activities.',
    image: 'farmer',
    icon: Tractor,
    login: '/farmer/login',
    register: '/farmer/register',
    loginLabel: 'Farmer Login',
    registerLabel: 'Farmer Registration',
  },
  {
    id: 'buyer',
    title: 'Business Buyer Portal',
    description: 'Discover farmers and available produce, publish procurement requirements, send enquiries, negotiate offers, and manage purchases.',
    image: 'buyer',
    icon: Building2,
    login: '/buyer/login',
    register: '/buyer/register',
    loginLabel: 'Buyer Login',
    registerLabel: 'Buyer Registration',
  },
  {
    id: 'consumer',
    title: 'Consumer Portal',
    description: 'Explore agricultural products, discover farm information, and view product journeys.',
    image: 'consumer',
    icon: ShoppingBasket,
    login: '/consumer/login',
    register: '/consumer/register',
    loginLabel: 'Consumer Login',
    registerLabel: 'Consumer Registration',
  },
  {
    id: 'guest',
    title: 'Explore as Guest',
    description: 'Browse publicly available farm profiles, farmer-approved produce information, and Farm-to-Family QR journeys without creating an account.',
    image: 'guest',
    icon: Compass,
    login: '/explore',
    loginLabel: 'Explore as Guest',
    guest: true,
  },
];

const features = [
  { label: <>Smart Irrigation<br />&amp; Farm Monitoring</>, icon: Droplets },
  { label: <>QR Traceability<br />&amp; Transparency</>, icon: ChartNoAxesCombined },
  { label: <>Direct Farmer-Buyer<br />Connection</>, icon: Handshake },
  { label: <>Secure &amp; Reliable<br />Platform</>, icon: ShieldCheck },
  { label: <>Sustainable<br />Agriculture</>, icon: Leaf },
];

function PortalCard({ portal }: { portal: Portal }) {
  const Icon = portal.icon;
  return (
    <article className={`portal-card portal-card--${portal.id}`} aria-labelledby={`${portal.id}-heading`}>
      <div className={`portal-card__photo portal-card__photo--${portal.image}`} role="img" aria-label={`${portal.title} agricultural scene`} />
      <div className="portal-card__body">
        <span className="portal-card__icon"><Icon className="h-6 w-6" aria-hidden="true" /></span>
        <h2 id={`${portal.id}-heading`}>{portal.title}</h2>
        <p>{portal.description}</p>
        <div className="portal-card__actions">
          <Link className="portal-button portal-button--primary" to={portal.login ?? '/'}>
            {portal.guest && <Eye className="h-4 w-4" aria-hidden="true" />}
            {portal.loginLabel}<ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          {portal.register && portal.registerLabel && (
            <Link className="portal-button portal-button--secondary" to={portal.register}>
              {portal.registerLabel}
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

export function WelcomePage() {
  return (
    <div className="welcome-page">
      <header className="site-header">
        <div className="site-header__inner">
          <BrandLogo />
          <nav className="main-nav" aria-label="Main navigation">
            <a className="main-nav__link is-active" href="#home"><Sprout aria-hidden="true" />Home</a>
            <a className="main-nav__link" href="#about">About</a>
            <a className="main-nav__link" href="#features">Features</a>
            <a className="main-nav__link" href="#impact">Our Impact</a>
            <a className="main-nav__link" href="#contact">Contact</a>
          </nav>
          <a className="header-trust" href="#portals">
            <ShieldCheck aria-hidden="true" />
            <span>Role-Based Access &amp; Traceability</span>
          </a>
        </div>
      </header>

      <main id="home">
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero__backdrop" aria-hidden="true" />
          <div className="hero__content" id="about">
            <span className="eyebrow"><span className="eyebrow__dot" />Smart agriculture, connected future</span>
            <h1 id="hero-title">Growing Smarter.<br /><span>Connecting Agriculture.</span></h1>
            <p>AGROVERSE is your complete smart agriculture ecosystem — empowering farmers, connecting buyers and consumers, and building a sustainable future.</p>
            <div className="hero__actions">
              <a className="hero-button hero-button--solid" href="#portals"><Sprout aria-hidden="true" />Explore Our Ecosystem<ArrowRight aria-hidden="true" /></a>
              <a className="hero-button hero-button--outline" href="#features"><span className="play-icon">▶</span>Learn More</a>
            </div>
          </div>
          <div className="hero__image" role="img" aria-label="Smart farming across a sunlit green field" />
          <div className="hero__caption"><span className="hero__pulse" /> A more connected way to grow</div>
        </section>

        <section id="portals" className="portals-section" aria-label="Choose your portal">
          <div className="portal-grid">
            {portals.map((portal) => <PortalCard key={portal.id} portal={portal} />)}
          </div>
        </section>

        <section id="features" className="feature-strip" aria-label="AGROVERSE platform features">
          {features.map(({ label, icon: Icon }, index) => (
            <div id={index === 4 ? 'impact' : undefined} className="feature-item" key={index}>
              <span className="feature-item__icon"><Icon aria-hidden="true" /></span>
              <span>{label}</span>
            </div>
          ))}
        </section>
      </main>

      <footer id="contact" className="site-footer">
        <div className="site-footer__main">
          <BrandLogo />
          <p className="footer-motto">Together for a greener, healthier tomorrow <Leaf aria-hidden="true" /></p>
          <nav className="footer-nav" aria-label="Footer navigation">
            <a href="#home">Home</a><a href="#about">About</a><a href="#features">Features</a><a href="#portals">Portals</a>
          </nav>
        </div>
        <div className="site-footer__bottom">
          <span>Smart Agriculture. Connected Future.</span>
          <span>© {new Date().getFullYear()} AGROVERSE. All rights reserved.</span>
        </div>
      </footer>
    </div>
  );
}

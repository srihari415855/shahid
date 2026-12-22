import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  ExternalLink,
  Eye,
  LoaderCircle,
  LockKeyhole,
  MapPin,
  QrCode,
  Search,
  ShoppingBag,
  Sprout,
  Store,
  Tractor,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { BrandLogo } from '../components/BrandLogo';

interface PublicStats {
  publicFarms: number;
  publicBatches: number;
  harvestedBatches: number;
  growingBatches: number;
}

interface PublicFarm {
  publicFarmId: string | null;
  name: string;
  farmerName: string;
  location: string;
  cropCategories: string[];
  availableBatchCount: number;
}

interface PublicProduct {
  batchId: string;
  cropName: string;
  variety: string | null;
  status: string;
  quantity: number | null;
  quantityUnit: string | null;
  plantedAt: string | null;
  expectedHarvest: string | null;
  actualHarvest: string | null;
  notes: string | null;
  farm: {
    name: string;
    publicFarmId: string | null;
    location: string;
  };
  farmerName: string;
}

function formatDate(value: string | null | undefined) {
  if (!value) return '—';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value));
}

function statusBadgeClass(status: string) {
  const s = status.toUpperCase();
  if (s === 'HARVESTED') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (s === 'GROWING') return 'bg-amber-50 text-amber-700 border-amber-200';
  return 'bg-stone-100 text-stone-700 border-stone-200';
}

export function GuestExplorePage() {
  const navigate = useNavigate();

  const [overview, setOverview] = useState<{ publicFeatures: string[] } | null>(null);
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [farms, setFarms] = useState<PublicFarm[]>([]);
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [farmSearch, setFarmSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [productStatus, setProductStatus] = useState('');
  const [qrInput, setQrInput] = useState('');
  const [qrError, setQrError] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<PublicProduct | null>(null);
  const [promptVisible, setPromptVisible] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    Promise.all([
      apiFetch<{ publicFeatures: string[] }>('/api/public/overview'),
      apiFetch<{ stats: PublicStats }>('/api/public/stats'),
      apiFetch<{ farms: PublicFarm[] }>('/api/public/farms'),
      apiFetch<{ products: PublicProduct[] }>('/api/public/products'),
    ])
      .then(([ov, st, fm, pr]) => {
        if (!active) return;
        setOverview(ov);
        setStats(st.stats);
        setFarms(fm.farms);
        setProducts(pr.products);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Could not load public AGROVERSE information.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const filteredFarms = useMemo(() => {
    const q = farmSearch.trim().toLowerCase();
    if (!q) return farms;
    return farms.filter((f) =>
      [f.name, f.farmerName, f.location, f.cropCategories.join(' ')].join(' ').toLowerCase().includes(q)
    );
  }, [farms, farmSearch]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (productStatus && p.status !== productStatus) return false;
      if (!q) return true;
      return [p.cropName, p.variety || '', p.farm.name, p.farm.location, p.farmerName]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [products, productSearch, productStatus]);

  const handleQrLookup = (e: React.FormEvent) => {
    e.preventDefault();
    setQrError('');
    const raw = qrInput.trim();
    if (!raw) {
      setQrError('Please enter a Farm ID (e.g. AGV-...).');
      return;
    }
    const id = raw.includes('/traceability/') ? raw.split('/traceability/')[1].split(/[?#]/)[0] : raw;
    if (!id || !/^[A-Za-z0-9-]+$/.test(id)) {
      setQrError('Invalid Farm ID format. Use letters, numbers, and hyphens only.');
      return;
    }
    navigate(`/traceability/${encodeURIComponent(id)}`);
  };

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <BrandLogo to="/explore" />
          <nav className="hidden items-center gap-6 text-sm font-medium text-stone-600 md:flex" aria-label="Public sections">
            <a href="#qr-traceability" className="hover:text-emerald-700">QR Traceability</a>
            <a href="#public-farms" className="hover:text-emerald-700">Public Farms</a>
            <a href="#public-products" className="hover:text-emerald-700">Products</a>
            <a href="#ecosystem" className="hover:text-emerald-700">Ecosystem</a>
          </nav>
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
              <Eye className="h-3.5 w-3.5" /> Guest Mode
            </span>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Portal Selection</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-12 px-4 py-8 sm:px-6 lg:px-8">
        {/* Hero Section */}
        <section className="overflow-hidden rounded-3xl border border-emerald-100 bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-700 p-6 text-white shadow-sm sm:p-10">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-emerald-100">
                <Compass className="h-3.5 w-3.5" /> Welcome, Guest · Read-Only Public Access
              </span>
              <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
                Explore AGROVERSE,<br />at your own pace.
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-emerald-100/90 sm:text-base">
                Discover farmer-approved public farms, traceable crop batches, and transparent farm-to-family produce
                journeys — no account required.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <a
                  href="#public-farms"
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-emerald-900 hover:bg-emerald-50"
                >
                  Discover Public Farms <ArrowRight className="h-4 w-4" />
                </a>
                <a
                  href="#qr-traceability"
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-800/60 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700/80"
                >
                  <QrCode className="h-4 w-4" /> Trace a Farm ID
                </a>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:min-w-[300px]">
              <HeroStat label="Public Farms" value={stats?.publicFarms ?? '—'} />
              <HeroStat label="Public Batches" value={stats?.publicBatches ?? '—'} />
              <HeroStat label="Harvested" value={stats?.harvestedBatches ?? '—'} />
              <HeroStat label="Growing" value={stats?.growingBatches ?? '—'} />
            </div>
          </div>
        </section>

        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <strong>Public information unavailable:</strong> {error}
          </div>
        )}

        {/* QR Traceability Lookup */}
        <section id="qr-traceability" className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-xl">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700">
                <QrCode className="h-4 w-4" /> Farm-to-Family QR Traceability
              </div>
              <h2 className="mt-2 text-2xl font-bold text-stone-900">Verify a Farm or Produce Journey</h2>
              <p className="mt-1.5 text-sm text-stone-600">
                Enter a permanent AGROVERSE Farm ID (for example <code className="rounded bg-stone-100 px-1.5 py-0.5 text-xs">AGV-...</code>)
                or paste a public traceability URL to inspect farmer-approved crop batch records.
              </p>
            </div>
            <form onSubmit={handleQrLookup} className="w-full max-w-md space-y-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={qrInput}
                  onChange={(e) => {
                    setQrInput(e.target.value);
                    setQrError('');
                  }}
                  placeholder="Enter Farm ID or traceability URL"
                  aria-label="Farm ID or traceability URL"
                  className="flex-1 rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  Open <ArrowRight className="h-4 w-4" />
                </button>
              </div>
              {qrError && <p className="text-xs font-medium text-red-600">{qrError}</p>}
            </form>
          </div>
        </section>

        {/* Public Farm Directory */}
        <section id="public-farms" className="space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-2xl font-bold text-stone-900">Public Farm Directory</h2>
              <p className="text-sm text-stone-500">Farms explicitly approved by their owners for public visibility.</p>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="search"
                value={farmSearch}
                onChange={(e) => setFarmSearch(e.target.value)}
                placeholder="Search farm, crop, location…"
                className="w-full rounded-xl border border-stone-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100 sm:w-64"
              />
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center rounded-2xl border border-stone-200 bg-white py-14 text-sm text-stone-500">
              <LoaderCircle className="mr-2 h-5 w-5 animate-spin text-emerald-600" /> Loading public farms…
            </div>
          ) : filteredFarms.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center">
              <Store className="mx-auto h-8 w-8 text-stone-300" />
              <h3 className="mt-2 text-sm font-semibold text-stone-900">No public farms found</h3>
              <p className="mt-1 text-xs text-stone-500">Try clearing your search or check back as more farms opt into public traceability.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredFarms.map((farm) => (
                <article key={farm.publicFarmId || farm.name} className="flex flex-col rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-stone-900">{farm.name}</h3>
                      <p className="text-xs text-stone-500">{farm.farmerName}</p>
                    </div>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                      {farm.availableBatchCount} {farm.availableBatchCount === 1 ? 'batch' : 'batches'}
                    </span>
                  </div>
                  <p className="mt-3 flex items-center gap-1.5 text-xs text-stone-600">
                    <MapPin className="h-3.5 w-3.5 text-stone-400" />
                    {farm.location || 'Location not publicly disclosed'}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {farm.cropCategories.length > 0 ? (
                      farm.cropCategories.slice(0, 5).map((crop) => (
                        <span key={crop} className="rounded-lg bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700">
                          {crop}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-stone-400">No public crop batches yet</span>
                    )}
                  </div>
                  <div className="mt-auto pt-4">
                    {farm.publicFarmId && (
                      <Link
                        to={`/traceability/${farm.publicFarmId}`}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        View Traceability <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Public Agricultural Product Explorer */}
        <section id="public-products" className="space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-2xl font-bold text-stone-900">Agricultural Product Explorer</h2>
              <p className="text-sm text-stone-500">Read-only view of publicly approved crop batches from traceable farms.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  type="search"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Search product or farm…"
                  className="w-56 rounded-xl border border-stone-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                />
              </div>
              <select
                value={productStatus}
                onChange={(e) => setProductStatus(e.target.value)}
                aria-label="Filter by status"
                className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                <option value="">All statuses</option>
                <option value="HARVESTED">Harvested</option>
                <option value="GROWING">Growing</option>
                <option value="PLANNED">Planned</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center rounded-2xl border border-stone-200 bg-white py-14 text-sm text-stone-500">
              <LoaderCircle className="mr-2 h-5 w-5 animate-spin text-emerald-600" /> Loading public crop batches…
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center">
              <Sprout className="mx-auto h-8 w-8 text-stone-300" />
              <h3 className="mt-2 text-sm font-semibold text-stone-900">No matching products found</h3>
              <p className="mt-1 text-xs text-stone-500">Only publicly approved crop batches are shown in Guest Mode.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredProducts.map((product) => (
                <article key={product.batchId} className="flex flex-col rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-stone-900">
                        {product.cropName}
                        {product.variety && <span className="ml-1.5 text-xs font-normal text-stone-500">{product.variety}</span>}
                      </h3>
                      <p className="text-xs text-stone-500">{product.farm.name}</p>
                    </div>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(product.status)}`}>
                      {product.status}
                    </span>
                  </div>
                  <div className="mt-3 space-y-1 text-xs text-stone-600">
                    <p className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-stone-400" />
                      {product.farm.location || 'Information not publicly available'}
                    </p>
                    <p>
                      Disclosed quantity:{' '}
                      <strong className="text-stone-800">
                        {product.quantity != null ? `${product.quantity} ${product.quantityUnit || ''}` : 'Not disclosed'}
                      </strong>
                    </p>
                  </div>
                  <button
                    onClick={() => setSelectedProduct(product)}
                    className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-800 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                  >
                    View Batch Details <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Ecosystem Overview & Read-Only Protection */}
        <section id="ecosystem" className="space-y-5">
          <div>
            <h2 className="text-2xl font-bold text-stone-900">The AGROVERSE Ecosystem</h2>
            <p className="text-sm text-stone-500">Educational overview of how each portal connects agriculture from farm to family.</p>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <EcosystemCard
              icon={Tractor}
              title="Farmer Portal"
              description="Manage farms, field zones, crop records, smart irrigation planning, permanent QR farm IDs, and buyer discovery."
              cta="Farmer Sign In"
              to="/farmer/login"
            />
            <EcosystemCard
              icon={Users}
              title="Business Buyer Portal"
              description="Discover verified farms and traceable crop batches, track orders, and manage procurement business profiles."
              cta="Buyer Sign In"
              to="/buyer/login"
            />
            <EcosystemCard
              icon={ShoppingBag}
              title="Consumer Portal"
              description="Explore farmer-approved produce, verify farm origins via QR traceability, and manage personal shopping lists."
              cta="Consumer Sign In"
              to="/consumer/login"
            />
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-stone-700">
                  <LockKeyhole className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-bold text-stone-900">Browse with confidence — Read-Only Guest Access</h3>
                  <p className="mt-0.5 text-sm text-stone-600">
                    Guest Mode cannot create, edit, or purchase records. Private farm data, transactions, and account
                    actions remain protected.
                  </p>
                  {overview && overview.publicFeatures.length > 0 && (
                    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-600">
                      {overview.publicFeatures.map((feature) => (
                        <li key={feature} className="inline-flex items-center gap-1">
                          <Check className="h-3.5 w-3.5 text-emerald-600" /> {feature}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPromptVisible((v) => !v)}
                aria-expanded={promptVisible}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                {promptVisible ? 'Hide Account Options' : 'Sign In / Register'}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {promptVisible && (
              <div className="mt-5 grid grid-cols-2 gap-2 border-t border-stone-100 pt-4 sm:grid-cols-3 lg:grid-cols-6">
                <Link to="/farmer/login" className="rounded-lg border border-stone-200 px-3 py-2 text-center text-xs font-semibold text-stone-700 hover:bg-stone-50">Farmer sign in</Link>
                <Link to="/farmer/register" className="rounded-lg border border-stone-200 px-3 py-2 text-center text-xs font-semibold text-stone-700 hover:bg-stone-50">Farmer register</Link>
                <Link to="/buyer/login" className="rounded-lg border border-stone-200 px-3 py-2 text-center text-xs font-semibold text-stone-700 hover:bg-stone-50">Buyer sign in</Link>
                <Link to="/buyer/register" className="rounded-lg border border-stone-200 px-3 py-2 text-center text-xs font-semibold text-stone-700 hover:bg-stone-50">Buyer register</Link>
                <Link to="/consumer/login" className="rounded-lg border border-stone-200 px-3 py-2 text-center text-xs font-semibold text-stone-700 hover:bg-stone-50">Consumer sign in</Link>
                <Link to="/consumer/register" className="rounded-lg border border-stone-200 px-3 py-2 text-center text-xs font-semibold text-stone-700 hover:bg-stone-50">Consumer register</Link>
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="mt-12 border-t border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-6 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <BrandLogo to="/explore" />
            <span className="text-xs text-stone-500">Smart Agriculture. Connected Future.</span>
          </div>
          <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline">
            Return to portal selection <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </footer>

      {/* Public Batch Detail Modal */}
      {selectedProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4 backdrop-blur-[1px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectedProduct(null);
          }}
        >
          <div role="dialog" aria-modal="true" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-stone-900">{selectedProduct.cropName}</h2>
              <button
                aria-label="Close modal"
                onClick={() => setSelectedProduct(null)}
                className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 text-sm">
              <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                <p className="font-mono text-xs text-stone-500">{selectedProduct.batchId}</p>
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(selectedProduct.status)}`}>
                  {selectedProduct.status}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <DetailField label="Farm" value={selectedProduct.farm.name} />
                <DetailField label="Farmer" value={selectedProduct.farmerName} />
                <DetailField label="Location" value={selectedProduct.farm.location || 'Information not publicly available'} />
                <DetailField
                  label="Disclosed Quantity"
                  value={selectedProduct.quantity != null ? `${selectedProduct.quantity} ${selectedProduct.quantityUnit || ''}` : 'Not disclosed'}
                />
                <DetailField label="Planted" value={formatDate(selectedProduct.plantedAt)} />
                <DetailField label="Expected Harvest" value={formatDate(selectedProduct.expectedHarvest)} />
              </div>
              {selectedProduct.notes && (
                <div className="rounded-xl bg-stone-50 p-3">
                  <p className="text-xs font-semibold text-stone-500">Approved Batch Notes</p>
                  <p className="mt-1 text-stone-700">{selectedProduct.notes}</p>
                </div>
              )}
              {selectedProduct.farm.publicFarmId && (
                <Link
                  to={`/traceability/${selectedProduct.farm.publicFarmId}`}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  Open Full Farm Traceability <ExternalLink className="h-4 w-4" />
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function HeroStat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
      <p className="text-2xl font-bold tracking-tight text-white">{value}</p>
      <p className="mt-0.5 text-xs text-emerald-100/80">{label}</p>
    </div>
  );
}

function EcosystemCard({
  icon: Icon,
  title,
  description,
  cta,
  to,
}: {
  icon: typeof Tractor;
  title: string;
  description: string;
  cta: string;
  to: string;
}) {
  return (
    <article className="flex flex-col rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="mt-3 font-bold text-stone-900">{title}</h3>
      <p className="mt-1.5 flex-1 text-sm leading-relaxed text-stone-600">{description}</p>
      <Link to={to} className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline">
        {cta} <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </article>
  );
}

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-stone-50 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-400">{label}</p>
      <p className="mt-0.5 font-medium text-stone-900">{value}</p>
    </div>
  );
}

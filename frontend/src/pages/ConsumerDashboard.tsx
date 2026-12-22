import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  CircleHelp,
  ExternalLink,
  Heart,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  MapPin,
  Menu,
  Minus,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sprout,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, ApiError } from '../api/client';
import { BrandLogo } from '../components/BrandLogo';

type ConsumerSection =
  | 'overview'
  | 'products'
  | 'farms'
  | 'cart'
  | 'wishlist'
  | 'notifications'
  | 'profile'
  | 'support';

interface ConsumerProfileData {
  preferredLocation: string | null;
}

interface ConsumerStats {
  availableProducts: number;
  harvestedCount: number;
  growingCount: number;
  publicFarms: number;
}

interface ProductRecord {
  id: string;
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
    id: string;
    name: string;
    publicFarmId: string | null;
    location: string;
  };
  farmer: {
    id: string;
    name: string;
  };
}

interface FarmRecord {
  id: string;
  publicFarmId: string | null;
  name: string;
  farmerName: string;
  location: string;
  cropCategories: string[];
  availableBatchCount: number;
}

interface NotificationItem {
  id: string;
  type: 'ACCOUNT' | 'MARKETPLACE';
  title: string;
  message: string;
  status: string;
  createdAt: string;
}

interface CartItem {
  product: ProductRecord;
  quantity: number;
}

const NAV_ITEMS: Array<{ id: ConsumerSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Dashboard Overview', icon: LayoutDashboard },
  { id: 'products', label: 'Browse Products', icon: ShoppingBag },
  { id: 'farms', label: 'Farms & Traceability', icon: QrCode },
  { id: 'cart', label: 'Shopping Cart', icon: ShoppingCart },
  { id: 'wishlist', label: 'Wishlist', icon: Heart },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'profile', label: 'My Profile', icon: Settings },
  { id: 'support', label: 'Help & Support', icon: CircleHelp },
];

function parseSection(pathname: string): ConsumerSection {
  const parts = pathname.split('/').filter(Boolean);
  const tail = parts[parts.length - 1] || 'dashboard';
  if (tail === 'consumer' || tail === 'dashboard') return 'overview';
  const match = NAV_ITEMS.find((item) => item.id === tail);
  return match ? match.id : 'overview';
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
  const normalized = status.toUpperCase();
  if (normalized === 'HARVESTED') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (normalized === 'GROWING' || normalized === 'ACTION_REQUIRED') return 'bg-amber-50 text-amber-700 border-amber-200';
  return 'bg-stone-100 text-stone-700 border-stone-200';
}

export function ConsumerDashboard() {
  const { user, logout, refreshUser } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const section = parseSection(location.pathname);

  const storagePrefix = user?.id ? `agroverse_consumer_${user.id}` : 'agroverse_consumer_guest';

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState<ConsumerProfileData | null>(null);
  const [stats, setStats] = useState<ConsumerStats | null>(null);
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [farms, setFarms] = useState<FarmRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(`${storagePrefix}_cart`);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  const [wishlist, setWishlist] = useState<ProductRecord[]>(() => {
    try {
      const saved = localStorage.getItem(`${storagePrefix}_wishlist`);
      return saved ? (JSON.parse(saved) as ProductRecord[]) : [];
    } catch {
      return [];
    }
  });

  const [productSearch, setProductSearch] = useState('');
  const [productStatus, setProductStatus] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<ProductRecord | null>(null);
  const [toast, setToast] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(`${storagePrefix}_cart`, JSON.stringify(cart));
    } catch {
      // ignore storage quota issues
    }
  }, [cart, storagePrefix]);

  useEffect(() => {
    try {
      localStorage.setItem(`${storagePrefix}_wishlist`, JSON.stringify(wishlist));
    } catch {
      // ignore storage quota issues
    }
  }, [wishlist, storagePrefix]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 2800);
  };

  const loadData = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const [summaryRes, productsRes, farmsRes, notificationsRes] = await Promise.all([
        apiFetch<{ profile: ConsumerProfileData | null; stats: ConsumerStats }>('/api/consumer/summary'),
        apiFetch<{ products: ProductRecord[] }>('/api/consumer/products'),
        apiFetch<{ farms: FarmRecord[] }>('/api/consumer/farms'),
        apiFetch<{ notifications: NotificationItem[] }>('/api/consumer/notifications'),
      ]);
      setProfile(summaryRes.profile);
      setStats(summaryRes.stats);
      setProducts(productsRes.products);
      setFarms(farmsRes.farms);
      setNotifications(notificationsRes.notifications);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        navigate('/consumer/login', { replace: true });
        return;
      }
      setError(err instanceof Error ? err.message : 'Could not load consumer marketplace data.');
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const go = (id: ConsumerSection) => {
    navigate(id === 'overview' ? '/consumer/dashboard' : `/consumer/dashboard/${id}`);
    setMobileMenuOpen(false);
  };

  const addToCart = (product: ProductRecord) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
    showToast(`${product.cropName} added to cart.`);
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.product.id === productId ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const toggleWishlist = (product: ProductRecord) => {
    setWishlist((prev) => {
      const exists = prev.some((p) => p.id === product.id);
      if (exists) {
        showToast(`${product.cropName} removed from wishlist.`);
        return prev.filter((p) => p.id !== product.id);
      }
      showToast(`${product.cropName} saved to wishlist.`);
      return [...prev, product];
    });
  };

  const isWishlisted = (id: string) => wishlist.some((p) => p.id === id);
  const totalCartItems = cart.reduce((sum, item) => sum + item.quantity, 0);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (productStatus && p.status !== productStatus) return false;
      if (!q) return true;
      return [p.cropName, p.variety || '', p.farm.name, p.farm.location, p.farmer.name]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [products, productSearch, productStatus]);

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  }, []);

  const todayFormatted = useMemo(
    () =>
      new Intl.DateTimeFormat(undefined, {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      }).format(new Date()),
    []
  );

  const displayName = user?.fullName || 'Consumer';
  const firstName = displayName.split(' ')[0] || 'Consumer';
  const preferredLocation = profile?.preferredLocation || user?.consumerProfile?.preferredLocation || null;
  const currentLabel = NAV_ITEMS.find((i) => i.id === section)?.label || 'Dashboard Overview';

  return (
    <div className="flex min-h-screen bg-stone-50 text-stone-900">
      {mobileMenuOpen && (
        <button
          aria-label="Close navigation menu"
          className="fixed inset-0 z-30 bg-stone-900/40 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-stone-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-stone-100 px-5">
          <BrandLogo to="/consumer/dashboard" />
          <button
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 lg:hidden"
            aria-label="Close navigation"
            onClick={() => setMobileMenuOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4">
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
            Consumer Portal
          </p>
          <nav className="space-y-1" aria-label="Consumer navigation">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = section === id;
              const badge =
                id === 'cart'
                  ? totalCartItems
                  : id === 'wishlist'
                    ? wishlist.length
                    : id === 'notifications'
                      ? notifications.length
                      : 0;
              return (
                <button
                  key={id}
                  onClick={() => go(id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                    active
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-emerald-700' : 'text-stone-400'}`} />
                  <span className="flex-1 truncate">{label}</span>
                  {badge > 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        active ? 'bg-emerald-600 text-white' : 'bg-stone-200 text-stone-700'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-stone-100 p-4">
          <div className="mb-3 rounded-xl bg-emerald-50/70 p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Farm-to-Family Verified
            </div>
            <p className="mt-1 text-xs leading-relaxed text-emerald-700/80">
              {preferredLocation ? `Location: ${preferredLocation}` : 'Set your preferred location in My Profile.'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-sm font-semibold text-white">
              {firstName.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-stone-900">{displayName}</p>
              <p className="truncate text-xs text-stone-500">{user?.email || ''}</p>
            </div>
            <button
              title="Sign out"
              aria-label="Sign out"
              onClick={() => void logout()}
              className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-800"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-stone-200 bg-white/95 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              aria-label="Open navigation menu"
              className="rounded-lg p-2 text-stone-600 hover:bg-stone-100 lg:hidden"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm">
              <span className="hidden text-stone-400 sm:inline">Consumer</span>
              <span className="hidden text-stone-300 sm:inline">/</span>
              <strong className="font-semibold text-stone-900">{currentLabel}</strong>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              aria-label="Refresh marketplace"
              onClick={() => void loadData()}
              className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-800"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              aria-label="Shopping cart"
              onClick={() => go('cart')}
              className="relative rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-800"
            >
              <ShoppingCart className="h-4 w-4" />
              {totalCartItems > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold text-white">
                  {totalCartItems}
                </span>
              )}
            </button>
            <button
              aria-label="Notifications"
              onClick={() => go('notifications')}
              className="relative rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-800"
            >
              <Bell className="h-4 w-4" />
              {notifications.length > 0 && (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-600" />
              )}
            </button>
            <button
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {error && (
            <div
              role="alert"
              className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <span>{error}</span>
              <button
                onClick={() => void loadData()}
                className="rounded-lg bg-red-100 px-3 py-1 text-xs font-semibold text-red-800 hover:bg-red-200"
              >
                Try again
              </button>
            </div>
          )}

          {loading ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-stone-200 bg-white py-20">
              <LoaderCircle className="h-7 w-7 animate-spin text-emerald-600" />
              <p className="mt-3 text-sm font-medium text-stone-600">Loading your consumer marketplace…</p>
            </div>
          ) : (
            <>
              {section === 'overview' && (
                <div className="space-y-6">
                  <section className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-900 via-emerald-800 to-emerald-700 p-6 text-white shadow-sm sm:p-8">
                    <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-200">
                          {todayFormatted}
                        </p>
                        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                          {greeting}, {firstName}
                        </h1>
                        <p className="mt-1.5 flex items-center gap-1.5 text-sm text-emerald-100/90">
                          <MapPin className="h-4 w-4 shrink-0" />
                          {preferredLocation || 'Set your preferred location to discover nearby farms'}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2.5">
                        <button
                          onClick={() => go('products')}
                          className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-emerald-900 shadow-sm hover:bg-emerald-50"
                        >
                          <ShoppingBag className="h-4 w-4" /> Browse Products
                        </button>
                        <button
                          onClick={() => go('farms')}
                          className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-800/60 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700/80"
                        >
                          <QrCode className="h-4 w-4" /> Trace Farms
                        </button>
                      </div>
                    </div>
                  </section>

                  <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    <StatCard
                      icon={Sprout}
                      label="Available Products"
                      value={String(stats?.availableProducts ?? 0)}
                      detail="Publicly approved crop batches"
                      tone="emerald"
                    />
                    <StatCard
                      icon={CheckCircle2}
                      label="Harvested Batches"
                      value={String(stats?.harvestedCount ?? 0)}
                      detail="Ready or recently harvested"
                      tone="emerald"
                    />
                    <StatCard
                      icon={Sprout}
                      label="Growing Batches"
                      value={String(stats?.growingCount ?? 0)}
                      detail="Currently growing on verified farms"
                      tone="amber"
                    />
                    <StatCard
                      icon={Store}
                      label="Traceable Farms"
                      value={String(stats?.publicFarms ?? 0)}
                      detail="Farms with public QR records"
                      tone="sky"
                    />
                    <StatCard
                      icon={ShoppingCart}
                      label="Cart Items"
                      value={String(totalCartItems)}
                      detail="Saved in your shopping cart"
                      tone="stone"
                    />
                    <StatCard
                      icon={Heart}
                      label="Wishlist Items"
                      value={String(wishlist.length)}
                      detail="Saved for later"
                      tone="stone"
                    />
                  </section>

                  <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                    <div className="mb-4 flex items-center justify-between">
                      <div>
                        <h2 className="text-base font-bold text-stone-900">Fresh from Traceable Farms</h2>
                        <p className="text-xs text-stone-500">Explore real, farmer-approved crop batches on AGROVERSE</p>
                      </div>
                      <button
                        onClick={() => go('products')}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                      >
                        View all <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {products.length === 0 ? (
                      <EmptyPanel
                        icon={Sprout}
                        title="No public farm batches yet"
                        description="When farmers mark their farms and crop batches as public, they will appear here."
                      />
                    ) : (
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {products.slice(0, 6).map((product) => (
                          <ProductCard
                            key={product.id}
                            product={product}
                            wishlisted={isWishlisted(product.id)}
                            onAddToCart={() => addToCart(product)}
                            onToggleWishlist={() => toggleWishlist(product)}
                            onView={() => setSelectedProduct(product)}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {section === 'products' && (
                <div className="space-y-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h1 className="text-2xl font-bold text-stone-900">Browse Products</h1>
                      <p className="text-sm text-stone-500">Discover traceable produce shared directly by AGROVERSE farms.</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                        <input
                          type="search"
                          value={productSearch}
                          onChange={(e) => setProductSearch(e.target.value)}
                          placeholder="Search crop, farm, location…"
                          className="w-60 rounded-xl border border-stone-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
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
                  {filteredProducts.length === 0 ? (
                    <div className="rounded-2xl border border-stone-200 bg-white p-8">
                      <EmptyPanel
                        icon={ShoppingBag}
                        title="No matching products found"
                        description="Try clearing your search or check back as more farms publish crop batches."
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {filteredProducts.map((product) => (
                        <ProductCard
                          key={product.id}
                          product={product}
                          wishlisted={isWishlisted(product.id)}
                          onAddToCart={() => addToCart(product)}
                          onToggleWishlist={() => toggleWishlist(product)}
                          onView={() => setSelectedProduct(product)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {section === 'farms' && (
                <div className="space-y-5">
                  <div>
                    <h1 className="text-2xl font-bold text-stone-900">Farms & Traceability</h1>
                    <p className="text-sm text-stone-500">Verify farm origin and crop history via permanent AGROVERSE records.</p>
                  </div>
                  {farms.length === 0 ? (
                    <div className="rounded-2xl border border-stone-200 bg-white p-8">
                      <EmptyPanel
                        icon={QrCode}
                        title="No public farms yet"
                        description="Farms that enable public traceability will be listed here."
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                      {farms.map((farm) => (
                        <article key={farm.id} className="flex flex-col rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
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
                            {farm.location || 'Location not specified'}
                          </p>
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {farm.cropCategories.length > 0 ? (
                              farm.cropCategories.slice(0, 5).map((crop) => (
                                <span key={crop} className="rounded-lg bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700">
                                  {crop}
                                </span>
                              ))
                            ) : (
                              <span className="text-xs text-stone-400">No public batches yet</span>
                            )}
                          </div>
                          <div className="mt-auto pt-4">
                            {farm.publicFarmId && (
                              <Link
                                to={`/traceability/${farm.publicFarmId}`}
                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                              >
                                Open Traceability Page <ExternalLink className="h-3.5 w-3.5" />
                              </Link>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {section === 'cart' && (
                <div className="space-y-5">
                  <div>
                    <h1 className="text-2xl font-bold text-stone-900">Shopping Cart</h1>
                    <p className="text-sm text-stone-500">Your saved produce selections (checkout/payments are not yet enabled in the backend).</p>
                  </div>
                  <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                    {cart.length === 0 ? (
                      <EmptyPanel
                        icon={ShoppingCart}
                        title="Your cart is empty"
                        description="Browse available crop batches and add items to your cart."
                        actionLabel="Browse Products"
                        onAction={() => go('products')}
                      />
                    ) : (
                      <div className="divide-y divide-stone-100">
                        {cart.map(({ product, quantity }) => (
                          <div key={product.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <h3 className="font-semibold text-stone-900">{product.cropName}</h3>
                              <p className="text-xs text-stone-500">
                                {product.farm.name} · {product.farm.location || 'Location not specified'}
                              </p>
                            </div>
                            <div className="flex items-center gap-3">
                              <div className="inline-flex items-center rounded-lg border border-stone-200">
                                <button
                                  aria-label="Decrease quantity"
                                  onClick={() => updateCartQty(product.id, -1)}
                                  className="p-2 text-stone-600 hover:bg-stone-50"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="min-w-[2rem] text-center text-sm font-semibold">{quantity}</span>
                                <button
                                  aria-label="Increase quantity"
                                  onClick={() => updateCartQty(product.id, 1)}
                                  className="p-2 text-stone-600 hover:bg-stone-50"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <button
                                aria-label={`Remove ${product.cropName}`}
                                onClick={() => removeFromCart(product.id)}
                                className="rounded-lg p-2 text-stone-400 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {section === 'wishlist' && (
                <div className="space-y-5">
                  <div>
                    <h1 className="text-2xl font-bold text-stone-900">Wishlist</h1>
                    <p className="text-sm text-stone-500">Crop batches you have saved for later.</p>
                  </div>
                  {wishlist.length === 0 ? (
                    <div className="rounded-2xl border border-stone-200 bg-white p-8">
                      <EmptyPanel
                        icon={Heart}
                        title="Your wishlist is empty"
                        description="Tap the heart icon on any product to save it here."
                        actionLabel="Browse Products"
                        onAction={() => go('products')}
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {wishlist.map((product) => (
                        <ProductCard
                          key={product.id}
                          product={product}
                          wishlisted
                          onAddToCart={() => addToCart(product)}
                          onToggleWishlist={() => toggleWishlist(product)}
                          onView={() => setSelectedProduct(product)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {section === 'notifications' && (
                <div className="space-y-5">
                  <div>
                    <h1 className="text-2xl font-bold text-stone-900">Notifications</h1>
                    <p className="text-sm text-stone-500">Account verification and profile reminders.</p>
                  </div>
                  <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                    {notifications.length === 0 ? (
                      <EmptyPanel
                        icon={Bell}
                        title="You’re all caught up"
                        description="No new notifications right now."
                      />
                    ) : (
                      <div className="divide-y divide-stone-100">
                        {notifications.map((note) => (
                          <div key={note.id} className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(note.status)}`}>
                                  {note.type}
                                </span>
                                <h3 className="text-sm font-semibold text-stone-900">{note.title}</h3>
                              </div>
                              <p className="mt-1 text-sm text-stone-600">{note.message}</p>
                            </div>
                            <span className="text-xs text-stone-400">{formatDate(note.createdAt)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {section === 'profile' && (
                <ConsumerProfileForm
                  name={displayName}
                  email={user?.email || ''}
                  preferredLocation={preferredLocation || ''}
                  onSaved={async (updated) => {
                    setProfile(updated);
                    showToast('Profile updated successfully.');
                    await refreshUser();
                    await loadData();
                  }}
                />
              )}

              {section === 'support' && (
                <div className="space-y-5">
                  <div>
                    <h1 className="text-2xl font-bold text-stone-900">Help & Support</h1>
                    <p className="text-sm text-stone-500">Learn how to explore traceable produce on AGROVERSE.</p>
                  </div>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
                      <h2 className="text-base font-bold text-stone-900">Verify Your Food’s Origin</h2>
                      <p className="mt-2 text-sm leading-relaxed text-stone-600">
                        Every public farm and crop batch includes a permanent AGROVERSE traceability link with planting
                        dates, harvest status, and farm location.
                      </p>
                      <button
                        onClick={() => go('farms')}
                        className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:underline"
                      >
                        Explore Traceable Farms <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
                      <h2 className="text-base font-bold text-stone-900">Update Your Location</h2>
                      <p className="mt-2 text-sm leading-relaxed text-stone-600">
                        Keep your preferred city or region updated under My Profile for a personalized browsing
                        experience.
                      </p>
                      <button
                        onClick={() => go('profile')}
                        className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:underline"
                      >
                        Go to My Profile <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Product Detail Modal */}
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
                <DetailField label="Farmer" value={selectedProduct.farmer.name} />
                <DetailField label="Location" value={selectedProduct.farm.location || 'Not provided'} />
                <DetailField
                  label="Quantity"
                  value={selectedProduct.quantity != null ? `${selectedProduct.quantity} ${selectedProduct.quantityUnit || ''}` : 'Not specified'}
                />
                <DetailField label="Planted" value={formatDate(selectedProduct.plantedAt)} />
                <DetailField label="Expected Harvest" value={formatDate(selectedProduct.expectedHarvest)} />
              </div>
              {selectedProduct.notes && (
                <div className="rounded-xl bg-stone-50 p-3">
                  <p className="text-xs font-semibold text-stone-500">Batch Notes</p>
                  <p className="mt-1 text-stone-700">{selectedProduct.notes}</p>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => {
                    addToCart(selectedProduct);
                    setSelectedProduct(null);
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  <ShoppingCart className="h-4 w-4" /> Add to Cart
                </button>
                {selectedProduct.farm.publicFarmId && (
                  <Link
                    to={`/traceability/${selectedProduct.farm.publicFarmId}`}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    Trace <ExternalLink className="h-4 w-4" />
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-emerald-900 px-4 py-3 text-sm font-medium text-white shadow-lg"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-300" />
          {toast}
        </div>
      )}
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  detail,
  tone,
}: {
  icon: typeof Sprout;
  label: string;
  value: string;
  detail: string;
  tone: 'emerald' | 'amber' | 'sky' | 'stone';
}) {
  const iconTone =
    tone === 'emerald'
      ? 'bg-emerald-50 text-emerald-700'
      : tone === 'amber'
        ? 'bg-amber-50 text-amber-700'
        : tone === 'sky'
          ? 'bg-sky-50 text-sky-700'
          : 'bg-stone-100 text-stone-700';
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <div className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${iconTone}`}>
        <Icon className="h-5 w-5" />
      </div>
      <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight text-stone-900">{value}</p>
      <p className="mt-1 text-xs text-stone-500">{detail}</p>
    </div>
  );
}

function ProductCard({
  product,
  wishlisted,
  onAddToCart,
  onToggleWishlist,
  onView,
}: {
  product: ProductRecord;
  wishlisted: boolean;
  onAddToCart: () => void;
  onToggleWishlist: () => void;
  onView: () => void;
}) {
  return (
    <article className="flex flex-col rounded-2xl border border-stone-200 bg-stone-50/40 p-4 transition-colors hover:border-emerald-200 hover:bg-white">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-bold text-stone-900">
            {product.cropName}
            {product.variety && <span className="ml-1.5 text-xs font-normal text-stone-500">{product.variety}</span>}
          </h3>
          <p className="mt-0.5 text-xs text-stone-500">{product.farm.name}</p>
        </div>
        <button
          aria-label={wishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
          onClick={onToggleWishlist}
          className={`rounded-lg p-1.5 transition-colors ${
            wishlisted ? 'text-rose-600 hover:bg-rose-50' : 'text-stone-400 hover:bg-stone-100 hover:text-stone-700'
          }`}
        >
          <Heart className={`h-4 w-4 ${wishlisted ? 'fill-current' : ''}`} />
        </button>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(product.status)}`}>
          {product.status}
        </span>
      </div>
      <div className="mt-3 space-y-1 text-xs text-stone-600">
        <p className="flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 text-stone-400" />
          {product.farm.location || 'Location not specified'}
        </p>
        <p>
          Available:{' '}
          <strong className="text-stone-800">
            {product.quantity != null ? `${product.quantity} ${product.quantityUnit || ''}` : 'Contact farm'}
          </strong>
        </p>
      </div>
      <div className="mt-4 flex gap-2">
        <button
          onClick={onAddToCart}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
        >
          <ShoppingCart className="h-3.5 w-3.5" /> Add
        </button>
        <button
          onClick={onView}
          className="inline-flex items-center justify-center rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-800 hover:border-emerald-300 hover:text-emerald-800"
        >
          Details
        </button>
      </div>
    </article>
  );
}

function ConsumerProfileForm({
  name,
  email,
  preferredLocation,
  onSaved,
}: {
  name: string;
  email: string;
  preferredLocation: string;
  onSaved: (updated: ConsumerProfileData) => Promise<void>;
}) {
  const [loc, setLoc] = useState(preferredLocation);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setLoc(preferredLocation);
  }, [preferredLocation]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const res = await apiFetch<{ profile: ConsumerProfileData }>('/api/consumer/profile', {
        method: 'PATCH',
        body: JSON.stringify({ preferredLocation: loc.trim() || null }),
      });
      await onSaved(res.profile);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-stone-900">My Profile</h1>
        <p className="text-sm text-stone-500">Manage your consumer preferences and location.</p>
      </div>
      <div className="max-w-xl rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="mb-5 border-b border-stone-100 pb-4">
          <p className="text-sm font-semibold text-stone-900">{name}</p>
          <p className="text-xs text-stone-500">{email}</p>
        </div>
        {formError && (
          <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {formError}
          </div>
        )}
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold text-stone-600">Preferred Location</span>
            <input
              type="text"
              value={loc}
              onChange={(e) => setLoc(e.target.value)}
              placeholder="City or region"
              maxLength={160}
              className="w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {saving && <LoaderCircle className="h-4 w-4 animate-spin" />}
            {saving ? 'Saving…' : 'Save Profile'}
          </button>
        </form>
      </div>
    </div>
  );
}

function EmptyPanel({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: typeof Sprout;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-10 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-100 text-stone-400">
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-stone-900">{title}</h3>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-stone-500">{description}</p>
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
        >
          {actionLabel} <ArrowRight className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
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

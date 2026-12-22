import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  Building2,
  CheckCircle2,
  CircleHelp,
  Clock3,
  ExternalLink,
  IndianRupee,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  MapPin,
  Menu,
  Package,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sprout,
  Store,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, ApiError } from '../api/client';
import { BrandLogo } from '../components/BrandLogo';

type BuyerSection =
  | 'overview'
  | 'products'
  | 'farmers'
  | 'orders'
  | 'transactions'
  | 'notifications'
  | 'profile'
  | 'support';

interface BuyerProfileData {
  businessName: string | null;
  buyerCategory: string | null;
  contactPerson: string | null;
  businessLocation: string | null;
  preferredRegions: string | null;
  produceCategories: string | null;
  minQuantity: number | null;
  maxQuantity: number | null;
  preferredUnit: string | null;
  qualityRequirements: string | null;
  supplyFrequency: string | null;
  verificationStatus: string;
}

interface BuyerStats {
  totalOrders: number;
  pendingOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  totalPurchaseValue: number;
  currency: string | null;
  availableProducts: number;
  supplierCount: number;
}

interface OrderRecord {
  id: string;
  quantity: number;
  quantityUnit: string | null;
  agreedPrice: number | null;
  currency: string | null;
  transactionDate: string;
  status: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  farmer: {
    id: string;
    fullName: string;
    email: string | null;
    farmerProfile: {
      farmName: string | null;
      city: string | null;
      district: string | null;
      state: string | null;
    } | null;
  };
  farm: {
    id: string;
    name: string;
    publicFarmId: string | null;
    traceabilityPublic: boolean;
    city: string | null;
    district: string | null;
    state: string | null;
  };
  crop: { id: string; name: string; variety: string | null } | null;
  batch: {
    id: string;
    batchId: string;
    cropName: string;
    status: string;
    expectedHarvest: string | null;
    actualHarvest: string | null;
  } | null;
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

interface FarmerRecord {
  id: string;
  name: string;
  farmName: string;
  publicFarmId: string | null;
  location: string;
  cropCategories: string[];
  availableBatchCount: number;
  farmsCount: number;
}

interface NotificationItem {
  id: string;
  type: 'ORDER' | 'ACCOUNT';
  title: string;
  message: string;
  status: string;
  createdAt: string;
}

const NAV_ITEMS: Array<{ id: BuyerSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Dashboard Overview', icon: LayoutDashboard },
  { id: 'products', label: 'Browse Products', icon: ShoppingBag },
  { id: 'farmers', label: 'Farmers & Suppliers', icon: Users },
  { id: 'orders', label: 'My Orders', icon: Package },
  { id: 'transactions', label: 'Transactions', icon: Receipt },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'profile', label: 'Profile & Settings', icon: Settings },
  { id: 'support', label: 'Help & Support', icon: CircleHelp },
];

const BUYER_CATEGORIES = ['RETAILER', 'WHOLESALER', 'HOTEL', 'PROCESSOR', 'INSTITUTION', 'OTHER'] as const;

function parseSection(pathname: string): BuyerSection {
  const parts = pathname.split('/').filter(Boolean);
  const tail = parts[parts.length - 1] || 'dashboard';
  if (tail === 'buyer' || tail === 'dashboard') return 'overview';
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

function formatMoney(amount: number | null | undefined, currency: string | null | undefined) {
  if (amount == null) return '—';
  if (currency && currency !== 'MIXED' && /^[A-Z]{3}$/.test(currency)) {
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
    } catch {
      return `${currency} ${amount.toLocaleString()}`;
    }
  }
  return amount.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function statusBadgeClass(status: string) {
  const normalized = status.toUpperCase();
  if (normalized === 'COMPLETED' || normalized === 'HARVESTED' || normalized === 'PLATFORM_VERIFIED') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (normalized === 'PENDING' || normalized === 'GROWING' || normalized === 'ACTION_REQUIRED') {
    return 'bg-amber-50 text-amber-700 border-amber-200';
  }
  if (normalized === 'CANCELLED') {
    return 'bg-red-50 text-red-700 border-red-200';
  }
  return 'bg-stone-100 text-stone-700 border-stone-200';
}

export function BuyerDashboard() {
  const { user, logout, refreshUser } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const section = parseSection(location.pathname);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stats, setStats] = useState<BuyerStats | null>(null);
  const [profile, setProfile] = useState<BuyerProfileData | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [farmers, setFarmers] = useState<FarmerRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [productSearch, setProductSearch] = useState('');
  const [productStatus, setProductStatus] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<ProductRecord | null>(null);
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3200);
  };

  const loadDashboardData = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const [summaryRes, ordersRes, productsRes, farmersRes, notificationsRes] = await Promise.all([
        apiFetch<{ profile: BuyerProfileData | null; stats: BuyerStats }>('/api/buyer/summary'),
        apiFetch<{ orders: OrderRecord[] }>('/api/buyer/orders'),
        apiFetch<{ products: ProductRecord[] }>('/api/buyer/products'),
        apiFetch<{ farmers: FarmerRecord[] }>('/api/buyer/farmers'),
        apiFetch<{ notifications: NotificationItem[] }>('/api/buyer/notifications'),
      ]);
      setProfile(summaryRes.profile);
      setStats(summaryRes.stats);
      setOrders(ordersRes.orders);
      setProducts(productsRes.products);
      setFarmers(farmersRes.farmers);
      setNotifications(notificationsRes.notifications);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        navigate('/buyer/login', { replace: true });
        return;
      }
      setError(err instanceof Error ? err.message : 'Could not load your buyer workspace.');
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  const go = (id: BuyerSection) => {
    navigate(id === 'overview' ? '/buyer/dashboard' : `/buyer/dashboard/${id}`);
    setMobileMenuOpen(false);
  };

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

  const currentLabel = NAV_ITEMS.find((i) => i.id === section)?.label || 'Dashboard Overview';
  const buyerDisplayName = user?.fullName || 'Business Buyer';
  const firstName = buyerDisplayName.split(' ')[0] || 'Buyer';
  const businessName = profile?.businessName || user?.buyerProfile?.businessName || null;

  return (
    <div className="flex min-h-screen bg-stone-50 text-stone-900">
      {/* Mobile sidebar backdrop */}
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
          <BrandLogo to="/buyer/dashboard" />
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
            Buyer Workspace
          </p>
          <nav className="space-y-1" aria-label="Business buyer navigation">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = section === id;
              const badgeCount = id === 'notifications' ? notifications.length : id === 'orders' ? stats?.pendingOrders || 0 : 0;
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
                  {badgeCount > 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        active ? 'bg-emerald-600 text-white' : 'bg-stone-200 text-stone-700'
                      }`}
                    >
                      {badgeCount}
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
              Verified Buyer Portal
            </div>
            <p className="mt-1 text-xs leading-relaxed text-emerald-700/80">
              {businessName || 'Complete your business profile to connect with more farmers.'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-sm font-semibold text-white">
              {firstName.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-stone-900">{buyerDisplayName}</p>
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

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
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
              <span className="hidden text-stone-400 sm:inline">Business Buyer</span>
              <span className="hidden text-stone-300 sm:inline">/</span>
              <strong className="font-semibold text-stone-900">{currentLabel}</strong>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              aria-label="Refresh dashboard"
              title="Refresh data"
              onClick={() => void loadDashboardData()}
              className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-800"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              aria-label="View notifications"
              onClick={() => go('notifications')}
              className="relative rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-800"
            >
              <Bell className="h-4 w-4" />
              {notifications.length > 0 && (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-600" />
              )}
            </button>
            <button
              onClick={() => go('profile')}
              className="hidden items-center gap-2 rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 sm:inline-flex"
            >
              <Building2 className="h-3.5 w-3.5 text-emerald-700" />
              {businessName || firstName}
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

        {/* Page Body */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {error && (
            <div
              role="alert"
              className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <span>{error}</span>
              <button
                onClick={() => void loadDashboardData()}
                className="rounded-lg bg-red-100 px-3 py-1 text-xs font-semibold text-red-800 hover:bg-red-200"
              >
                Try again
              </button>
            </div>
          )}

          {loading ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-stone-200 bg-white py-20">
              <LoaderCircle className="h-7 w-7 animate-spin text-emerald-600" />
              <p className="mt-3 text-sm font-medium text-stone-600">Loading your business buyer workspace…</p>
            </div>
          ) : (
            <>
              {section === 'overview' && (
                <div className="space-y-6">
                  {/* Welcome Banner */}
                  <section className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-900 via-emerald-800 to-emerald-700 p-6 text-white shadow-sm sm:p-8">
                    <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-200">
                          {todayFormatted}
                        </p>
                        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                          {greeting}, {firstName}
                        </h1>
                        <p className="mt-1.5 max-w-xl text-sm text-emerald-100/90">
                          {businessName
                            ? `${businessName} — Manage your agricultural sourcing, farmer orders, and traceable produce in one place.`
                            : 'Manage your agricultural sourcing, farmer orders, and traceable produce in one place.'}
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
                          onClick={() => go('orders')}
                          className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-800/60 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700/80"
                        >
                          <Package className="h-4 w-4" /> View Orders
                        </button>
                        <button
                          onClick={() => go('farmers')}
                          className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-800/60 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700/80"
                        >
                          <Users className="h-4 w-4" /> Suppliers
                        </button>
                      </div>
                    </div>
                  </section>

                  {/* Analytics Cards */}
                  <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    <StatCard
                      icon={Package}
                      label="Total Orders"
                      value={String(stats?.totalOrders ?? 0)}
                      detail="Recorded transactions linked to your account"
                      tone="emerald"
                    />
                    <StatCard
                      icon={Clock3}
                      label="Pending Orders"
                      value={String(stats?.pendingOrders ?? 0)}
                      detail="Orders currently awaiting completion"
                      tone="amber"
                    />
                    <StatCard
                      icon={CheckCircle2}
                      label="Completed Orders"
                      value={String(stats?.completedOrders ?? 0)}
                      detail="Successfully fulfilled orders"
                      tone="emerald"
                    />
                    <StatCard
                      icon={IndianRupee}
                      label="Total Purchase Value"
                      value={
                        stats?.currency === 'MIXED'
                          ? `${stats.totalPurchaseValue.toLocaleString()} (mixed)`
                          : formatMoney(stats?.totalPurchaseValue ?? 0, stats?.currency)
                      }
                      detail="Sum of agreed prices on active & completed orders"
                      tone="sky"
                    />
                    <StatCard
                      icon={Sprout}
                      label="Available Products"
                      value={String(stats?.availableProducts ?? 0)}
                      detail="Publicly approved crop batches from farms"
                      tone="emerald"
                    />
                    <StatCard
                      icon={Store}
                      label="Farmers & Suppliers"
                      value={String(stats?.supplierCount ?? 0)}
                      detail="Farms with public traceability records"
                      tone="stone"
                    />
                  </section>

                  {/* Two-column: Recent Orders + Notifications */}
                  <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
                    <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm xl:col-span-2">
                      <div className="mb-4 flex items-center justify-between">
                        <div>
                          <h2 className="text-base font-bold text-stone-900">Recent Orders</h2>
                          <p className="text-xs text-stone-500">Latest produce transactions linked to your buyer account</p>
                        </div>
                        <button
                          onClick={() => go('orders')}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                        >
                          View all <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {orders.length === 0 ? (
                        <EmptyPanel
                          icon={Package}
                          title="No orders yet"
                          description="Orders recorded by farmers with your verified buyer account will appear here."
                          actionLabel="Browse available produce"
                          onAction={() => go('products')}
                        />
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-sm">
                            <thead>
                              <tr className="border-b border-stone-100 text-xs font-semibold uppercase tracking-wide text-stone-400">
                                <th className="pb-2.5 pr-4">Product</th>
                                <th className="pb-2.5 pr-4">Farmer / Farm</th>
                                <th className="pb-2.5 pr-4">Qty</th>
                                <th className="pb-2.5 pr-4">Amount</th>
                                <th className="pb-2.5 pr-4">Status</th>
                                <th className="pb-2.5 text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-stone-100">
                              {orders.slice(0, 5).map((order) => (
                                <tr key={order.id} className="hover:bg-stone-50/70">
                                  <td className="py-3 pr-4 font-medium text-stone-900">
                                    {order.batch?.cropName || order.crop?.name || 'Produce'}
                                    <div className="text-[11px] font-normal text-stone-400">
                                      {formatDate(order.transactionDate)}
                                    </div>
                                  </td>
                                  <td className="py-3 pr-4 text-stone-600">
                                    {order.farm.name}
                                    <div className="text-[11px] text-stone-400">{order.farmer.fullName}</div>
                                  </td>
                                  <td className="py-3 pr-4 whitespace-nowrap text-stone-700">
                                    {order.quantity} {order.quantityUnit || ''}
                                  </td>
                                  <td className="py-3 pr-4 whitespace-nowrap font-medium text-stone-900">
                                    {formatMoney(order.agreedPrice, order.currency)}
                                  </td>
                                  <td className="py-3 pr-4">
                                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(order.status)}`}>
                                      {order.status}
                                    </span>
                                  </td>
                                  <td className="py-3 text-right">
                                    <button
                                      onClick={() => setSelectedOrder(order)}
                                      className="text-xs font-semibold text-emerald-700 hover:underline"
                                    >
                                      Details
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </section>

                    <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                      <div className="mb-4 flex items-center justify-between">
                        <h2 className="text-base font-bold text-stone-900">Notifications</h2>
                        <button
                          onClick={() => go('notifications')}
                          className="text-xs font-semibold text-emerald-700 hover:underline"
                        >
                          All
                        </button>
                      </div>
                      {notifications.length === 0 ? (
                        <p className="py-8 text-center text-sm text-stone-500">You’re all caught up.</p>
                      ) : (
                        <div className="space-y-3">
                          {notifications.slice(0, 4).map((note) => (
                            <div key={note.id} className="rounded-xl border border-stone-100 bg-stone-50/70 p-3">
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-xs font-semibold text-stone-900">{note.title}</p>
                                <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${statusBadgeClass(note.status)}`}>
                                  {note.type}
                                </span>
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-stone-600">{note.message}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>

                  {/* Recommended Marketplace Products */}
                  <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                    <div className="mb-4 flex items-center justify-between">
                      <div>
                        <h2 className="text-base font-bold text-stone-900">Available Agricultural Products</h2>
                        <p className="text-xs text-stone-500">Traceable crop batches shared publicly by farms on AGROVERSE</p>
                      </div>
                      <button
                        onClick={() => go('products')}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                      >
                        Browse all <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {products.length === 0 ? (
                      <EmptyPanel
                        icon={Sprout}
                        title="No public products available yet"
                        description="When farmers mark their farms and crop batches as public, they will appear here for discovery."
                      />
                    ) : (
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {products.slice(0, 6).map((product) => (
                          <ProductCard key={product.id} product={product} onView={() => setSelectedProduct(product)} />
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
                      <p className="text-sm text-stone-500">Publicly approved crop batches from traceable AGROVERSE farms.</p>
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
                        description="Try clearing your search or check back when more farmers publish crop batches."
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {filteredProducts.map((product) => (
                        <ProductCard key={product.id} product={product} onView={() => setSelectedProduct(product)} />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {section === 'farmers' && (
                <div className="space-y-5">
                  <div>
                    <h1 className="text-2xl font-bold text-stone-900">Farmers & Suppliers</h1>
                    <p className="text-sm text-stone-500">Registered farms sharing public traceability records on AGROVERSE.</p>
                  </div>
                  {farmers.length === 0 ? (
                    <div className="rounded-2xl border border-stone-200 bg-white p-8">
                      <EmptyPanel
                        icon={Users}
                        title="No public suppliers yet"
                        description="Farmers who enable public traceability for their farms will be listed here."
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                      {farmers.map((farmer) => (
                        <article key={farmer.id} className="flex flex-col rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3">
                              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                                <Store className="h-5 w-5" />
                              </div>
                              <div>
                                <h3 className="font-bold text-stone-900">{farmer.farmName}</h3>
                                <p className="text-xs text-stone-500">{farmer.name}</p>
                              </div>
                            </div>
                            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                              {farmer.availableBatchCount} {farmer.availableBatchCount === 1 ? 'batch' : 'batches'}
                            </span>
                          </div>
                          <div className="mt-4 flex items-center gap-1.5 text-xs text-stone-600">
                            <MapPin className="h-3.5 w-3.5 text-stone-400" />
                            <span>{farmer.location || 'Location not specified'}</span>
                          </div>
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {farmer.cropCategories.length > 0 ? (
                              farmer.cropCategories.slice(0, 5).map((crop) => (
                                <span key={crop} className="rounded-lg bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700">
                                  {crop}
                                </span>
                              ))
                            ) : (
                              <span className="text-xs text-stone-400">No public crop batches yet</span>
                            )}
                          </div>
                          <div className="mt-auto pt-4">
                            {farmer.publicFarmId ? (
                              <Link
                                to={`/traceability/${farmer.publicFarmId}`}
                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                              >
                                View Public Farm Record <ExternalLink className="h-3.5 w-3.5" />
                              </Link>
                            ) : (
                              <span className="text-xs text-stone-400">Traceability link unavailable</span>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {section === 'orders' && (
                <OrdersSection orders={orders} onSelectOrder={setSelectedOrder} onBrowse={() => go('products')} />
              )}

              {section === 'transactions' && (
                <TransactionsSection orders={orders} onSelectOrder={setSelectedOrder} />
              )}

              {section === 'notifications' && (
                <div className="space-y-5">
                  <div>
                    <h1 className="text-2xl font-bold text-stone-900">Notifications</h1>
                    <p className="text-sm text-stone-500">Real-time updates from your orders and account verification status.</p>
                  </div>
                  <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                    {notifications.length === 0 ? (
                      <EmptyPanel
                        icon={Bell}
                        title="No notifications"
                        description="You’re all caught up on your orders and account updates."
                      />
                    ) : (
                      <div className="divide-y divide-stone-100">
                        {notifications.map((note) => (
                          <div key={note.id} className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(note.status)}`}>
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
                <BuyerProfileForm
                  profile={profile}
                  userEmail={user?.email || ''}
                  userName={buyerDisplayName}
                  onSaved={async (updated) => {
                    setProfile(updated);
                    showToast('Business profile saved successfully.');
                    await refreshUser();
                    await loadDashboardData();
                  }}
                />
              )}

              {section === 'support' && (
                <div className="space-y-5">
                  <div>
                    <h1 className="text-2xl font-bold text-stone-900">Help & Support</h1>
                    <p className="text-sm text-stone-500">Guidance for using the AGROVERSE Business Buyer Portal.</p>
                  </div>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
                      <h2 className="text-base font-bold text-stone-900">Getting Matched with Farmers</h2>
                      <p className="mt-2 text-sm leading-relaxed text-stone-600">
                        Keep your <strong>produce categories</strong>, <strong>business location</strong>, and{' '}
                        <strong>quantity range</strong> up to date under Profile & Settings. Farmers discover verified
                        buyers whose requirements match their registered crops.
                      </p>
                      <button
                        onClick={() => go('profile')}
                        className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:underline"
                      >
                        Update Business Profile <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
                      <h2 className="text-base font-bold text-stone-900">Traceability & Verification</h2>
                      <p className="mt-2 text-sm leading-relaxed text-stone-600">
                        Every product card linked to a public farm includes a permanent AGROVERSE traceability page.
                        You can inspect batch planting dates, harvest status, and farm location directly.
                      </p>
                      <button
                        onClick={() => go('products')}
                        className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:underline"
                      >
                        Browse Traceable Products <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Order Detail Modal */}
      {selectedOrder && (
        <Modal title="Order Details" onClose={() => setSelectedOrder(null)}>
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <p className="text-xs text-stone-400">Order Reference</p>
                <p className="font-mono text-xs font-semibold text-stone-800">{selectedOrder.id}</p>
              </div>
              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(selectedOrder.status)}`}>
                {selectedOrder.status}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <DetailField label="Product" value={selectedOrder.batch?.cropName || selectedOrder.crop?.name || '—'} />
              <DetailField label="Quantity" value={`${selectedOrder.quantity} ${selectedOrder.quantityUnit || ''}`} />
              <DetailField label="Agreed Price" value={formatMoney(selectedOrder.agreedPrice, selectedOrder.currency)} />
              <DetailField label="Order Date" value={formatDate(selectedOrder.transactionDate)} />
              <DetailField label="Farm" value={selectedOrder.farm.name} />
              <DetailField label="Farmer" value={selectedOrder.farmer.fullName} />
            </div>
            {selectedOrder.notes && (
              <div className="rounded-xl bg-stone-50 p-3">
                <p className="text-xs font-semibold text-stone-500">Notes</p>
                <p className="mt-1 text-stone-700">{selectedOrder.notes}</p>
              </div>
            )}
            {selectedOrder.farm.traceabilityPublic && selectedOrder.farm.publicFarmId && (
              <Link
                to={`/traceability/${selectedOrder.farm.publicFarmId}`}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                Open Farm Traceability Page <ExternalLink className="h-4 w-4" />
              </Link>
            )}
          </div>
        </Modal>
      )}

      {/* Product Detail Modal */}
      {selectedProduct && (
        <Modal title={selectedProduct.cropName} onClose={() => setSelectedProduct(null)}>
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
            {selectedProduct.farm.publicFarmId && (
              <Link
                to={`/traceability/${selectedProduct.farm.publicFarmId}`}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                Verify Farm Traceability <ExternalLink className="h-4 w-4" />
              </Link>
            )}
          </div>
        </Modal>
      )}

      {/* Toast */}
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
  icon: typeof Package;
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

function ProductCard({ product, onView }: { product: ProductRecord; onView: () => void }) {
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
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(product.status)}`}>
          {product.status}
        </span>
      </div>
      <div className="mt-3 space-y-1 text-xs text-stone-600">
        <p className="flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 text-stone-400" />
          {product.farm.location || 'Location not specified'}
        </p>
        <p>
          Quantity:{' '}
          <strong className="text-stone-800">
            {product.quantity != null ? `${product.quantity} ${product.quantityUnit || ''}` : 'Contact farm'}
          </strong>
        </p>
        {product.expectedHarvest && <p>Expected harvest: {formatDate(product.expectedHarvest)}</p>}
      </div>
      <button
        onClick={onView}
        className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-800 hover:border-emerald-300 hover:text-emerald-800"
      >
        View Details <ArrowRight className="h-3.5 w-3.5" />
      </button>
    </article>
  );
}

function OrdersSection({
  orders,
  onSelectOrder,
  onBrowse,
}: {
  orders: OrderRecord[];
  onSelectOrder: (o: OrderRecord) => void;
  onBrowse: () => void;
}) {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-stone-900">My Orders</h1>
        <p className="text-sm text-stone-500">All orders and supply agreements recorded with your buyer account.</p>
      </div>
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        {orders.length === 0 ? (
          <EmptyPanel
            icon={Package}
            title="No orders recorded yet"
            description="Once a farmer creates an order with your account, you can track it right here."
            actionLabel="Browse Products"
            onAction={onBrowse}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-stone-100 text-xs font-semibold uppercase tracking-wide text-stone-400">
                  <th className="pb-3 pr-4">Order ID</th>
                  <th className="pb-3 pr-4">Product</th>
                  <th className="pb-3 pr-4">Farmer / Farm</th>
                  <th className="pb-3 pr-4">Date</th>
                  <th className="pb-3 pr-4">Quantity</th>
                  <th className="pb-3 pr-4">Amount</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {orders.map((order) => (
                  <tr key={order.id} className="hover:bg-stone-50/70">
                    <td className="py-3 pr-4 font-mono text-xs text-stone-500">{order.id.slice(0, 8)}…</td>
                    <td className="py-3 pr-4 font-medium text-stone-900">{order.batch?.cropName || order.crop?.name || 'Produce'}</td>
                    <td className="py-3 pr-4 text-stone-600">{order.farm.name}</td>
                    <td className="py-3 pr-4 whitespace-nowrap text-stone-600">{formatDate(order.transactionDate)}</td>
                    <td className="py-3 pr-4 whitespace-nowrap text-stone-700">{order.quantity} {order.quantityUnit || ''}</td>
                    <td className="py-3 pr-4 whitespace-nowrap font-medium text-stone-900">{formatMoney(order.agreedPrice, order.currency)}</td>
                    <td className="py-3 pr-4">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(order.status)}`}>
                        {order.status}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <button onClick={() => onSelectOrder(order)} className="text-xs font-semibold text-emerald-700 hover:underline">
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function TransactionsSection({
  orders,
  onSelectOrder,
}: {
  orders: OrderRecord[];
  onSelectOrder: (o: OrderRecord) => void;
}) {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-stone-900">Transactions</h1>
        <p className="text-sm text-stone-500">Financial record of produce transactions linked to your business buyer account.</p>
      </div>
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        {orders.length === 0 ? (
          <EmptyPanel
            icon={Receipt}
            title="No transactions yet"
            description="Completed and pending transaction amounts will appear here as orders are recorded."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-stone-100 text-xs font-semibold uppercase tracking-wide text-stone-400">
                  <th className="pb-3 pr-4">Transaction ID</th>
                  <th className="pb-3 pr-4">Farm</th>
                  <th className="pb-3 pr-4">Date</th>
                  <th className="pb-3 pr-4">Amount</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {orders.map((tx) => (
                  <tr key={tx.id} className="hover:bg-stone-50/70">
                    <td className="py-3 pr-4 font-mono text-xs text-stone-500">{tx.id.slice(0, 8)}…</td>
                    <td className="py-3 pr-4 text-stone-700">{tx.farm.name}</td>
                    <td className="py-3 pr-4 whitespace-nowrap text-stone-600">{formatDate(tx.transactionDate)}</td>
                    <td className="py-3 pr-4 whitespace-nowrap font-semibold text-stone-900">{formatMoney(tx.agreedPrice, tx.currency)}</td>
                    <td className="py-3 pr-4">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(tx.status)}`}>
                        {tx.status}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <button onClick={() => onSelectOrder(tx)} className="text-xs font-semibold text-emerald-700 hover:underline">
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function BuyerProfileForm({
  profile,
  userEmail,
  userName,
  onSaved,
}: {
  profile: BuyerProfileData | null;
  userEmail: string;
  userName: string;
  onSaved: (updated: BuyerProfileData) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError('');
    const fd = new FormData(e.currentTarget);
    const text = (k: string) => String(fd.get(k) || '').trim() || null;
    const num = (k: string) => {
      const v = String(fd.get(k) || '').trim();
      return v ? Number(v) : null;
    };

    const payload = {
      businessName: text('businessName'),
      buyerCategory: text('buyerCategory'),
      contactPerson: text('contactPerson'),
      businessLocation: text('businessLocation'),
      preferredRegions: text('preferredRegions'),
      produceCategories: text('produceCategories'),
      minQuantity: num('minQuantity'),
      maxQuantity: num('maxQuantity'),
      preferredUnit: text('preferredUnit'),
      qualityRequirements: text('qualityRequirements'),
      supplyFrequency: text('supplyFrequency'),
    };

    setSaving(true);
    try {
      const res = await apiFetch<{ profile: BuyerProfileData }>('/api/buyer/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await onSaved(res.profile);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-stone-900">Profile & Business Settings</h1>
        <p className="text-sm text-stone-500">Keep your buyer requirements accurate so farmers can match their harvests to you.</p>
      </div>
      <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-4">
          <div>
            <p className="text-sm font-semibold text-stone-900">{userName}</p>
            <p className="text-xs text-stone-500">{userEmail}</p>
          </div>
          <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusBadgeClass(profile?.verificationStatus || 'UNVERIFIED')}`}>
            {profile?.verificationStatus || 'UNVERIFIED'}
          </span>
        </div>
        {formError && (
          <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {formError}
          </div>
        )}
        <form onSubmit={(e) => void handleSubmit(e)} className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FormInput label="Business Name" name="businessName" defaultValue={profile?.businessName || ''} placeholder="e.g. FreshMart Distributors" />
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold text-stone-600">Buyer Category</span>
            <select
              name="buyerCategory"
              defaultValue={profile?.buyerCategory || ''}
              className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              <option value="">Select category</option>
              {BUYER_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </label>
          <FormInput label="Contact Person" name="contactPerson" defaultValue={profile?.contactPerson || ''} placeholder="Primary procurement contact" />
          <FormInput label="Business Location" name="businessLocation" defaultValue={profile?.businessLocation || ''} placeholder="City, State" />
          <FormInput label="Preferred Sourcing Regions" name="preferredRegions" defaultValue={profile?.preferredRegions || ''} placeholder="e.g. Punjab, Maharashtra" />
          <FormInput label="Produce Categories" name="produceCategories" defaultValue={profile?.produceCategories || ''} placeholder="e.g. Tomato, Wheat, Onion" />
          <FormInput label="Minimum Quantity" name="minQuantity" type="number" step="0.01" min="0.01" defaultValue={profile?.minQuantity ?? ''} placeholder="e.g. 500" />
          <FormInput label="Maximum Quantity" name="maxQuantity" type="number" step="0.01" min="0.01" defaultValue={profile?.maxQuantity ?? ''} placeholder="e.g. 5000" />
          <FormInput label="Preferred Unit" name="preferredUnit" defaultValue={profile?.preferredUnit || ''} placeholder="e.g. kg, quintal, ton" />
          <FormInput label="Supply Frequency" name="supplyFrequency" defaultValue={profile?.supplyFrequency || ''} placeholder="e.g. Weekly, Monthly" />
          <div className="md:col-span-2">
            <FormInput
              label="Quality Requirements"
              name="qualityRequirements"
              defaultValue={profile?.qualityRequirements || ''}
              placeholder="Grade standards, packaging, moisture limits…"
            />
          </div>
          <div className="flex justify-end md:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {saving && <LoaderCircle className="h-4 w-4 animate-spin" />}
              {saving ? 'Saving…' : 'Save Business Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function FormInput({
  label,
  name,
  type = 'text',
  defaultValue,
  placeholder,
  step,
  min,
}: {
  label: string;
  name: string;
  type?: string;
  defaultValue?: string | number;
  placeholder?: string;
  step?: string;
  min?: string;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-xs font-semibold text-stone-600">{label}</span>
      <input
        name={name}
        type={type}
        step={step}
        min={min}
        defaultValue={defaultValue}
        placeholder={placeholder}
        className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
      />
    </label>
  );
}

function EmptyPanel({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: typeof Package;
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

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-stone-900">{title}</h2>
          <button
            aria-label="Close modal"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, CircleHelp, Compass, Droplets, Eye, LandPlot as Farm, Leaf, LogOut, Menu, Plus, QrCode, Search, ShieldCheck, Sprout, Tractor, Users, Wheat, X, Pencil, Trash2, MapPin, LayoutDashboard, LoaderCircle, Thermometer, Clock3 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, ApiError } from '../api/client';
import { BrandLogo } from '../components/BrandLogo';
import '../styles/farmer-dashboard.css';
import { FarmerIrrigation } from './FarmerIrrigation';
import { FarmerTraceability } from './FarmerTraceability';
import { FarmerBuyerDiscovery } from './FarmerBuyerDiscovery';

type CropStatus = 'PLANNED' | 'GROWING' | 'HARVESTED';
interface Crop { id: string; farmId: string; zoneId: string | null; name: string; variety: string | null; plantedAt: string | null; expectedHarvest: string | null; status: CropStatus }
interface Zone { id: string; farmId: string; name: string; acreage: number | null }
interface IrrigationPlanSummary { id: string; zoneId: string | null; cropId: string | null; cropName: string; method: string; customMethod: string | null; growthStage: string; currentMoisturePct: number; temperatureC: number | null; humidityPct: number | null; createdAt: string }
interface WeatherReadingSummary { planId: string | null; currentTemperatureC: number | null; currentHumidityPct: number | null; weatherUpdatedAt: string; plan: { zoneId: string | null } | null }
interface FarmRecord { id: string; publicFarmId: string; traceabilityPublic: boolean; name: string; city: string | null; district: string | null; state: string | null; acreage: number | null; zones: Zone[]; crops: Crop[]; irrigationPlans: IrrigationPlanSummary[]; irrigationRecommendations: WeatherReadingSummary[] }
type EntityKind = 'farm' | 'zone' | 'crop';
type Entity = FarmRecord | Zone | Crop;
const sections = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'farms', label: 'Farms, zones & crops', icon: Tractor },
  { id: 'irrigation', label: 'Smart irrigation', icon: Droplets },
];
function currentSection(path: string) {
  const parts = path.split('/').filter(Boolean);
  const tail = parts[parts.length - 1] || 'dashboard';
  if (tail === 'farmer' || tail === 'dashboard') return 'overview';
  return tail;
}

export function FarmerDashboard() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const section = currentSection(location.pathname);
  const [farms, setFarms] = useState<FarmRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dialog, setDialog] = useState<{ kind: EntityKind; item?: Entity; parentId?: string } | null>(null);
  const [toast, setToast] = useState('');

  async function loadFarms() {
    setError('');
    try {
      const data = await apiFetch<{ farms: FarmRecord[] }>('/api/farmer/farms');
      setFarms(data.farms);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load farm data.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { void loadFarms(); }, []);

  const primaryFarm = farms[0];
  const locationText = [primaryFarm?.city || user?.farmerProfile?.city, primaryFarm?.district || user?.farmerProfile?.district, primaryFarm?.state || user?.farmerProfile?.state].filter(Boolean).join(', ');
  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  }, []);
  const allCrops = farms.flatMap((farm) => farm.crops || []);
  const allZones = farms.flatMap((farm) => farm.zones || []);
  const closeDialog = () => setDialog(null);
  const save = async (kind: EntityKind, payload: Record<string, unknown>, item?: Entity, parentId?: string) => {
    let path = '/api/farmer/crops';
    let method = item ? 'PATCH' : 'POST';
    if (kind === 'farm') path = item ? `/api/farmer/farms/${item.id}` : '/api/farmer/farms';
    if (kind === 'zone') path = item ? `/api/farmer/zones/${item.id}` : `/api/farmer/farms/${parentId}/zones`;
    if (kind === 'crop') path = item ? `/api/farmer/crops/${item.id}` : '/api/farmer/crops';
    await apiFetch(path, { method, body: JSON.stringify(payload) });
    closeDialog();
    setToast(`${kind[0].toUpperCase()}${kind.slice(1)} ${item ? 'updated' : 'added'} successfully.`);
    window.setTimeout(() => setToast(''), 3200);
    await loadFarms();
  };
  const remove = async (kind: EntityKind, item: Entity) => {
    if (!window.confirm(`Delete this ${kind}?${kind === 'farm' ? ' Its zones and crops will also be removed.' : ''}`)) return;
    const path = kind === 'farm' ? `/api/farmer/farms/${item.id}` : kind === 'zone' ? `/api/farmer/zones/${item.id}` : `/api/farmer/crops/${item.id}`;
    try { await apiFetch(path, { method: 'DELETE' }); setToast(`${kind[0].toUpperCase()}${kind.slice(1)} deleted.`); await loadFarms(); }
    catch (err) { setError(err instanceof Error ? err.message : `Could not delete ${kind}.`); }
  };
  const go = (id: string) => { navigate(id === 'overview' ? '/farmer/dashboard' : `/farmer/dashboard/${id}`); setMobileOpen(false); };

  return <div className="farmer-app">
    {mobileOpen && <button className="fd-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
    <aside className={`fd-sidebar ${mobileOpen ? 'fd-sidebar--open' : ''}`}>
      <div className="fd-brand"><BrandLogo to="/farmer/dashboard" /></div>
      <div className="fd-side-label">WORKSPACE</div>
      <nav className="fd-nav" aria-label="Farmer dashboard">
        {sections.map(({ id, label, icon: Icon }) => <button key={id} className={`fd-nav-item ${section === id ? 'is-active' : ''}`} onClick={() => go(id)}><Icon size={18} /><span>{label}</span>{id === 'farms' && <ChevronDown size={14} className="fd-nav-chevron" />}</button>)}
      </nav>
      <div className="fd-side-label fd-side-label--spaced">AGROVERSE TOOLS</div>
      <nav className="fd-nav" aria-label="AGROVERSE tools">
        <button className={`fd-nav-item ${section === 'traceability' ? 'is-active' : ''}`} onClick={() => go('traceability')}><QrCode size={18} /><span>Farm ID & traceability</span></button>
        <button className={`fd-nav-item ${section === 'buyers' ? 'is-active' : ''}`} onClick={() => go('buyers')}><Users size={18} /><span>Smart buyer discovery</span></button>
      </nav>
      <div className="fd-sidebar-bottom">
        <div className="fd-help-card"><span className="fd-help-icon"><CircleHelp size={17} /></span><b>Need a hand?</b><p>Our support team is here to help you get started.</p><Link to="/#contact">Contact support <ArrowRight size={14} /></Link></div>
        <div className="fd-account"><span className="fd-avatar">{user?.fullName?.slice(0, 1).toUpperCase() || 'F'}</span><div className="fd-account-copy"><strong>{user?.fullName || 'Farmer'}</strong><span>Farmer account</span></div><button title="Sign out" aria-label="Sign out" className="fd-icon-button" onClick={() => void logout()}><LogOut size={17} /></button></div>
      </div>
    </aside>
    <div className="fd-main-wrap">
      <header className="fd-topbar">
        <button className="fd-mobile-menu" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={21} /></button>
        <div className="fd-breadcrumb"><span>Farmer workspace</span><span>/</span><strong>{sectionLabel(section)}</strong></div>
        <div className="fd-top-actions"><span className="fd-secure"><ShieldCheck size={15} /> Secure farmer portal</span><span className="fd-top-avatar">{user?.fullName?.slice(0, 1).toUpperCase() || 'F'}</span></div>
      </header>
      <main className="fd-content">
        {error && <div role="alert" className="fd-alert"><span>{error}</span><button onClick={() => void loadFarms()}>Try again</button><button aria-label="Dismiss error" onClick={() => setError('')}><X size={16} /></button></div>}
        {section === 'overview' && <>
          <div className="fd-welcome-row"><div><div className="fd-eyebrow"><span className="fd-eyebrow-dot" /> YOUR FARM AT A GLANCE</div><h1>{greeting}, {user?.fullName?.split(' ')[0] || 'Farmer'} <span className="fd-wave">✦</span></h1><p>Here’s what’s happening across your farm workspace.</p></div><button className="fd-primary-button" onClick={() => setDialog({ kind: 'farm' })}><Plus size={17} /> Add a farm</button></div>
          <section className="fd-profile-banner"><div className="fd-profile-mark"><Sprout size={23} /></div><div className="fd-profile-main"><span className="fd-profile-label">YOUR FARM PROFILE</span><h2>{primaryFarm?.name || user?.farmerProfile?.farmName || 'Set up your farm'}</h2><div className="fd-profile-location"><MapPin size={15} />{locationText || 'Add your farm location to complete your profile'}</div></div><div className="fd-profile-details"><div><span>ACCOUNT</span><b>{user?.fullName || 'Farmer'}</b></div><div><span>EMAIL</span><b>{user?.email || '—'}</b></div></div><span className="fd-verified"><ShieldCheck size={15} /> Verified</span></section>
          <div className="fd-section-heading"><div><h2>Farm overview</h2><p>A simple view of your land and what you’re growing.</p></div><button className="fd-text-button" onClick={() => go('farms')}>Manage farm records <ArrowRight size={15} /></button></div>
          {loading ? <div className="fd-loading"><LoaderCircle className="fd-spin" size={22} /> Loading your farm workspace…</div> : <div className="fd-stat-grid"><StatCard icon={Farm} label="Farms" value={farms.length} tone="green" detail={farms.length ? 'Registered in your workspace' : 'Add your first farm'} /><StatCard icon={Compass} label="Farm zones" value={allZones.length} tone="sage" detail={allZones.length ? 'Areas organized by farm' : 'Organize land into zones'} /><StatCard icon={Wheat} label="Crop records" value={allCrops.length} tone="gold" detail={allCrops.length ? 'Crops in your farm records' : 'Keep your crop list up to date'} /></div>}
          <div className="fd-section-heading fd-feature-heading"><div><h2>Explore your workspace</h2><p>Manage your land today and see what’s coming to AGROVERSE.</p></div></div>
          <div className="fd-feature-grid"><FeatureCard icon={Tractor} tone="green" title="Farms, zones & crops" description="Keep farm locations, field zones and crop records organized in one place." action="Open farm records" onClick={() => go('farms')} badge="AVAILABLE" /><FeatureCard icon={Droplets} tone="blue" title="Smart irrigation" description="Estimate water needs from your farm records and run an irrigation timer." action="Open irrigation workspace" onClick={() => go('irrigation')} badge="AVAILABLE" /><FeatureCard icon={QrCode} tone="violet" title="Farm ID & traceability" description="Manage stable farm identity, QR links and approved crop batches." action="Open traceability" onClick={() => go('traceability')} badge="AVAILABLE" /><FeatureCard icon={Users} tone="gold" title="Smart buyer discovery" description="Find email-verified buyers interested in your registered crops and manage transaction records." action="Discover buyers" onClick={() => go('buyers')} badge="AVAILABLE" /></div>
          <div className="fd-tip"><span><Leaf size={18} /></span><div><b>Growing a connected future</b><p>Keep your farm details and crop records current to get more from upcoming AGROVERSE tools.</p></div><ArrowRight size={17} /></div>
        </>}
        {section === 'irrigation' && <FarmerIrrigation />}
        {section === 'farms' && <FarmManagement farms={farms} loading={loading} onAdd={(kind, parentId) => setDialog({ kind, parentId })} onEdit={(kind, item) => setDialog({ kind, item })} onDelete={remove} />}
        {section === 'traceability' && <FarmerTraceability farms={farms} onRefresh={loadFarms} />}
        {section === 'buyers' && <FarmerBuyerDiscovery farms={farms} />}
        {section !== 'overview' && section !== 'farms' && section !== 'irrigation' && section !== 'traceability' && section !== 'buyers' && <div className="fd-empty fd-empty--center"><span><Search size={22} /></span><h2>Page not found</h2><p>That dashboard section isn’t available.</p><button className="fd-primary-button" onClick={() => go('overview')}>Back to overview</button></div>}
      </main>
    </div>
    {dialog && <EntityDialog key={`${dialog.kind}-${dialog.item?.id || 'new'}`} kind={dialog.kind} farms={farms} item={dialog.item} parentId={dialog.parentId} onClose={closeDialog} onSave={save} />}
    {toast && <div className="fd-toast" role="status"><Check size={17} />{toast}</div>}
  </div>;
}

function sectionLabel(id: string) { return id === 'overview' ? 'Overview' : id === 'farms' ? 'Farms, zones & crops' : id === 'irrigation' ? 'Smart irrigation' : id === 'traceability' ? 'Farm ID & traceability' : id === 'buyers' ? 'Smart buyer discovery' : 'Dashboard'; }
function StatCard({ icon: Icon, label, value, tone, detail }: { icon: typeof Farm; label: string; value: number; tone: string; detail: string }) { return <div className="fd-stat-card"><span className={`fd-stat-icon fd-tone-${tone}`}><Icon size={19} /></span><div className="fd-stat-label">{label}</div><div className="fd-stat-value">{value}</div><div className="fd-stat-detail">{detail}</div></div>; }
function FeatureCard({ icon: Icon, tone, title, description, action, badge, onClick }: { icon: typeof Farm; tone: string; title: string; description: string; action?: string; badge: string; onClick?: () => void }) { return <article className={`fd-feature-card fd-feature-${tone}`}><div className="fd-feature-top"><span className="fd-feature-icon"><Icon size={20} /></span><span className={`fd-badge ${badge === 'AVAILABLE' ? 'fd-badge--live' : 'fd-badge--soon'}`}>{badge === 'AVAILABLE' && <span />} {badge}</span></div><h3>{title}</h3><p>{description}</p>{action && onClick && <button className="fd-feature-action" onClick={onClick}>{action}<ArrowRight size={15} /></button>}{!action && <div className="fd-feature-upcoming"><span>In the works</span><ArrowRight size={15} /></div>}</article>; }

function FarmManagement({ farms, loading, onAdd, onEdit, onDelete }: { farms: FarmRecord[]; loading: boolean; onAdd: (kind: EntityKind, parentId?: string) => void; onEdit: (kind: EntityKind, item: Entity) => void; onDelete: (kind: EntityKind, item: Entity) => void }) {
  const [tab, setTab] = useState<'farms' | 'zones' | 'crops'>('farms');
  const [selectedZone, setSelectedZone] = useState<ZoneView | null>(null);
  const [selectedFarm, setSelectedFarm] = useState<FarmRecord | null>(null);
  const zones = farms.flatMap((farm) => farm.zones.map((zone) => ({
    ...zone, farmName: farm.name, crops: farm.crops.filter((crop) => crop.zoneId === zone.id),
    plans: farm.irrigationPlans.filter((plan) => plan.zoneId === zone.id),
    recommendations: farm.irrigationRecommendations.filter((item) => item.plan?.zoneId === zone.id),
  })));
  const crops = farms.flatMap((farm) => farm.crops.map((crop) => ({ ...crop, farmName: farm.name, zoneName: farm.zones.find((zone) => zone.id === crop.zoneId)?.name || '' })));
  return <>
    <div className="fd-page-title-row"><div><div className="fd-eyebrow"><span className="fd-eyebrow-dot" /> FARM MANAGEMENT</div><h1>Farms, zones & crops</h1><p>Keep your farm locations and growing records organized.</p></div>{tab === 'farms' && <button className="fd-primary-button" onClick={() => onAdd('farm')}><Plus size={17} /> Add farm</button>}{tab === 'zones' && farms.length > 0 && <button className="fd-primary-button" onClick={() => onAdd('zone', farms[0].id)}><Plus size={17} /> Add zone</button>}{tab === 'crops' && farms.length > 0 && <button className="fd-primary-button" onClick={() => onAdd('crop')}><Plus size={17} /> Add crop</button>}</div>
    <div className="fd-manage-summary"><span className="fd-manage-summary-icon"><Sprout size={21} /></span><div><b>Your farm records, all in one place</b><p>Only you can view and manage these records. Add zones within a farm, then link crop records to the right area.</p></div><ShieldCheck size={18} /></div>
    <div className="fd-tabs" role="tablist" aria-label="Farm records">{(['farms', 'zones', 'crops'] as const).map((name) => <button key={name} role="tab" aria-selected={tab === name} className={tab === name ? 'is-active' : ''} onClick={() => setTab(name)}>{name[0].toUpperCase() + name.slice(1)}<span>{name === 'farms' ? farms.length : name === 'zones' ? zones.length : crops.length}</span></button>)}</div>
    {loading ? <div className="fd-loading"><LoaderCircle className="fd-spin" size={22} /> Loading records…</div> : tab === 'farms' ? <div className="fd-farm-grid">{farms.map((farm) => <FarmCard key={farm.id} farm={farm} onAddZone={() => onAdd('zone', farm.id)} onView={() => setSelectedFarm(farm)} onEdit={() => onEdit('farm', farm)} onDelete={() => onDelete('farm', farm)} />)}<button className="fd-add-farm-card" onClick={() => onAdd('farm')}><span><Plus size={22} /></span><strong>Add a farm</strong><small>Register another farm in your workspace</small></button></div>: tab === 'zones' ? <div className="fd-zone-grid">{zones.map((zone, index) => <ZoneCard key={zone.id} zoneNumber={index + 1} zone={zone} onView={() => setSelectedZone(zone)} onEdit={() => onEdit('zone', zone)} onDelete={() => onDelete('zone', zone)} />)}{farms.length > 0 && <button className="fd-add-zone-card" onClick={() => onAdd('zone', farms[0].id)}><span><Plus size={21} /></span><strong>Add a zone</strong><small>Organize another growing area</small></button>}{zones.length === 0 && farms.length === 0 && <EmptyState icon={Compass} title="Add a farm first" text="Zones are organized inside a farm. Add a farm before creating zones." action="Add a farm" onClick={() => onAdd('farm')} />}</div> : <div className="fd-record-list">{crops.map((crop) => <article className="fd-record-card" key={crop.id}><span className="fd-record-icon fd-tone-gold"><Wheat size={20} /></span><div className="fd-record-main"><div className="fd-record-title"><h3>{crop.name}{crop.variety ? <span className="fd-variety">{crop.variety}</span> : null}</h3><span className={'fd-crop-status fd-crop-status--' + crop.status.toLowerCase()}>{crop.status.toLowerCase()}</span></div><p><Farm size={14} />{crop.farmName}{crop.zoneName ? ' · ' + crop.zoneName : ''}</p>{crop.plantedAt && <div className="fd-record-meta"><span>Planted {formatDate(crop.plantedAt)}</span>{crop.expectedHarvest && <span>Expected harvest {formatDate(crop.expectedHarvest)}</span>}</div>}</div><div className="fd-record-actions"><button title="Edit crop" aria-label={'Edit ' + crop.name} onClick={() => onEdit('crop', crop)}><Pencil size={16} /></button><button title="Delete crop" aria-label={'Delete ' + crop.name} onClick={() => onDelete('crop', crop)}><Trash2 size={16} /></button></div></article>)}{crops.length === 0 && <EmptyState icon={Wheat} title="No crop records yet" text="Add crops to keep track of what is growing on each farm." action={farms.length ? 'Add a crop' : 'Add your first farm'} onClick={() => farms.length ? onAdd('crop') : onAdd('farm')} />}</div>}
    {selectedFarm && <div className="fd-dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setSelectedFarm(null)}><section className="fd-dialog fd-farm-details" role="dialog" aria-modal="true" aria-labelledby="farm-details-title"><div className="fd-dialog-head"><div><span className="fd-dialog-kicker">FARM DETAILS</span><h2 id="farm-details-title">{selectedFarm.name}</h2><p>Farm ID: {selectedFarm.publicFarmId}</p></div><button className="fd-icon-button" aria-label="Close farm details" onClick={() => setSelectedFarm(null)}>×</button></div><p><MapPin size={15} /> {[selectedFarm.city, selectedFarm.district, selectedFarm.state].filter(Boolean).join(', ') || 'Location not provided'}{selectedFarm.acreage ? ' · ' + selectedFarm.acreage + ' acres' : ''}</p><div className="fd-farm-detail-lists"><div><h3>Zones ({selectedFarm.zones.length})</h3>{selectedFarm.zones.length ? selectedFarm.zones.map((zone) => <p key={zone.id}>{zone.name}</p>) : <p>No zones recorded yet.</p>}<button className="fd-text-button" onClick={() => { setSelectedFarm(null); setTab('zones'); }}>View zones <ArrowRight size={14} /></button></div><div><h3>Linked crops ({selectedFarm.crops.length})</h3>{selectedFarm.crops.length ? selectedFarm.crops.map((crop) => <p key={crop.id}>{crop.name}</p>) : <p>No crops linked yet.</p>}<button className="fd-text-button" onClick={() => { setSelectedFarm(null); setTab('crops'); }}>View crops <ArrowRight size={14} /></button></div></div><div className="fd-form-actions"><button className="fd-secondary-button" onClick={() => { setSelectedFarm(null); onDelete('farm', selectedFarm); }}>Delete farm</button><button className="fd-primary-button" onClick={() => { setSelectedFarm(null); onEdit('farm', selectedFarm); }}>Edit farm</button></div></section></div>}
    {selectedZone && <div className="fd-dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setSelectedZone(null)}><section className="fd-dialog" role="dialog" aria-modal="true" aria-labelledby="zone-details-title"><div className="fd-dialog-head"><div><span className="fd-dialog-kicker">ZONE DETAILS · {selectedZone.farmName}</span><h2 id="zone-details-title">{selectedZone.name}</h2><p>Zone ID: {selectedZone.id}</p></div><button className="fd-icon-button" aria-label="Close zone details" onClick={() => setSelectedZone(null)}>×</button></div><p>Area: {selectedZone.acreage == null ? 'Not provided' : selectedZone.acreage + ' acres'}</p><h3>Crops</h3>{selectedZone.crops.length ? selectedZone.crops.map((crop) => <p key={crop.id}>{crop.name} · Crop status: {crop.status.toLowerCase()}</p>) : <p>No crop records are assigned to this zone.</p>}<div className="fd-form-actions"><button className="fd-secondary-button" onClick={() => { setSelectedZone(null); onDelete('zone', selectedZone); }}>Delete zone</button><button className="fd-primary-button" onClick={() => { setSelectedZone(null); onEdit('zone', selectedZone); }}>Edit zone</button></div></section></div>}
  </>;
}

function FarmCard({ farm, onAddZone, onView, onEdit, onDelete }: { farm: FarmRecord; onAddZone: () => void; onView: () => void; onEdit: () => void; onDelete: () => void }) {
  const location = [farm.city, farm.district, farm.state].filter(Boolean).join(', ');
  return <article className="fd-farm-card"><button className="fd-farm-image" onClick={onView} aria-label={'View details for ' + farm.name}><img src="/images/portal-farmer.jpg" alt="Agricultural landscape" loading="lazy" /><span><Farm size={15} /> Farm overview</span></button><div className="fd-farm-card-body"><div className="fd-farm-card-title"><div><span className="fd-farm-id-label">PERMANENT FARM ID</span><h3>{farm.name}</h3></div><span className="fd-farm-status"><i /> Registered</span></div><div className="fd-farm-id">{farm.publicFarmId}</div><p className="fd-farm-location"><MapPin size={15} />{location || 'Location not provided'}{farm.acreage ? ' · ' + farm.acreage + ' acres' : ''}</p><div className="fd-farm-counts"><div><Compass size={16} /><span><b>{farm.zones.length}</b> {farm.zones.length === 1 ? 'zone' : 'zones'}</span></div><div><Wheat size={16} /><span><b>{farm.crops.length}</b> {farm.crops.length === 1 ? 'linked crop' : 'linked crops'}</span></div></div><div className="fd-farm-actions"><button className="fd-secondary-button" onClick={onView}><Eye size={14} /> View details</button><button className="fd-icon-action" aria-label={'Add zone to ' + farm.name} onClick={onAddZone}><Plus size={15} /><span>Zone</span></button><button className="fd-icon-action" aria-label={'Edit ' + farm.name} onClick={onEdit}><Pencil size={15} /><span>Edit</span></button><button className="fd-icon-action fd-icon-action--delete" aria-label={'Delete ' + farm.name} onClick={onDelete}><Trash2 size={15} /><span>Delete</span></button></div></div></article>;
}
type ZoneView = Zone & { farmName: string; crops: Crop[]; plans: IrrigationPlanSummary[]; recommendations: WeatherReadingSummary[] };
function ZoneCard({ zone, zoneNumber, onView, onEdit, onDelete }: { zone: ZoneView; zoneNumber: number; onView: () => void; onEdit: () => void; onDelete: () => void }) {
  const formatReading = (weatherValue: number | null | undefined, enteredValue: number | null | undefined, suffix: string) => weatherValue != null
    ? { value: Number(weatherValue.toFixed(1)) + suffix, source: 'Weather model estimate' }
    : enteredValue != null ? { value: Number(enteredValue.toFixed(1)) + suffix, source: 'Farmer-entered plan input' }
      : { value: 'Unavailable', source: 'No saved reading' };
  const crops = zone.crops.length ? zone.crops : [null];
  const latestPlan = zone.plans[0];
  const latestWeather = latestPlan ? zone.recommendations.find((item) => item.planId === latestPlan.id) : undefined;
  const temperature = formatReading(latestWeather?.currentTemperatureC, latestPlan?.temperatureC, ' °C');
  const humidity = formatReading(latestWeather?.currentHumidityPct, latestPlan?.humidityPct, '%');
  return <article className="fd-zone-card"><div className="fd-zone-card-head"><span className="fd-zone-mark"><Compass size={18} /></span><div><span>{zone.farmName}</span><h3>{zone.name}</h3><small className="fd-zone-number">ZONE {String(zoneNumber).padStart(2, '0')}</small></div><span className="fd-zone-area">{zone.acreage == null ? 'Area not set' : zone.acreage + ' acres'}</span></div><div className="fd-zone-id">Zone ID · {zone.id}</div><div className="fd-zone-crops">{zone.crops.length ? zone.crops.map((crop) => <div className="fd-zone-crop" key={crop.id}><span className="fd-crop-thumb" aria-hidden="true">{cropThumbnail(crop.name)}</span><span><b>{crop.name}</b>{crop.variety && <small>{crop.variety}</small>}</span><em>{crop.status.toLowerCase()}</em></div>) : <div className="fd-zone-no-crop"><Sprout size={16} /> No crop is linked to this zone</div>}</div><div className="fd-zone-metrics">{crops.map((crop, index) => { const plan = crop ? zone.plans.find((item) => item.cropId === crop.id) || latestPlan : latestPlan; const weather = plan ? zone.recommendations.find((item) => item.planId === plan.id) : undefined; const temp = formatReading(weather?.currentTemperatureC, plan?.temperatureC, ' °C'); const humid = formatReading(weather?.currentHumidityPct, plan?.humidityPct, '%'); return <div className="fd-zone-metric-row" key={crop?.id || plan?.id || index}><div className="fd-zone-metric-title">{crop?.name || plan?.cropName || 'Zone readings'}</div><div className="fd-zone-metric-grid"><MetricCell icon={<Sprout size={14} />} label="Growth stage" value={plan ? plan.growthStage.replace(/_/g, ' ').toLowerCase() : 'Unavailable'} source={plan ? 'Saved irrigation plan' : 'No saved plan'} /><MetricCell icon={<Thermometer size={14} />} label="Temperature" value={temp.value} source={temp.source} /><MetricCell icon={<Droplets size={14} />} label="Atmospheric humidity" value={humid.value} source={humid.source} /><MetricCell icon={<Droplets size={14} />} label="Soil moisture" value={plan ? plan.currentMoisturePct + '%' : 'Unavailable'} source={plan ? 'Farmer-entered plan input' : 'No saved reading'} /><MetricCell icon={<Sprout size={14} />} label="Irrigation method" value={plan ? irrigationMethodLabel(plan) : 'Unavailable'} source={plan ? 'Saved irrigation plan' : 'No saved plan'} /></div>{weather && <small className="fd-weather-age"><Clock3 size={12} /> Weather model updated {formatDateTime(weather.weatherUpdatedAt)}</small>}</div>; })}</div><div className="fd-zone-actions"><button className="fd-secondary-button" onClick={onView}><Eye size={14} /> View details</button><button className="fd-icon-action" aria-label={'Edit zone ' + zone.name} onClick={onEdit}><Pencil size={15} /><span>Edit</span></button><button className="fd-icon-action fd-icon-action--delete" aria-label={'Delete zone ' + zone.name} onClick={onDelete}><Trash2 size={15} /><span>Delete</span></button></div></article>;
}
function cropThumbnail(name: string) { const crop = name.toLocaleLowerCase(); if (crop.includes('tomato')) return '🍅'; if (crop.includes('maize') || crop.includes('corn')) return '🌽'; if (crop.includes('rice')) return '🌾'; if (crop.includes('potato')) return '🥔'; if (crop.includes('onion')) return '🧅'; if (crop.includes('chilli') || crop.includes('pepper')) return '🌶️'; if (crop.includes('mango')) return '🥭'; if (crop.includes('banana')) return '🍌'; if (crop.includes('apple')) return '🍎'; return <Wheat size={18} />; }
function MetricCell({ icon, label, value, source }: { icon: React.ReactNode; label: string; value: string; source: string }) { return <div className="fd-zone-metric"><span>{icon}{label}</span><b>{value}</b><small>{source}</small></div>; }
function irrigationMethodLabel(plan: IrrigationPlanSummary) { return plan.method === 'CUSTOM' ? plan.customMethod || 'Custom method' : plan.method.replace(/_/g, ' ').toLowerCase(); }
function formatDateTime(value: string) { return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)); }

function formatDate(value: string) { return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value)); }
function EmptyState({ icon: Icon, title, text, action, onClick }: { icon: typeof Farm; title: string; text: string; action: string; onClick: () => void }) { return <div className="fd-empty"><span><Icon size={22} /></span><h2>{title}</h2><p>{text}</p><button className="fd-secondary-button" onClick={onClick}><Plus size={15} />{action}</button></div>; }

function EntityDialog({ kind, farms, item, parentId, onClose, onSave }: { kind: EntityKind; farms: FarmRecord[]; item?: Entity; parentId?: string; onClose: () => void; onSave: (kind: EntityKind, payload: Record<string, unknown>, item?: Entity, parentId?: string) => Promise<void> }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const farm = item && 'farmId' in item ? farms.find((entry) => entry.id === item.farmId) : undefined;
  const [selectedFarm, setSelectedFarm] = useState(parentId || farm?.id || farms[0]?.id || '');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('');
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) || '').trim();
    const num = (name: string) => text(name) ? Number(text(name)) : null;
    let payload: Record<string, unknown>;
    if (kind === 'farm') payload = { name: text('name'), city: text('city') || null, district: text('district') || null, state: text('state') || null, acreage: num('acreage') };
    else if (kind === 'zone') payload = { name: text('name'), acreage: num('acreage') };
    else payload = { farmId: selectedFarm, zoneId: text('zoneId') || null, name: text('name'), variety: text('variety') || null, plantedAt: text('plantedAt') ? new Date(`${text('plantedAt')}T00:00:00.000Z`).toISOString() : null, expectedHarvest: text('expectedHarvest') ? new Date(`${text('expectedHarvest')}T00:00:00.000Z`).toISOString() : null, status: text('status') || 'PLANNED' };
    setSaving(true);
    try { await onSave(kind, payload, item, selectedFarm || parentId); }
    catch (err) { setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Could not save these details.'); }
    finally { setSaving(false); }
  }
  const crop = kind === 'crop' ? item as Crop | undefined : undefined;
  const zone = kind === 'zone' ? item as Zone | undefined : undefined;
  const farmItem = kind === 'farm' ? item as FarmRecord | undefined : undefined;
  const selectedFarmRecord = farms.find((entry) => entry.id === selectedFarm);
  const zones = selectedFarmRecord?.zones || [];
  return <div className="fd-dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="fd-dialog" role="dialog" aria-modal="true" aria-labelledby="fd-dialog-title"><div className="fd-dialog-head"><div><span className="fd-dialog-kicker">FARM WORKSPACE</span><h2 id="fd-dialog-title">{item ? 'Edit' : 'Add'} {kind}</h2><p>Details are saved securely to your farmer account.</p></div><button className="fd-icon-button" onClick={onClose} aria-label="Close form"><X size={19} /></button></div>{error && <div className="fd-alert" role="alert">{error}</div>}
    <form className="fd-form" onSubmit={(event) => void submit(event)}>
      {kind === 'farm' && <><Field label="Farm name" name="name" required defaultValue={farmItem?.name || ''} placeholder="e.g. Green Valley Farm" maxLength={120} /><div className="fd-form-grid"><Field label="City / town" name="city" defaultValue={farmItem?.city || ''} placeholder="Your city" maxLength={80} /><Field label="District" name="district" defaultValue={farmItem?.district || ''} placeholder="Your district" maxLength={80} /><Field label="State" name="state" defaultValue={farmItem?.state || ''} placeholder="Your state" maxLength={80} /><Field label="Farm size (acres)" name="acreage" type="number" min="0.01" step="0.01" defaultValue={farmItem?.acreage ?? ''} placeholder="Optional" /></div></>}
      {kind === 'zone' && <><label className="fd-field"><span>Farm</span><select value={selectedFarm} onChange={(event) => setSelectedFarm(event.target.value)} required>{farms.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label><Field label="Zone name" name="name" required defaultValue={zone?.name || ''} placeholder="e.g. North Field" maxLength={100} /><Field label="Zone size (acres)" name="acreage" type="number" min="0.01" step="0.01" defaultValue={zone?.acreage ?? ''} placeholder="Optional" /></>}
      {kind === 'crop' && <><label className="fd-field"><span>Farm</span><select required disabled={Boolean(item)} value={selectedFarm} onChange={(event) => setSelectedFarm(event.target.value)}>{farms.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label><label className="fd-field"><span>Zone <small>Optional</small></span><select name="zoneId" defaultValue={crop?.zoneId || ''}><option value="">No zone selected</option>{zones.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label><div className="fd-form-grid"><Field label="Crop name" name="name" required defaultValue={crop?.name || ''} placeholder="e.g. Tomato" maxLength={100} /><Field label="Variety" name="variety" defaultValue={crop?.variety || ''} placeholder="Optional" maxLength={100} /><Field label="Planting date" name="plantedAt" type="date" defaultValue={crop?.plantedAt?.slice(0, 10) || ''} /><Field label="Expected harvest" name="expectedHarvest" type="date" defaultValue={crop?.expectedHarvest?.slice(0, 10) || ''} /></div><label className="fd-field"><span>Status</span><select name="status" defaultValue={crop?.status || 'PLANNED'}><option value="PLANNED">Planned</option><option value="GROWING">Growing</option><option value="HARVESTED">Harvested</option></select></label></>}
      <div className="fd-form-actions"><button type="button" className="fd-secondary-button" onClick={onClose}>Cancel</button><button className="fd-primary-button" type="submit" disabled={saving}>{saving && <LoaderCircle className="fd-spin" size={16} />}{saving ? 'Saving…' : item ? 'Save changes' : `Add ${kind}`}</button></div>
    </form></section></div>;
}
function Field({ label, name, type = 'text', required = false, defaultValue, placeholder, maxLength, min, step }: { label: string; name: string; type?: string; required?: boolean; defaultValue?: string | number; placeholder?: string; maxLength?: number; min?: string; step?: string }) { return <label className="fd-field"><span>{label}{required && <i> *</i>}</span><input name={name} type={type} required={required} defaultValue={defaultValue} placeholder={placeholder} maxLength={maxLength} min={min} step={step} /></label>; }

export function BuyerDashboard() {
  const { user, logout } = useAuth();
  return <SimpleDashboard role="Business Buyer" name={user?.fullName || 'Buyer'} email={user?.email || ''} onLogout={() => void logout()} />;
}
export function ConsumerDashboard() {
  const { user, logout } = useAuth();
  return <SimpleDashboard role="Consumer" name={user?.fullName || 'Consumer'} email={user?.email || ''} onLogout={() => void logout()} />;
}
function SimpleDashboard({ role, name, email, onLogout }: { role: string; name: string; email: string; onLogout: () => void }) { return <div className="min-h-screen bg-stone-50"><header className="border-b border-stone-200 bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4"><BrandLogo /><div className="flex items-center gap-4"><span className="text-sm font-medium text-stone-700">{name}</span><button onClick={onLogout} className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700"><LogOut className="h-3.5 w-3.5" /> Sign out</button></div></div></header><main className="mx-auto max-w-6xl px-4 py-8"><div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"><h1 className="text-2xl font-bold text-stone-900">{role} Dashboard</h1><p className="mt-1 text-sm text-stone-600">Authenticated as <b>{email}</b></p><p className="mt-5 text-sm text-stone-600">Your {role.toLowerCase()} workspace is ready.</p></div></main></div>; }

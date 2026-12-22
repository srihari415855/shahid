import { useEffect, useState } from 'react';
import { LoaderCircle, Mail, MapPin, Pencil, Phone, Plus, Trash2, Users } from 'lucide-react';
import { apiFetch, ApiError } from '../api/client';

interface Farm { id: string; name: string; crops: { id: string; name: string }[] }
interface Buyer { id: string; name: string; businessName: string | null; buyerCategory: string | null; contactPerson: string | null; location: string | null; interestedCrops: string[]; matchedCrops: string[]; minQuantity: number | null; maxQuantity: number | null; preferredUnit: string | null; verificationStatus: string; email: string | null; phone: string | null; emailVerified: boolean; phoneVerified: boolean }
interface Batch { id: string; batchId: string; cropName: string }
interface Transaction { id: string; buyerId: string; farmId: string; cropId: string | null; cropBatchId: string | null; quantity: number; quantityUnit: string | null; agreedPrice: number | null; currency: string | null; transactionDate: string; status: 'PENDING' | 'COMPLETED' | 'CANCELLED'; notes: string | null; buyer: { fullName: string; email: string; buyerProfile: { businessName: string | null } | null }; farm: { name: string }; crop: { name: string } | null; batch: { batchId: string; cropName: string } | null }
type TransactionDraft = Omit<Transaction, 'id' | 'buyer' | 'farm' | 'crop' | 'batch'>;

export function FarmerBuyerDiscovery({ farms }: { farms: Farm[] }) {
  const [crops, setCrops] = useState<string[]>([]);
  const [buyers, setBuyers] = useState<Buyer[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [cropFilter, setCropFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedFarm, setSelectedFarm] = useState(farms[0]?.id || '');
  const [preferredBuyerId, setPreferredBuyerId] = useState('');
  const [selectedCropId, setSelectedCropId] = useState('');
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [batches, setBatches] = useState<Batch[]>([]);

  async function loadDiscovery() {
    setLoading(true); setError('');
    try {
      const query = new URLSearchParams();
      if (cropFilter) query.set('crop', cropFilter);
      if (locationFilter.trim()) query.set('location', locationFilter.trim());
      const [discovery, records] = await Promise.all([
        apiFetch<{ crops: string[]; buyers: Buyer[] }>(`/api/farmer/buyers?${query.toString()}`),
        apiFetch<{ transactions: Transaction[] }>('/api/farmer/transactions'),
      ]);
      setCrops(discovery.crops); setBuyers(discovery.buyers); setTransactions(records.transactions);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load buyer information.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { void loadDiscovery(); }, [cropFilter, locationFilter]);
  useEffect(() => { if (!selectedFarm && farms[0]) setSelectedFarm(farms[0].id); }, [farms, selectedFarm]);
  useEffect(() => {
    if (!selectedFarm || !formOpen) { setBatches([]); return; }
    apiFetch<{ batches: Batch[] }>(`/api/farmer/farms/${selectedFarm}/batches`).then((data) => setBatches(data.batches)).catch(() => setBatches([]));
  }, [selectedFarm, formOpen]);

  async function saveTransaction(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); const form = new FormData(event.currentTarget); const value = (key: string) => String(form.get(key) || '').trim();
    const quantity = Number(value('quantity')); const price = value('agreedPrice');
    const payload: Partial<TransactionDraft> = {
      buyerId: value('buyerId'), farmId: value('farmId'), cropId: value('cropId') || null, cropBatchId: value('cropBatchId') || null,
      quantity, quantityUnit: value('quantityUnit') || null, agreedPrice: price ? Number(price) : null,
      currency: price ? (value('currency') || null) : null,
      transactionDate: value('transactionDate') ? new Date(`${value('transactionDate')}T00:00:00.000Z`).toISOString() : new Date().toISOString(),
      status: value('status') as Transaction['status'], notes: value('notes') || null,
    };
    setSaving(true);
    try {
      await apiFetch(editing ? `/api/farmer/transactions/${editing.id}` : '/api/farmer/transactions', { method: editing ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
      setFormOpen(false); setEditing(null); await loadDiscovery();
    } catch (err) { setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Could not save transaction.'); }
    finally { setSaving(false); }
  }
  async function deleteTransaction(record: Transaction) {
    if (!window.confirm('Delete this transaction record?')) return;
    try { await apiFetch(`/api/farmer/transactions/${record.id}`, { method: 'DELETE' }); await loadDiscovery(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not delete transaction.'); }
  }
  function openNew(buyer?: Buyer) { setEditing(null); setPreferredBuyerId(buyer?.id || ''); setSelectedCropId(''); setSelectedBatchId(''); setSelectedFarm(farms[0]?.id || ''); setFormOpen(true); }
  function openEdit(record: Transaction) { setEditing(record); setPreferredBuyerId(record.buyerId); setSelectedCropId(record.cropId || ''); setSelectedBatchId(record.cropBatchId || ''); setSelectedFarm(record.farmId); setFormOpen(true); }
  const selectedFarmRecord = farms.find((farm) => farm.id === selectedFarm);

  return <>
    <div className="fd-page-title-row"><div><div className="fd-eyebrow"><span className="fd-eyebrow-dot" /> SMART BUYER DISCOVERY</div><h1>Buyers & transaction records</h1><p>Find registered buyers interested in your crops and keep your own transaction history.</p></div><button className="fd-primary-button" onClick={() => openNew()} disabled={!farms.length}><Plus size={17} /> Record transaction</button></div>
    {error && <div role="alert" className="fd-alert">{error}<button onClick={() => void loadDiscovery()}>Try again</button></div>}
    <div className="fd-section-heading"><div><h2>Relevant registered buyers</h2><p>Only active buyer accounts with verified email and matching crop interests are listed.</p></div></div>
    <div className="fd-form-grid" style={{ maxWidth: 700, marginBottom: 18 }}><label className="fd-field"><span>Filter by your crop</span><select value={cropFilter} onChange={(event) => setCropFilter(event.target.value)}><option value="">All your registered crops</option>{crops.map((crop) => <option value={crop} key={crop}>{crop}</option>)}</select></label><label className="fd-field"><span>Buyer location contains</span><input value={locationFilter} onChange={(event) => setLocationFilter(event.target.value)} maxLength={120} placeholder="City, district, or region" /></label></div>
    {loading ? <div className="fd-loading"><LoaderCircle className="fd-spin" size={22} /> Finding matching buyers…</div> : buyers.length ? <div className="fd-record-list">{buyers.map((buyer) => <article className="fd-record-card" key={buyer.id}><span className="fd-record-icon fd-tone-gold"><Users size={20} /></span><div className="fd-record-main"><div className="fd-record-title"><h3>{buyer.businessName || 'Business name not provided'}</h3><span className="fd-record-status">{buyer.verificationStatus === 'PLATFORM_VERIFIED' ? 'Platform verified' : 'Email verified · profile not platform verified'}</span></div><p><strong>{buyer.name}</strong>{buyer.contactPerson ? ` · Contact: ${buyer.contactPerson}` : ''}{buyer.buyerCategory ? ` · ${buyer.buyerCategory.toLowerCase()}` : ''}</p>{buyer.location && <p><MapPin size={14} />{buyer.location}</p>}<div className="fd-record-meta"><span>Interested in: {buyer.interestedCrops.join(', ')}</span><span>Matches your crop: {buyer.matchedCrops.join(', ')}</span>{(buyer.minQuantity != null || buyer.maxQuantity != null) && <span>Quantity range: {buyer.minQuantity ?? '—'}–{buyer.maxQuantity ?? '—'} {buyer.preferredUnit || ''}</span>}</div><div className="fd-record-actions" style={{ justifyContent: 'flex-start', marginTop: 10 }}>{buyer.email && <a className="fd-secondary-button" href={`mailto:${buyer.email}`}><Mail size={15} /> Email {buyer.email}</a>}{buyer.phone && <a className="fd-secondary-button" href={`tel:${buyer.phone}`}><Phone size={15} /> Call {buyer.phone}</a>}{!buyer.email && !buyer.phone && <span>No verified contact details available.</span>}<button className="fd-primary-button" onClick={() => openNew(buyer)} disabled={!farms.length}>Record transaction</button></div></div></article>)}</div> : <div className="fd-empty"><span><Users size={22} /></span><h2>{!crops.length ? 'Add crop records to discover relevant buyers' : 'No matching verified buyers yet'}</h2><p>{!crops.length ? 'Buyer matching uses crop types already saved in your farm records. No demonstration businesses or contact details are shown.' : 'There are no active, email-verified buyer profiles matching these crops and filters. Try another location or check back later.'}</p></div>}
    <div className="fd-section-heading"><div><h2>Your transaction records</h2><p>These are private records managed by your farmer account.</p></div></div>
    <div className="fd-record-list">{transactions.map((record) => <article className="fd-record-card" key={record.id}><span className="fd-record-icon fd-tone-green">T</span><div className="fd-record-main"><div className="fd-record-title"><h3>{record.buyer.buyerProfile?.businessName || record.buyer.fullName}</h3><span className="fd-crop-status">{record.status.toLowerCase()}</span></div><p>{record.crop?.name || record.batch?.cropName || 'Crop not selected'}{record.batch ? ` · ${record.batch.batchId}` : ''} · {record.quantity} {record.quantityUnit || 'units'}{record.agreedPrice != null ? ` · ${record.agreedPrice} ${record.currency || ''}` : ''}</p><div className="fd-record-meta"><span>{record.farm.name}</span><span>{new Date(record.transactionDate).toLocaleDateString()}</span>{record.notes && <span>{record.notes}</span>}</div></div><div className="fd-record-actions"><button title="Edit transaction" aria-label="Edit transaction" onClick={() => openEdit(record)}><Pencil size={16} /></button><button title="Delete transaction" aria-label="Delete transaction" onClick={() => void deleteTransaction(record)}><Trash2 size={16} /></button></div></article>)}{!transactions.length && <div className="fd-empty"><span><Plus size={22} /></span><h2>No transaction records yet</h2><p>Create a record when you have an agreement. This does not send an enquiry or confirm a sale.</p><button className="fd-secondary-button" disabled={!farms.length} onClick={() => openNew()}><Plus size={15} /> Record transaction</button></div>}</div>
    {formOpen && <div className="fd-dialog-backdrop"><section className="fd-dialog" role="dialog" aria-modal="true" aria-labelledby="transaction-title"><div className="fd-dialog-head"><div><span className="fd-dialog-kicker">PRIVATE FARM RECORD</span><h2 id="transaction-title">{editing ? 'Edit transaction' : 'Record transaction'}</h2><p>Saving records details only. It does not contact the buyer.</p></div><button className="fd-icon-button" onClick={() => setFormOpen(false)} aria-label="Close form">×</button></div><form key={editing?.id || `new-${preferredBuyerId}`} className="fd-form" onSubmit={(event) => void saveTransaction(event)}><label className="fd-field"><span>Buyer *</span><select name="buyerId" required defaultValue={preferredBuyerId}><option value="" disabled>Select a registered buyer</option>{editing && !buyers.some((buyer) => buyer.id === editing.buyerId) && <option value={editing.buyerId}>{editing.buyer.buyerProfile?.businessName || editing.buyer.fullName}</option>}{buyers.map((buyer) => <option value={buyer.id} key={buyer.id}>{buyer.businessName || buyer.name} — {buyer.matchedCrops.join(', ')}</option>)}</select></label><label className="fd-field"><span>Farm *</span><select name="farmId" required value={selectedFarm} onChange={(event) => { setSelectedFarm(event.target.value); setSelectedCropId(''); setSelectedBatchId(''); }}>{farms.map((farm) => <option value={farm.id} key={farm.id}>{farm.name}</option>)}</select></label><div className="fd-form-grid"><label className="fd-field"><span>Crop</span><select name="cropId" value={selectedCropId} onChange={(event) => setSelectedCropId(event.target.value)}><option value="">No crop selected</option>{(selectedFarmRecord?.crops || []).map((crop) => <option value={crop.id} key={crop.id}>{crop.name}</option>)}</select></label><label className="fd-field"><span>Batch</span><select name="cropBatchId" value={selectedBatchId} onChange={(event) => setSelectedBatchId(event.target.value)}><option value="">No batch selected</option>{batches.map((batch) => <option value={batch.id} key={batch.id}>{batch.cropName} · {batch.batchId}</option>)}</select></label><label className="fd-field"><span>Quantity *</span><input type="number" name="quantity" required min="0.01" max="1000000000" step="any" defaultValue={editing?.quantity ?? ''} /></label><label className="fd-field"><span>Quantity unit</span><input name="quantityUnit" maxLength={24} placeholder="kg, crates…" defaultValue={editing?.quantityUnit || ''} /></label><label className="fd-field"><span>Agreed price <small>Optional</small></span><input type="number" name="agreedPrice" min="0.01" max="1000000000000" step="any" defaultValue={editing?.agreedPrice ?? ''} /></label><label className="fd-field"><span>Currency code <small>Optional, e.g. INR</small></span><input name="currency" minLength={3} maxLength={3} pattern="[A-Za-z]{3}" defaultValue={editing?.currency || ''} /></label><label className="fd-field"><span>Transaction date</span><input name="transactionDate" type="date" defaultValue={editing?.transactionDate?.slice(0, 10) || new Date().toISOString().slice(0, 10)} /></label><label className="fd-field"><span>Status</span><select name="status" defaultValue={editing?.status || 'PENDING'}><option value="PENDING">Pending</option><option value="COMPLETED">Completed</option><option value="CANCELLED">Cancelled</option></select></label></div><label className="fd-field"><span>Notes</span><textarea name="notes" maxLength={1000} rows={3} defaultValue={editing?.notes || ''} /></label><div className="fd-form-actions"><button type="button" className="fd-secondary-button" onClick={() => setFormOpen(false)}>Cancel</button><button className="fd-primary-button" disabled={saving || !buyers.length || !farms.length}>{saving && <LoaderCircle className="fd-spin" size={16} />}{saving ? 'Saving…' : editing ? 'Save changes' : 'Save transaction'}</button></div></form></section></div>}
  </>;
}

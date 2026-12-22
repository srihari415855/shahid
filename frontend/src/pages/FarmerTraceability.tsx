import { useEffect, useState } from 'react';
import { Download, LoaderCircle, Plus, QrCode, Trash2, Pencil, ShieldCheck } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { apiFetch, ApiError } from '../api/client';

interface Farm { id: string; publicFarmId: string; name: string; city: string | null; district: string | null; state: string | null; traceabilityPublic: boolean; crops: { id: string; name: string }[] }
interface Batch { id: string; batchId: string; farmId: string; cropId: string | null; cropName: string; plantedAt: string | null; expectedHarvest: string | null; actualHarvest: string | null; quantity: number | null; quantityUnit: string | null; status: 'PLANNED' | 'GROWING' | 'HARVESTED' | 'ARCHIVED'; notes: string | null; publiclyApproved: boolean }
type BatchDraft = Omit<Batch, 'id' | 'batchId' | 'farmId'>;

export function FarmerTraceability({ farms, onRefresh }: { farms: Farm[]; onRefresh: () => Promise<void> }) {
  const [farmId, setFarmId] = useState(farms[0]?.id || '');
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Batch | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const farm = farms.find((item) => item.id === farmId);
  const viteEnv = (import.meta as ImportMeta & { env?: { PROD?: boolean; VITE_PUBLIC_APP_URL?: string } }).env;
  const configuredPublicOrigin = viteEnv?.PROD ? viteEnv.VITE_PUBLIC_APP_URL?.trim() : '';
  const publicOrigin = configuredPublicOrigin ? new URL(configuredPublicOrigin).origin : window.location.origin;
  const publicUrl = farm ? `${publicOrigin}/traceability/${encodeURIComponent(farm.publicFarmId)}` : '';

  async function loadBatches(id = farmId) {
    if (!id) { setBatches([]); return; }
    setLoading(true); setError('');
    try { setBatches((await apiFetch<{ batches: Batch[] }>(`/api/farmer/farms/${id}/batches`)).batches); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load crop batches.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { if (!farmId && farms[0]) setFarmId(farms[0].id); }, [farms, farmId]);
  useEffect(() => { void loadBatches(); }, [farmId]);

  async function setPublic(enabled: boolean) {
    if (!farm) return;
    setError('');
    try { await apiFetch(`/api/farmer/farms/${farm.id}`, { method: 'PATCH', body: JSON.stringify({ traceabilityPublic: enabled }) }); await onRefresh(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not update public visibility.'); }
  }
  async function saveBatch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!farm) return;
    const form = new FormData(event.currentTarget); const val = (key: string) => String(form.get(key) || '').trim();
    const iso = (key: string) => val(key) ? new Date(`${val(key)}T00:00:00.000Z`).toISOString() : null;
    const qty = val('quantity');
    const payload: Partial<BatchDraft> = {
      cropId: val('cropId') || null, cropName: val('cropName'), plantedAt: iso('plantedAt'), expectedHarvest: iso('expectedHarvest'), actualHarvest: iso('actualHarvest'),
      quantity: qty ? Number(qty) : null, quantityUnit: val('quantityUnit') || null, status: val('status') as Batch['status'], notes: val('notes') || null,
      publiclyApproved: form.get('publiclyApproved') === 'on',
    };
    setSaving(true); setError('');
    try {
      await apiFetch(editing ? `/api/farmer/batches/${editing.id}` : `/api/farmer/farms/${farm.id}/batches`, { method: editing ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
      setFormOpen(false); setEditing(null); await loadBatches();
    } catch (err) { setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Could not save this batch.'); }
    finally { setSaving(false); }
  }
  async function removeBatch(batch: Batch) {
    if (!window.confirm(`Delete batch ${batch.batchId}? This removes its history record.`)) return;
    try { await apiFetch(`/api/farmer/batches/${batch.id}`, { method: 'DELETE' }); await loadBatches(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not delete this batch.'); }
  }
  function openEdit(batch: Batch) { setEditing(batch); setFormOpen(true); }
  function openNew() { setEditing(null); setFormOpen(true); }
  function downloadQr() {
    const svg = document.querySelector<SVGSVGElement>('[data-farm-qr="true"]');
    if (!svg || !farm) return;
    const source = new XMLSerializer().serializeToString(svg);
    const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `AGROVERSE-${farm.publicFarmId}.svg`;
    document.body.appendChild(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const dateInput = (value: string | null) => value?.slice(0, 10) || '';

  return <>
    <div className="fd-page-title-row"><div><div className="fd-eyebrow"><span className="fd-eyebrow-dot" /> FARM ID & TRACEABILITY</div><h1>Farm identity & crop batches</h1><p>Permanent farm links and a useful harvest history, managed by you.</p></div>{farm && <button className="fd-primary-button" onClick={openNew}><Plus size={17} /> Add crop batch</button>}</div>
    {error && <div role="alert" className="fd-alert">{error}<button onClick={() => void loadBatches()}>Try again</button></div>}
    {!farms.length ? <div className="fd-empty"><span><QrCode size={22} /></span><h2>Add a farm to get started</h2><p>Each farm receives a permanent Farm ID and traceability link.</p></div> : <>
      <label className="fd-field" style={{ maxWidth: 420, margin: '0 0 18px' }}><span>Farm</span><select value={farmId} onChange={(event) => setFarmId(event.target.value)}>{farms.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      {farm && <>
        <section className="fd-manage-summary" aria-label="Farm identity"><span className="fd-manage-summary-icon"><QrCode size={21} /></span><div><b>{farm.name}</b><p>Permanent Farm ID: <strong>{farm.publicFarmId}</strong></p><p>QR destination: <a href={publicUrl} target="_blank" rel="noreferrer">{publicUrl}</a></p><label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}><input type="checkbox" checked={farm.traceabilityPublic} onChange={(event) => void setPublic(event.target.checked)} /> Make this farm page public</label><small>Only farm name, location and individually approved batches appear publicly.</small></div><ShieldCheck size={18} /></section>
        <section className="fd-record-card" style={{ marginTop: 14, alignItems: 'center' }}><QRCodeSVG data-farm-qr="true" value={publicUrl} size={128} includeMargin title={`${farm.name} farm traceability QR code`} /><div className="fd-record-main"><h3>Permanent farm QR code</h3><p>The QR content is generated locally from this farm’s permanent ID and remains the same when you reopen this page.</p><button type="button" className="fd-secondary-button" onClick={downloadQr}><Download size={16} /> Download QR image</button></div></section>
        <div className="fd-section-heading"><div><h2>Crop batch history</h2><p>Current and previous batches stay attached to this farm.</p></div></div>
        {loading ? <div className="fd-loading"><LoaderCircle className="fd-spin" size={22} /> Loading crop batches…</div> : <div className="fd-record-list">{batches.map((batch) => <article className="fd-record-card" key={batch.id}><span className="fd-record-icon fd-tone-gold">{batch.status === 'HARVESTED' ? '✓' : 'B'}</span><div className="fd-record-main"><div className="fd-record-title"><h3>{batch.cropName}</h3><span className="fd-crop-status">{batch.status.toLowerCase()}</span></div><p>{batch.batchId}{batch.quantity != null ? ` · ${batch.quantity} ${batch.quantityUnit || 'units'}` : ''}</p><div className="fd-record-meta"><span>Planted {batch.plantedAt ? new Date(batch.plantedAt).toLocaleDateString() : 'not set'}</span><span>{batch.actualHarvest ? `Harvested ${new Date(batch.actualHarvest).toLocaleDateString()}` : batch.expectedHarvest ? `Expected ${new Date(batch.expectedHarvest).toLocaleDateString()}` : 'Harvest date not set'}</span></div><small>Public listing: {batch.publiclyApproved && farm.traceabilityPublic ? 'approved' : 'private'}</small></div><div className="fd-record-actions"><button title="Edit batch" aria-label={`Edit ${batch.batchId}`} onClick={() => openEdit(batch)}><Pencil size={16} /></button><button title="Delete batch" aria-label={`Delete ${batch.batchId}`} onClick={() => void removeBatch(batch)}><Trash2 size={16} /></button></div></article>)}{!batches.length && <div className="fd-empty"><span><Plus size={22} /></span><h2>No crop batches yet</h2><p>Add a batch to build a crop history for this farm.</p><button className="fd-secondary-button" onClick={openNew}><Plus size={15} /> Add first batch</button></div>}</div>}
      </>}
    </>}
    {farm && formOpen && <div className="fd-dialog-backdrop"><section className="fd-dialog" role="dialog" aria-modal="true" aria-labelledby="batch-title"><div className="fd-dialog-head"><div><span className="fd-dialog-kicker">CROP HISTORY</span><h2 id="batch-title">{editing ? 'Edit crop batch' : 'Add crop batch'}</h2><p>Batch ID is generated once and stays stable.</p></div><button className="fd-icon-button" onClick={() => setFormOpen(false)} aria-label="Close form">×</button></div><form className="fd-form" onSubmit={(event) => void saveBatch(event)}><label className="fd-field"><span>Crop name *</span><input name="cropName" required minLength={2} maxLength={100} defaultValue={editing?.cropName || ''} list="farm-crop-options" /></label><datalist id="farm-crop-options">{farm.crops.map((crop) => <option key={crop.id} value={crop.name} />)}</datalist><label className="fd-field"><span>Existing crop record <small>Optional</small></span><select name="cropId" defaultValue={editing?.cropId || ''}><option value="">No linked crop</option>{farm.crops.map((crop) => <option key={crop.id} value={crop.id}>{crop.name}</option>)}</select></label><div className="fd-form-grid"><label className="fd-field"><span>Planting date</span><input name="plantedAt" type="date" defaultValue={dateInput(editing?.plantedAt || null)} /></label><label className="fd-field"><span>Expected harvest</span><input name="expectedHarvest" type="date" defaultValue={dateInput(editing?.expectedHarvest || null)} /></label><label className="fd-field"><span>Actual harvest</span><input name="actualHarvest" type="date" defaultValue={dateInput(editing?.actualHarvest || null)} /></label><label className="fd-field"><span>Quantity</span><input name="quantity" type="number" min="0.01" max="1000000000" step="any" defaultValue={editing?.quantity ?? ''} /></label><label className="fd-field"><span>Quantity unit</span><input name="quantityUnit" maxLength={24} placeholder="kg, crates…" defaultValue={editing?.quantityUnit || ''} /></label><label className="fd-field"><span>Status</span><select name="status" defaultValue={editing?.status || 'PLANNED'}><option value="PLANNED">Planned</option><option value="GROWING">Growing</option><option value="HARVESTED">Harvested</option><option value="ARCHIVED">Archived</option></select></label></div><label className="fd-field"><span>Notes</span><textarea name="notes" maxLength={1000} rows={3} defaultValue={editing?.notes || ''} /></label><label className="fd-field" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><input name="publiclyApproved" type="checkbox" defaultChecked={editing?.publiclyApproved || false} /><span>Approve this batch for the public traceability page</span></label><div className="fd-form-actions"><button type="button" className="fd-secondary-button" onClick={() => setFormOpen(false)}>Cancel</button><button className="fd-primary-button" disabled={saving}>{saving && <LoaderCircle className="fd-spin" size={16} />}{saving ? 'Saving…' : 'Save batch'}</button></div></form></section></div>}
  </>;
}

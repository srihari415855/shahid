import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Clock3, CloudSun, Droplets, Info, Leaf, LoaderCircle, Play, Pause, Plus, RefreshCw, ShieldCheck, Square, Sprout, TimerReset, Umbrella, Waves, Wind } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ApiError, apiFetch } from '../api/client';
import '../styles/farmer-irrigation.css';

type Zone = { id: string; name: string; acreage: number | null };
type Crop = { id: string; name: string; variety: string | null; zoneId: string | null };
type Farm = { id: string; name: string; acreage: number | null; zones: Zone[]; crops: Crop[] };
type IrrigationPlan = {
  id: string; farmId: string; farm: { name: string }; zoneId: string | null; zone: { name: string } | null;
  cropId: string | null; cropName: string; method: string; customMethod: string | null;
  areaAcres: number; growthStage: string; soilType: string; waterHoldingMmPerM: number;
  currentMoisturePct: number; targetMoisturePct: number; temperatureC: number | null;
  humidityPct: number | null; recentRainfallMm: number | null; cropEtcMmPerDay: number | null;
  flowRateLitresPerMin: number; recommendedMethod: string | null; waterDeficitMm: number;
  waterRequirementLitres: number; estimatedMinutes: number; durationSeconds: number;
  status: 'CALCULATED' | 'RUNNING' | 'PAUSED' | 'COMPLETED' | 'STOPPED'; startedAt: string | null;
  endsAt: string | null; completedAt: string | null; stoppedAt: string | null; createdAt: string;
};
type WeatherDay = { date: string; temperatureMaxC: number | null; temperatureMinC: number | null; humidityPct: number | null; precipitationMm: number; precipitationProbabilityPct: number | null; windMaxKmh: number | null; et0Mm: number | null };
type FarmWeather = { location: string; timezone: string; updatedAt: string; stale: boolean; current: { time: string; temperatureC: number | null; humidityPct: number | null; precipitationMm: number | null; rainMm: number | null; windKmh: number | null; weatherCode: number | null; source: string }; recentRainfall: { days: number; precipitationMm: number; source: string }; forecast: WeatherDay[]; forecastSource: string; attribution: string };
type DailyRecommendation = { id: string; cropName: string; recommendationDate: string; action: 'IRRIGATE' | 'WAIT_FOR_RAIN' | 'MONITOR'; waterDeficitMm: number; waterRequirementLitres: number; reason: string; changeSummary: string; forecastTemperatureMaxC: number | null; forecastTemperatureMinC: number | null; forecastHumidityPct: number | null; forecastRainMm: number | null; forecastRainProbabilityPct: number | null; forecastWindKmh: number | null; weatherUpdatedAt: string };
type WeatherPayload = { weather: FarmWeather | null; recommendations: Array<{ planId: string; date: string; action: string; waterRequirementLitres: number }>; recommendationHistory: DailyRecommendation[]; weatherStatus: 'CURRENT' | 'STALE' | 'UNAVAILABLE'; weatherError?: string };

const methods = [
  ['DRIP', 'Drip irrigation'], ['SPRINKLER', 'Sprinkler irrigation'], ['SUBSURFACE_DRIP', 'Subsurface drip'],
  ['MICRO_SPRINKLER', 'Micro-sprinkler'], ['FURROW', 'Furrow irrigation'], ['FLOOD_BASIN', 'Flood / basin'],
  ['RAIN_GUN_CENTER_PIVOT', 'Rain gun / center pivot'], ['MANUAL_HOSE', 'Manual hose pipe'], ['CUSTOM', 'Custom method'],
];
const stages = [['SEEDLING', 'Seedling'], ['VEGETATIVE', 'Vegetative'], ['FLOWERING', 'Flowering'], ['FRUITING', 'Fruiting'], ['MATURITY', 'Maturity']];
const soils = [['SANDY', 'Sandy'], ['LOAMY', 'Loamy'], ['CLAY', 'Clay'], ['SILTY', 'Silty'], ['PEAT', 'Peat'], ['CHALK', 'Chalk'], ['OTHER', 'Other']];

export function FarmerIrrigation() {
  const [farms, setFarms] = useState<Farm[]>([]);
  const [plans, setPlans] = useState<IrrigationPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [farmId, setFarmId] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [cropId, setCropId] = useState('');
  const [cropName, setCropName] = useState('');
  const [areaAcres, setAreaAcres] = useState('');
  const [method, setMethod] = useState('DRIP');
  const [durationMinutes, setDurationMinutes] = useState('');
  const [weather, setWeather] = useState<FarmWeather | null>(null);
  const [weatherError, setWeatherError] = useState('');
  const [weatherHistory, setWeatherHistory] = useState<DailyRecommendation[]>([]);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherRefreshedAt, setWeatherRefreshedAt] = useState('');
  const completionCheck = useRef(false);
  const previousStatuses = useRef<Record<string, IrrigationPlan['status']>>({});
  const activePlan = plans.find((plan) => plan.status === 'RUNNING' || plan.status === 'PAUSED');
  const selectedFarm = farms.find((farm) => farm.id === farmId);
  const availableZones = selectedFarm?.zones || [];
  const availableCrops = selectedFarm?.crops || [];

  const refresh = useCallback(async () => {
    setError('');
    try {
      const data = await apiFetch<{ farms: Farm[]; plans: IrrigationPlan[] }>('/api/farmer/irrigation');
      setFarms(data.farms);
      setPlans(data.plans);
      setFarmId((current) => current || data.farms[0]?.id || '');
      setAreaAcres((current) => current || String(data.farms[0]?.acreage ?? ''));
      const timerCompleted = data.plans.some((plan) => previousStatuses.current[plan.id] === 'RUNNING' && plan.status === 'COMPLETED');
      previousStatuses.current = Object.fromEntries(data.plans.map((plan) => [plan.id, plan.status]));
      if (timerCompleted) {
        setNotice('Irrigation timer complete. The configured duration has ended.');
        window.setTimeout(() => setNotice(''), 6000);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load irrigation data.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  const loadWeather = useCallback(async (id: string, forceRefresh = false) => {
    if (!id) return;
    setWeatherLoading(true);
    try {
      const suffix = forceRefresh ? '?refresh=true' : '';
      const data = await apiFetch<WeatherPayload>(`/api/farmer/irrigation/weather/${id}${suffix}`);
      if (data.weather) {
        setWeather(data.weather);
        setWeatherRefreshedAt(data.weather.updatedAt);
        setWeatherError('');
      } else {
        setWeather((current) => current ? { ...current, stale: true } : null);
        setWeatherError(data.weatherError || 'Weather information is unavailable. Manual irrigation planning remains available.');
      }
      setWeatherHistory(data.recommendationHistory || []);
    } catch (err) {
      setWeather((current) => current ? { ...current, stale: true } : null);
      setWeatherError(err instanceof Error ? err.message : 'Weather information is unavailable. Manual irrigation planning remains available.');
    } finally { setWeatherLoading(false); }
  }, []);
  useEffect(() => {
    if (!farmId) return;
    void loadWeather(farmId);
    const timer = window.setInterval(() => void loadWeather(farmId, true), 30 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [farmId, loadWeather]);
  useEffect(() => {
    if (!activePlan?.endsAt) return;
    const interval = window.setInterval(() => {
      if (Date.now() >= new Date(activePlan.endsAt!).getTime() && !completionCheck.current) {
        completionCheck.current = true;
        void refresh().finally(() => window.setTimeout(() => { completionCheck.current = false; }, 1200));
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [activePlan?.id, activePlan?.endsAt, refresh]);

  const onFarmChange = (id: string) => {
    const next = farms.find((farm) => farm.id === id);
    setFarmId(id); setZoneId(''); setCropId(''); setCropName(''); setAreaAcres(String(next?.acreage ?? ''));
    setWeather(null); setWeatherError(''); setWeatherHistory([]); setWeatherRefreshedAt('');
  };
  const onZoneChange = (id: string) => {
    const zone = availableZones.find((entry) => entry.id === id);
    setZoneId(id); setAreaAcres(String(zone?.acreage ?? selectedFarm?.acreage ?? ''));
  };
  const onCropChange = (id: string) => {
    const crop = availableCrops.find((entry) => entry.id === id);
    setCropId(id); setCropName(crop?.name || '');
    onZoneChange(crop?.zoneId || '');
  };
  const onCropNameChange = (value: string) => {
    setCropName(value);
    const linkedCrop = availableCrops.find((crop) => crop.id === cropId);
    if (linkedCrop && linkedCrop.name !== value) setCropId('');
  };

  async function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) || '').trim();
    const number = (key: string) => value(key) === '' ? null : Number(value(key));
    const optionalNumber = (key: string) => number(key);
    const payload = {
      farmId, zoneId: zoneId || null, cropId: cropId || null, cropName: cropName.trim(),
      method, customMethod: value('customMethod') || null,
      plantCount: optionalNumber('plantCount'), areaAcres: Number(areaAcres),
      growthStage: value('growthStage'), soilType: value('soilType'),
      waterHoldingMmPerM: Number(value('waterHoldingMmPerM')),
      currentMoisturePct: Number(value('currentMoisturePct')),
      targetMoisturePct: Number(value('targetMoisturePct')),
      temperatureC: optionalNumber('temperatureC'), humidityPct: optionalNumber('humidityPct'),
      recentRainfallMm: optionalNumber('recentRainfallMm'), cropEtcMmPerDay: optionalNumber('cropEtcMmPerDay'),
      flowRateLitresPerMin: Number(value('flowRateLitresPerMin')),
      durationMinutes: durationMinutes ? Number(durationMinutes) : undefined,
    };
    try {
      const result = await apiFetch<{ plan: IrrigationPlan }>('/api/farmer/irrigation/plans', { method: 'POST', body: JSON.stringify(payload) });
      setPlans((current) => [result.plan, ...current.filter((plan) => plan.id !== result.plan.id)]);
      previousStatuses.current[result.plan.id] = result.plan.status;
      setDurationMinutes(result.plan.durationSeconds ? String(Math.ceil(result.plan.durationSeconds / 60)) : '');
      setNotice('Water requirement calculated and saved. Review the estimate before starting the timer.');
      void loadWeather(farmId, true);
    } catch (err) { setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Unable to calculate irrigation.'); }
    finally { setSaving(false); }
  }

  async function start(plan: IrrigationPlan) {
    setSaving(true); setError('');
    try {
      const result = await apiFetch<{ plan: IrrigationPlan }>(`/api/farmer/irrigation/plans/${plan.id}/start`, {
        method: 'POST', body: JSON.stringify({ durationMinutes: Number(durationMinutes || Math.max(1, Math.ceil(plan.estimatedMinutes))) }),
      });
      setPlans((current) => current.map((entry) => entry.id === plan.id ? result.plan : entry));
      previousStatuses.current[plan.id] = result.plan.status;
      setNotice('Timer started. No irrigation hardware is connected to this timer.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to start the irrigation timer.'); }
    finally { setSaving(false); }
  }

  async function stop(plan: IrrigationPlan) {
    setSaving(true); setError('');
    try {
      const result = await apiFetch<{ plan: IrrigationPlan; message: string }>(`/api/farmer/irrigation/plans/${plan.id}/stop`, { method: 'POST' });
      setPlans((current) => current.map((entry) => entry.id === plan.id ? result.plan : entry));
      previousStatuses.current[plan.id] = result.plan.status;
      setNotice(result.message === 'Irrigation timer completed.' ? result.message : 'Timer stopped manually.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to stop the irrigation timer.'); }
    finally { setSaving(false); }
  }

  async function timerAction(plan: IrrigationPlan, action: 'pause' | 'resume' | 'add-time', minutes?: number) {
    setSaving(true); setError('');
    try {
      const result = await apiFetch<{ plan: IrrigationPlan }>(`/api/farmer/irrigation/plans/${plan.id}/${action}`, {
        method: 'POST', body: JSON.stringify(minutes === undefined ? {} : { minutes }),
      });
      setPlans((current) => current.map((entry) => entry.id === plan.id ? result.plan : entry));
      setNotice(action === 'pause' ? 'Timer paused.' : action === 'resume' ? 'Timer resumed.' : `Added ${minutes} minutes to the timer.`);
      previousStatuses.current[plan.id] = result.plan.status;
    } catch (err) { setError(err instanceof Error ? err.message : `Unable to ${action} the irrigation timer.`); }
    finally { setSaving(false); }
  }

  const latestPlan = plans.find((plan) => plan.status === 'CALCULATED');
  return <div className="fi-page">
    <header className="fi-header"><div><div className="fd-eyebrow"><span className="fd-eyebrow-dot" /> SMART FARM TOOLS</div><h1>Smart irrigation</h1><p>Plan water needs and run a timer using information you provide.</p></div><span className="fi-mode"><ShieldCheck size={15} /> Farmer workspace</span></header>
    <div className="fi-scope-note"><Info size={17} /><div><b>Planning and timer only</b><span>This module does not read live sensors, weather services, or control irrigation hardware. Readings entered below are farmer-provided.</span></div></div>
    {error && <div className="fd-alert" role="alert"><span>{error}</span><button onClick={() => void refresh()}>Try again</button></div>}
    {notice && <div className="fi-notice" role="status"><CheckCircle2 size={17} />{notice}<button aria-label="Dismiss notification" onClick={() => setNotice('')}>×</button></div>}
    {loading ? <div className="fd-loading"><LoaderCircle className="fd-spin" size={22} /> Loading farm irrigation workspace…</div> : farms.length === 0 ? <div className="fi-empty"><span><Sprout size={24} /></span><h2>Add a farm before planning irrigation</h2><p>Smart irrigation uses the farm, zone, and crop records already in your workspace.</p><Link to="/farmer/dashboard/farms" className="fd-primary-button">Open farm records <ArrowRight size={15} /></Link></div> : <>
      <WeatherPanel farm={selectedFarm!} weather={weather} weatherError={weatherError} history={weatherHistory} loading={weatherLoading} refreshedAt={weatherRefreshedAt} onRefresh={() => void loadWeather(farmId, true)} />
      {activePlan && <TimerCard plan={activePlan} saving={saving} onStop={() => void stop(activePlan)} onAction={timerAction} />}
      <div className="fi-layout">
        <form className="fi-form-card" onSubmit={(event) => void calculate(event)}>
          <div className="fi-card-heading"><span className="fi-card-icon"><Waves size={19} /></span><div><h2>Water planning inputs</h2><p>Complete the field information, then calculate a transparent estimate.</p></div></div>
          <fieldset className="fi-fieldset"><legend>Farm and crop</legend><div className="fi-grid fi-grid--three">
            <SelectField label="Farm" value={farmId} onChange={onFarmChange} required options={farms.map((farm) => [farm.id, farm.name])} />
            <SelectField label="Zone" value={zoneId} onChange={onZoneChange} options={availableZones.map((zone) => [zone.id, zone.name])} emptyLabel="Whole farm / no zone" />
            <SelectField label="Saved crop" value={cropId} onChange={onCropChange} options={availableCrops.map((crop) => [crop.id, `${crop.name}${crop.variety ? ` · ${crop.variety}` : ''}`])} emptyLabel="Enter crop manually" />
            <TextField label="Crop type" name="cropName" required value={cropName} onChange={onCropNameChange} placeholder="e.g. Tomato" maxLength={100} />
            <TextField label="Number of plants" name="plantCount" type="number" min="1" step="1" placeholder="Optional" hint="Recorded for context" />
            <TextField label="Area to irrigate (acres)" name="areaAcres" type="number" min="0.001" max="10000" step="0.001" required value={areaAcres} onChange={setAreaAcres} hint="Prefilled from selected farm or zone" />
            <SelectField label="Crop growth stage" name="growthStage" required options={stages} />
          </div></fieldset>
          <fieldset className="fi-fieldset"><legend>Soil and moisture</legend><div className="fi-grid fi-grid--three">
            <SelectField label="Soil type" name="soilType" required options={soils} />
            <TextField label="Water-holding capacity" name="waterHoldingMmPerM" type="number" min="1" max="1000" step="1" required hint="mm per metre of soil depth" />
            <TextField label="Current soil moisture" name="currentMoisturePct" type="number" min="0" max="100" step="0.1" required hint="% of available water" />
            <TextField label="Target soil moisture" name="targetMoisturePct" type="number" min="0" max="100" step="0.1" defaultValue="80" required hint="% of available water" />
            <TextField label="Recent rainfall (last 7 days)" name="recentRainfallMm" type="number" min="0" max="1000" step="0.1" placeholder="Optional" hint="mm; farmer-reported" />
          </div></fieldset>
          <fieldset className="fi-fieldset"><legend>Conditions and system</legend><div className="fi-grid fi-grid--three">
            <TextField label="Temperature" name="temperatureC" type="number" min="-20" max="60" step="0.1" placeholder="Optional" hint="°C; manually entered" />
            <TextField label="Humidity" name="humidityPct" type="number" min="0" max="100" step="0.1" placeholder="Optional" hint="%; manually entered" />
            <TextField label="Crop ETc" name="cropEtcMmPerDay" type="number" min="0" max="30" step="0.1" placeholder="Optional" hint="mm/day; context only" />
            <SelectField label="Irrigation method" name="method" value={method} onChange={setMethod} required options={methods.map(([value, label]) => [value, label])} />
            {method === 'CUSTOM' && <TextField label="Custom method name" name="customMethod" required placeholder="Describe your method" maxLength={100} />}
            <TextField label="System flow rate" name="flowRateLitresPerMin" type="number" min="0.1" max="100000" step="0.1" defaultValue="20" required hint="litres per minute" />
            <TextField label="Timer duration" name="durationMinutes" type="number" min="1" max="1440" step="1" value={durationMinutes} onChange={setDurationMinutes} placeholder="Use estimated duration" hint="Optional; 1 to 1,440 minutes" />
          </div></fieldset>
          <button className="fd-primary-button fi-submit" type="submit" disabled={saving || Boolean(activePlan)}>{saving && <LoaderCircle className="fd-spin" size={16} />}{saving ? 'Calculating…' : 'Calculate water requirement'}<ArrowRight size={15} /></button>
          {activePlan && <p className="fi-inline-hint">Stop the active timer before creating another plan.</p>}
        </form>
        <aside className="fi-side-column">
          {latestPlan ? <PlanResult plan={latestPlan} duration={durationMinutes} setDuration={setDurationMinutes} saving={saving} onStart={() => void start(latestPlan)} /> : <div className="fi-method-guide"><span className="fi-guide-mark"><Leaf size={18} /></span><h3>Choose a method that fits your field</h3><p>All listed methods are supported for planning. If crop and soil details are available, AGROVERSE offers a simple rule-of-thumb suggestion for review.</p><div>{methods.slice(0, 4).map(([key, label]) => <span key={key}>{label}</span>)}</div></div>}
          <CalculationNotes />
        </aside>
      </div>
      <PlanHistory plans={plans.filter((plan) => plan.id !== latestPlan?.id && plan.id !== activePlan?.id)} />
    </>}
  </div>;
}

function TimerCard({ plan, saving, onStop, onAction }: { plan: IrrigationPlan; saving: boolean; onStop: () => void; onAction: (plan: IrrigationPlan, action: 'pause' | 'resume' | 'add-time', minutes?: number) => void }) {
  const [now, setNow] = useState(Date.now());
  const [customMinutes, setCustomMinutes] = useState('');
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(id); }, []);
  const remaining = plan.status === 'PAUSED' ? plan.durationSeconds : Math.max(0, Math.ceil((new Date(plan.endsAt || '').getTime() - now) / 1000));
  const hours = Math.floor(remaining / 3600);
  const minutes = Math.floor((remaining % 3600) / 60);
  const seconds = remaining % 60;
  return <section className="fi-timer" aria-live="polite"><div className="fi-timer-icon"><Droplets size={23} /></div><div className="fi-timer-info"><span className="fi-timer-kicker"><i /> IRRIGATION TIMER {plan.status === 'PAUSED' ? 'PAUSED' : 'RUNNING'}</span><h2>{plan.farm.name}{plan.zone?.name ? ` · ${plan.zone.name}` : ''}</h2><p>{methodName(plan)} · App timer only, no hardware control</p></div><div className="fi-countdown" aria-label={`${hours} hours, ${minutes} minutes, ${seconds} seconds remaining`}><strong>{pad(hours)}:{pad(minutes)}:{pad(seconds)}</strong><span>TIME REMAINING</span></div><div className="fi-timer-actions">{plan.status === 'RUNNING' ? <button className="fi-stop-button" onClick={() => onAction(plan, 'pause')} disabled={saving}><Pause size={15} /> Pause</button> : <button className="fi-stop-button" onClick={() => onAction(plan, 'resume')} disabled={saving}><Play size={15} /> Resume</button>}<button className="fi-stop-button" onClick={onStop} disabled={saving}><Square size={15} fill="currentColor" /> Stop timer</button><div className="fi-add-time">{[5, 10, 15].map((value) => <button key={value} className="fi-stop-button" onClick={() => onAction(plan, 'add-time', value)} disabled={saving}>+{value} min</button>)}<form onSubmit={(event) => { event.preventDefault(); const value = Number(customMinutes); if (Number.isInteger(value) && value > 0 && value <= 1440) { onAction(plan, 'add-time', value); setCustomMinutes(''); } }}><input aria-label="Custom minutes to add" type="number" min="1" max="1440" step="1" value={customMinutes} onChange={(event) => setCustomMinutes(event.target.value)} placeholder="Minutes" /><button className="fi-stop-button" disabled={saving || !Number.isInteger(Number(customMinutes)) || Number(customMinutes) < 1 || Number(customMinutes) > 1440}><Plus size={14} /> Add</button></form></div></div></section>;
}

function WeatherPanel({ farm, weather, weatherError, history, loading, refreshedAt, onRefresh }: { farm: Farm; weather: FarmWeather | null; weatherError: string; history: DailyRecommendation[]; loading: boolean; refreshedAt: string; onRefresh: () => void }) {
  const dates = new Set(weather?.forecast.map((day) => day.date) || []);
  const upcoming = history.filter((entry) => dates.has(entry.recommendationDate)).sort((a, b) => a.recommendationDate.localeCompare(b.recommendationDate) || a.cropName.localeCompare(b.cropName));
  const past = history.filter((entry) => !dates.has(entry.recommendationDate)).slice(0, 12);
  return <section className="fi-weather">
    <div className="fi-weather-head"><div><div className="fi-weather-title"><span><CloudSun size={18} /></span><h2>Weather & daily recommendations</h2></div><p>{weather?.location || farm.name}{weather?.timezone ? ` · ${weather.timezone}` : ''}</p></div><div className="fi-weather-actions">{weather && <span className={`fi-weather-status ${weather.stale ? 'is-stale' : ''}`}><i />{weather.stale ? 'Cached data' : 'Weather updated'}</span>}<button className="fi-weather-refresh" onClick={onRefresh} disabled={loading} title="Refresh weather"><RefreshCw size={14} className={loading ? 'fi-refreshing' : ''} />{loading ? 'Updating…' : 'Refresh'}</button></div></div>
    {weatherError && <div className="fi-weather-error" role="status"><Info size={15} /><span>{weatherError} Manual inputs below are still available.</span></div>}
    {weather ? <>
      <div className="fi-weather-source"><CloudSun size={13} /> Current conditions are weather-model estimates, not on-farm sensor readings. Forecast and historical rainfall are labeled separately.</div>
      <div className="fi-weather-current"><div className="fi-weather-current-label"><span>Current conditions</span><small>Provider model · {weather.current.time ? formatWeatherTime(weather.current.time) : '—'}</small></div><WeatherMetric icon={CloudSun} label="Temperature" value={weather.current.temperatureC === null ? '—' : `${format(weather.current.temperatureC)}°C`} /><WeatherMetric icon={Droplets} label="Humidity" value={weather.current.humidityPct === null ? '—' : `${format(weather.current.humidityPct)}%`} /><WeatherMetric icon={Umbrella} label="Rain · prior 15 min" value={weather.current.rainMm === null ? '—' : `${format(weather.current.rainMm)} mm`} /><WeatherMetric icon={Wind} label="Wind" value={weather.current.windKmh === null ? '—' : `${format(weather.current.windKmh)} km/h`} /></div>
      <div className="fi-weather-rain"><Umbrella size={14} /><span>Recent rainfall · last 7 days</span><b>{format(weather.recentRainfall.precipitationMm)} mm</b><small>Historical weather-model estimate</small></div>
      <div className="fi-forecast-title"><h3>Three-day forecast</h3><span>Forecast values · not observations</span></div>
      <div className="fi-forecast-grid">{weather.forecast.map((day) => <article key={day.date} className="fi-forecast-day"><div className="fi-forecast-day-head"><b>{forecastDayLabel(day.date)}</b><CloudSun size={15} /></div><strong>{day.temperatureMaxC === null ? '—' : `${format(day.temperatureMaxC)}°`} <small>/ {day.temperatureMinC === null ? '—' : `${format(day.temperatureMinC)}°`}</small></strong><div><span><Droplets size={12} />{day.humidityPct === null ? '—' : `${format(day.humidityPct)}%`}</span><span><Umbrella size={12} />{format(day.precipitationMm)} mm</span></div><div><span>Rain chance</span><b>{day.precipitationProbabilityPct === null ? '—' : `${format(day.precipitationProbabilityPct)}%`}</b></div><div><span><Wind size={12} /> Wind max</span><b>{day.windMaxKmh === null ? '—' : `${format(day.windMaxKmh)} km/h`}</b></div></article>)}</div>
      <div className="fi-weather-foot"><span>Last updated {refreshedAt ? formatWeatherTime(refreshedAt) : '—'}{weather.stale ? ' · showing cached data' : ' · refreshes every 30 minutes'}</span><a href="https://open-meteo.com/" target="_blank" rel="noreferrer">{weather.attribution}</a></div>
      <div className="fi-recommendations"><div className="fi-forecast-title"><div><h3>Daily irrigation recommendations</h3><p>Recalculated from the latest saved moisture and crop plan plus this forecast.</p></div><span>Estimated · review before acting</span></div>
        {upcoming.length ? <div className="fi-recommendation-grid">{upcoming.map((item) => <RecommendationCard key={item.id} item={item} />)}</div> : <div className="fi-recommendation-empty">Save an irrigation plan to generate daily recommendations for this farm.</div>}
      </div>
      <details className="fi-recommendation-history"><summary>Previous dated recommendations <span>{past.length}</span></summary>{past.length ? <div className="fi-old-recommendations">{past.map((item) => <RecommendationCard key={item.id} item={item} compact />)}</div> : <p>Past recommendation history will appear here as daily forecasts are saved.</p>}</details>
    </> : <div className="fi-weather-empty"><CloudSun size={20} /><div><b>Weather forecast unavailable</b><span>Check the saved farm city, district and state or try again. Manual water planning remains available.</span></div><button onClick={onRefresh} disabled={loading}>{loading ? 'Loading…' : 'Retry weather lookup'}</button></div>}
  </section>;
}

function WeatherMetric({ icon: Icon, label, value }: { icon: typeof CloudSun; label: string; value: string }) { return <div className="fi-weather-metric"><span><Icon size={14} />{label}</span><b>{value}</b></div>; }
function RecommendationCard({ item, compact = false }: { item: DailyRecommendation; compact?: boolean }) { return <article className={`fi-recommendation-card ${compact ? 'is-compact' : ''}`}><div className="fi-recommendation-card-head"><span className={`fi-action-badge fi-action-${item.action.toLowerCase()}`}>{item.action.replace(/_/g, ' ')}</span><b>{forecastDayLabel(item.recommendationDate)}</b><strong>{format(item.waterRequirementLitres)} L</strong></div><p>{item.cropName} · {item.waterDeficitMm.toFixed(1)} mm projected deficit</p><details><summary>Why this recommendation?</summary><p>{item.reason}</p><small>{item.changeSummary}</small></details></article>; }
function forecastDayLabel(date: string) { const parsed = new Date(`${date}T12:00:00`); return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(parsed); }
function formatWeatherTime(value: string) { const parsed = new Date(value); return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(parsed); }

function PlanResult({ plan, duration, setDuration, saving, onStart }: { plan: IrrigationPlan; duration: string; setDuration: (value: string) => void; saving: boolean; onStart: () => void }) {
  const configured = Number(duration) || Math.max(1, Math.ceil(plan.estimatedMinutes));
  return <section className="fi-result-card"><div className="fi-result-heading"><span className="fi-result-icon"><CheckCircle2 size={19} /></span><div><span>ESTIMATE SAVED</span><h2>Water plan</h2></div></div>
    {plan.recommendedMethod ? <div className="fi-recommendation"><span>RECOMMENDED METHOD</span><b>{methodLabel(plan.recommendedMethod)}</b><small>Rule of thumb based on soil type and crop entry. Confirm it suits local conditions.</small></div> : <div className="fi-recommendation"><span>METHOD SUGGESTION</span><b>Not available for this soil selection</b><small>Select a known soil type to see a basic rule-of-thumb suggestion.</small></div>}
    <div className="fi-result-grid"><Metric label="Current moisture" value={`${plan.currentMoisturePct}%`} /><Metric label="Target moisture" value={`${plan.targetMoisturePct}%`} /><Metric label="Water deficit" value={`${format(plan.waterDeficitMm)} mm`} /><Metric label="Water requirement" value={`${format(plan.waterRequirementLitres)} L`} emphasis /></div>
    <div className="fi-duration-box"><div><Clock3 size={16} /><span>Estimated duration</span></div><b>{plan.estimatedMinutes > 0 ? durationText(plan.estimatedMinutes) : 'No deficit'}</b><label>Timer duration (minutes)<input type="number" min="1" max="1440" step="1" value={duration} onChange={(event) => setDuration(event.target.value)} disabled={plan.waterRequirementLitres === 0} /></label></div>
    <p className="fi-method-used">Selected method: <b>{methodName(plan)}</b> · Flow rate {format(plan.flowRateLitresPerMin)} L/min</p>
    {plan.waterRequirementLitres > 0 ? <button className="fd-primary-button fi-start-button" onClick={onStart} disabled={saving || configured < 1 || configured > 1440}>{saving ? <LoaderCircle className="fd-spin" size={16} /> : <Play size={16} fill="currentColor" />}Start app timer</button> : <div className="fi-no-water"><CheckCircle2 size={16} /> Current moisture meets the target after the reported rainfall adjustment.</div>}
    <small className="fi-estimate-label">Calculated from farmer-entered values; not a sensor reading.</small>
  </section>;
}

function CalculationNotes() { return <details className="fi-notes"><summary><Info size={15} /> How this estimate works</summary><div><p><b>Root-zone deficit:</b> water-holding capacity × stage-based root depth × moisture gap. Assumed depths: seedling 0.15 m; vegetative 0.30 m; flowering 0.45 m; fruiting 0.45 m; maturity 0.30 m.</p><p><b>Rainfall:</b> 80% of rainfall entered for the last 7 days is subtracted as effective root-zone rainfall.</p><p><b>Litres:</b> deficit depth × selected area (1 mm over 1 m² = 1 L), divided by assumed method efficiency: drip 90%, sprinkler 75%, subsurface drip 92%, micro-sprinkler 80%, furrow 60%, flood/basin 50%, rain gun/center pivot 75%, hose 65%, custom 70%.</p><p><b>Duration:</b> estimated litres ÷ farmer-entered system flow rate. You can set a different timer duration.</p><p>ETc, temperature, humidity and plant count are saved as context. ETc is not added again because the current moisture input already represents soil condition. Method suggestions are simple rules of thumb (drip for sandy, loamy, peat or chalk; sprinkler for clay or silty soils). These simplified estimates are not agronomic advice.</p></div></details>; }

function PlanHistory({ plans }: { plans: IrrigationPlan[] }) { return <section className="fi-history"><div className="fi-history-heading"><div><h2>Recent irrigation plans</h2><p>Saved calculations and timer activity for your farms.</p></div><span>{plans.length} {plans.length === 1 ? 'record' : 'records'}</span></div>{plans.length === 0 ? <div className="fi-history-empty"><TimerReset size={18} /> Your completed plans will appear here.</div> : <div className="fi-history-list">{plans.map((plan) => <article key={plan.id} className="fi-history-row"><span className={`fi-history-status fi-status-${plan.status.toLowerCase()}`}><i />{statusLabel(plan.status)}</span><div className="fi-history-main"><b>{plan.cropName} · {plan.farm.name}</b><span>{plan.zone?.name ? `${plan.zone.name} · ` : ''}{methodName(plan)} · {formatDate(plan.createdAt)}</span></div><div className="fi-history-water">{format(plan.waterRequirementLitres)} L <small>estimated</small></div></article>)}</div>}</section>; }

function SelectField({ label, name, value, onChange, options, emptyLabel, required }: { label: string; name?: string; value?: string; onChange?: (value: string) => void; options: string[][]; emptyLabel?: string; required?: boolean }) { return <label className="fi-field"><span>{label}{required && <i> *</i>}</span><select name={name} value={value} onChange={onChange ? (event) => onChange(event.target.value) : undefined} required={required}><option value="">{emptyLabel || 'Choose one'}</option>{options.map(([optionValue, optionLabel]) => <option key={optionValue} value={optionValue}>{optionLabel}</option>)}</select></label>; }
function TextField({ label, name, type = 'text', min, max, step, required, placeholder, hint, value, onChange, defaultValue, maxLength }: { label: string; name: string; type?: string; min?: string; max?: string; step?: string; required?: boolean; placeholder?: string; hint?: string; value?: string; onChange?: (value: string) => void; defaultValue?: string; maxLength?: number }) { return <label className="fi-field"><span>{label}{required && <i> *</i>}</span><input name={name} type={type} min={min} max={max} step={step} required={required} placeholder={placeholder} value={value} defaultValue={value === undefined ? defaultValue : undefined} onChange={onChange ? (event) => onChange(event.target.value) : undefined} maxLength={maxLength} /><small>{hint || '\u00a0'}</small></label>; }
function Metric({ label, value, emphasis }: { label: string; value: string; emphasis?: boolean }) { return <div className={`fi-metric ${emphasis ? 'is-emphasis' : ''}`}><span>{label}</span><b>{value}</b></div>; }
function methodName(plan: IrrigationPlan) { return plan.method === 'CUSTOM' ? plan.customMethod || 'Custom method' : methodLabel(plan.method); }
function methodLabel(value: string) { return methods.find(([key]) => key === value)?.[1] || value.replace(/_/g, ' ').toLowerCase(); }
function statusLabel(value: IrrigationPlan['status']) { return ({ CALCULATED: 'Calculated', RUNNING: 'Running', PAUSED: 'Paused', COMPLETED: 'Completed', STOPPED: 'Stopped' })[value]; }
function format(value: number) { return new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value); }
function durationText(value: number) { const total = Math.ceil(value); const h = Math.floor(total / 60); const m = total % 60; return h ? `${h} hr ${m} min` : `${Math.max(m, 1)} min`; }
function formatDate(value: string) { return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value)); }
function pad(value: number) { return String(value).padStart(2, '0'); }

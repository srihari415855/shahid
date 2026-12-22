import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError, apiFetch, UserRole } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { BrandLogo } from '../components/BrandLogo';

export function OnboardingPage({ role }: { role: UserRole }) {
  const { user, refreshUser, logout } = useAuth();
  const navigate = useNavigate();

  const [farmName, setFarmName] = useState(user?.farmerProfile?.farmName || '');
  const [city, setCity] = useState(user?.farmerProfile?.city || '');
  const [district, setDistrict] = useState(user?.farmerProfile?.district || '');
  const [stateName, setStateName] = useState(user?.farmerProfile?.state || '');

  const [businessName, setBusinessName] = useState(user?.buyerProfile?.businessName || '');
  const [buyerCategory, setBuyerCategory] = useState(user?.buyerProfile?.buyerCategory || 'RETAILER');
  const [contactPerson, setContactPerson] = useState(user?.buyerProfile?.contactPerson || '');
  const [businessLocation, setBusinessLocation] = useState(user?.buyerProfile?.businessLocation || '');
  const [preferredRegions, setPreferredRegions] = useState(user?.buyerProfile?.preferredRegions || '');
  const [produceCategories, setProduceCategories] = useState(user?.buyerProfile?.produceCategories || '');
  const [minQuantity, setMinQuantity] = useState('');
  const [maxQuantity, setMaxQuantity] = useState('');
  const [preferredUnit, setPreferredUnit] = useState('kg');
  const [qualityRequirements, setQualityRequirements] = useState('');
  const [supplyFrequency, setSupplyFrequency] = useState('Weekly');

  const [preferredLocation, setPreferredLocation] = useState(user?.consumerProfile?.preferredLocation || '');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      let body: Record<string, unknown> = {};
      if (role === 'FARMER') {
        body = { farmName, city, district, state: stateName };
      } else if (role === 'BUYER') {
        body = {
          businessName,
          buyerCategory,
          contactPerson,
          businessLocation,
          preferredRegions,
          produceCategories,
          minQuantity: minQuantity ? Number(minQuantity) : null,
          maxQuantity: maxQuantity ? Number(maxQuantity) : null,
          preferredUnit,
          qualityRequirements,
          supplyFrequency,
        };
      } else {
        body = { preferredLocation };
      }

      await apiFetch('/api/auth/onboarding', {
        method: 'PUT',
        body: JSON.stringify(body),
      });
      await refreshUser();
      navigate(`/${role.toLowerCase()}/dashboard`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save onboarding details.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-stone-50">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4">
          <BrandLogo />
          <button
            type="button"
            onClick={logout}
            className="text-sm font-medium text-stone-600 hover:text-stone-900"
          >
            Sign Out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-10">
        <div className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-8 shadow-sm">
          <span className="inline-flex rounded-full bg-agri-100 px-2.5 py-0.5 text-xs font-semibold text-agri-800">
            {role} Onboarding
          </span>
          <h1 className="mt-2 text-2xl font-bold text-stone-900">Complete Your Profile</h1>
          <p className="mt-1 text-sm text-stone-600">
            Confirm your {role.toLowerCase()} details to enter your AGROVERSE dashboard.
          </p>

          {error && (
            <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {role === 'FARMER' && (
              <>
                <div>
                  <label htmlFor="ob-farmName" className="block text-sm font-medium text-stone-700 mb-1">
                    Primary Farm Name
                  </label>
                  <input
                    id="ob-farmName"
                    type="text"
                    required
                    value={farmName}
                    onChange={(e) => setFarmName(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3.5 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="ob-city" className="block text-xs font-medium text-stone-700 mb-1">
                      City
                    </label>
                    <input
                      id="ob-city"
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-district" className="block text-xs font-medium text-stone-700 mb-1">
                      District
                    </label>
                    <input
                      id="ob-district"
                      type="text"
                      required
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-state" className="block text-xs font-medium text-stone-700 mb-1">
                      State
                    </label>
                    <input
                      id="ob-state"
                      type="text"
                      required
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              </>
            )}

            {role === 'BUYER' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ob-bname" className="block text-sm font-medium text-stone-700 mb-1">
                      Business Name
                    </label>
                    <input
                      id="ob-bname"
                      type="text"
                      required
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-bcat" className="block text-sm font-medium text-stone-700 mb-1">
                      Buyer Category
                    </label>
                    <select
                      id="ob-bcat"
                      value={buyerCategory}
                      onChange={(e) => setBuyerCategory(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    >
                      <option value="RETAILER">Retailer</option>
                      <option value="WHOLESALER">Wholesaler</option>
                      <option value="HOTEL">Hotel / Hospitality</option>
                      <option value="PROCESSOR">Processor</option>
                      <option value="INSTITUTION">Institution</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ob-contact" className="block text-sm font-medium text-stone-700 mb-1">
                      Authorized Contact Person
                    </label>
                    <input
                      id="ob-contact"
                      type="text"
                      required
                      value={contactPerson}
                      onChange={(e) => setContactPerson(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-bloc" className="block text-sm font-medium text-stone-700 mb-1">
                      Business Location
                    </label>
                    <input
                      id="ob-bloc"
                      type="text"
                      required
                      value={businessLocation}
                      onChange={(e) => setBusinessLocation(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ob-regions" className="block text-sm font-medium text-stone-700 mb-1">
                      Preferred Procurement Regions
                    </label>
                    <input
                      id="ob-regions"
                      type="text"
                      value={preferredRegions}
                      onChange={(e) => setPreferredRegions(e.target.value)}
                      placeholder="e.g., Pune, Nashik"
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-cats" className="block text-sm font-medium text-stone-700 mb-1">
                      Produce Categories of Interest
                    </label>
                    <input
                      id="ob-cats"
                      type="text"
                      value={produceCategories}
                      onChange={(e) => setProduceCategories(e.target.value)}
                      placeholder="e.g., Vegetables, Grains"
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="ob-minq" className="block text-xs font-medium text-stone-700 mb-1">
                      Min Quantity
                    </label>
                    <input
                      id="ob-minq"
                      type="number"
                      min="0"
                      value={minQuantity}
                      onChange={(e) => setMinQuantity(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-maxq" className="block text-xs font-medium text-stone-700 mb-1">
                      Max Quantity
                    </label>
                    <input
                      id="ob-maxq"
                      type="number"
                      min="1"
                      value={maxQuantity}
                      onChange={(e) => setMaxQuantity(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-unit" className="block text-xs font-medium text-stone-700 mb-1">
                      Preferred Unit
                    </label>
                    <input
                      id="ob-unit"
                      type="text"
                      value={preferredUnit}
                      onChange={(e) => setPreferredUnit(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ob-qual" className="block text-sm font-medium text-stone-700 mb-1">
                      Quality / Grade Requirements
                    </label>
                    <input
                      id="ob-qual"
                      type="text"
                      value={qualityRequirements}
                      onChange={(e) => setQualityRequirements(e.target.value)}
                      placeholder="e.g., Grade A, Residue-tested"
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-freq" className="block text-sm font-medium text-stone-700 mb-1">
                      Preferred Supply Frequency
                    </label>
                    <input
                      id="ob-freq"
                      type="text"
                      value={supplyFrequency}
                      onChange={(e) => setSupplyFrequency(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <p className="text-xs text-stone-500">
                  Note: Submitted business details are marked <span className="font-semibold">UNVERIFIED</span> until platform verification is completed.
                </p>
              </>
            )}

            {role === 'CONSUMER' && (
              <div>
                <label htmlFor="ob-cloc" className="block text-sm font-medium text-stone-700 mb-1">
                  Preferred Location (Optional)
                </label>
                <input
                  id="ob-cloc"
                  type="text"
                  value={preferredLocation}
                  onChange={(e) => setPreferredLocation(e.target.value)}
                  placeholder="City or region"
                  className="w-full rounded-lg border border-stone-300 px-3.5 py-2 text-sm"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-agri-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-agri-700 disabled:opacity-60"
            >
              {submitting ? 'Saving...' : 'Save & Continue to Dashboard'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}

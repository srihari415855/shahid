export type UserRole = 'FARMER' | 'BUYER' | 'CONSUMER';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: UserRole;
  status: string;
  onboardingCompleted: boolean;
  emailVerifiedAt?: string | null;
  farmerProfile?: {
    farmName: string | null;
    city: string | null;
    district: string | null;
    state: string | null;
  } | null;
  buyerProfile?: {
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
  } | null;
  consumerProfile?: {
    preferredLocation: string | null;
  } | null;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  actualRole?: UserRole;
  details?: Array<{ field: string; message: string }>;

  constructor(
    message: string,
    status: number,
    extra?: { code?: string; actualRole?: UserRole; details?: Array<{ field: string; message: string }> }
  ) {
    super(message);
    this.status = status;
    this.code = extra?.code;
    this.actualRole = extra?.actualRole;
    this.details = extra?.details;
  }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...options,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new ApiError(
      'Could not reach the AGROVERSE API. Check that the backend is running on port 4000 and that the frontend proxy or CORS origin is configured.',
      0
    );
  }

  const contentType = res.headers.get('content-type') || '';
  const responseText = await res.text();
  let data: Record<string, unknown> = {};
  if (contentType.includes('application/json') || contentType.includes('+json')) {
    try {
      const parsed: unknown = JSON.parse(responseText);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        data = parsed as Record<string, unknown>;
      }
    } catch {
      if (res.ok) {
        throw new ApiError(`The AGROVERSE API returned invalid JSON (HTTP ${res.status}).`, res.status);
      }
    }
  }

  if (!res.ok) {
    const serverMessage = typeof data.error === 'string' ? data.error : undefined;
    const fallbackMessage = contentType.includes('application/json') || contentType.includes('+json')
      ? `The AGROVERSE API request failed with HTTP ${res.status}.`
      : `The request reached a non-JSON server (HTTP ${res.status}). The frontend may be using the static preview instead of Vite's /api proxy, or the backend on port 4000 is unavailable.`;
    throw new ApiError(serverMessage || fallbackMessage, res.status, {
      code: typeof data.code === 'string' ? data.code : undefined,
      actualRole: typeof data.actualRole === 'string' ? data.actualRole as UserRole : undefined,
      details: Array.isArray(data.details) ? data.details as Array<{ field: string; message: string }> : undefined,
    });
  }

  if (!contentType.includes('application/json') && !contentType.includes('+json')) {
    throw new ApiError(`The AGROVERSE API returned a non-JSON response (HTTP ${res.status}).`, res.status);
  }

  return data as T;
}

import { appConfig } from '../config/appConfig';

type UserAddress = {
  street?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  coordinates?: {
    lat?: number;
    lng?: number;
  };
};

type CheckUserResponse = {
  success: boolean;
  uid?: string;
  _id?: string;
  name?: string;
  email?: string;
  phone?: string;
  role?: string;
  address?: UserAddress;
  isNewUser?: boolean;
  message?: string;
};

type CompleteProfileResponse = {
  success: boolean;
  _id: string;
  name: string;
  email?: string;
  phone?: string;
  role?: string;
  address?: UserAddress;
  isNewUser?: boolean;
  message?: string;
};

export type SyncedTownPulseSession = {
  syncSource: 'check' | 'complete-profile';
  user: {
    id: string;
    firebaseUid: string;
    name: string;
    email: string;
    phone: string;
    role: string;
    address?: UserAddress;
  };
  idToken: string;
  firebase: {
    uid: string;
    providerIds: string[];
  };
};

type SyncTownPulseUserArgs = {
  idToken: string;
  firebaseUid: string;
  fallbackName?: string | null;
  fallbackPhone?: string | null;
  fallbackEmail?: string | null;
  providerIds: string[];
};

async function requestJson<TResponse>(
  method: 'POST' | 'DELETE',
  path: string,
  idToken: string,
  body?: Record<string, unknown>,
): Promise<TResponse> {
  // 12-second timeout to prevent UI from hanging indefinitely
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(`${appConfig.apiBaseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const responseText = await response.text();
    const parsed = responseText ? JSON.parse(responseText) : {};

    if (!response.ok) {
      const detailedError = parsed?.error ? ` (${parsed.error})` : '';
      throw new Error(
        (parsed?.message || `Backend request failed with status ${response.status}.`) + detailedError
      );
    }

    return parsed as TResponse;
  } catch (err: any) {
    if (err.name === 'AbortError') {
      throw new Error('Server took too long to respond. Please try again.');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function postJson<TResponse>(
  path: string,
  idToken: string,
  body?: Record<string, unknown>,
): Promise<TResponse> {
  return requestJson<TResponse>('POST', path, idToken, body);
}

function normalizeSession(args: {
  firebaseUid: string;
  providerIds: string[];
  payload: CheckUserResponse | CompleteProfileResponse;
  syncSource: 'check' | 'complete-profile';
  idToken: string;
  fallbackName?: string | null;
  fallbackPhone?: string | null;
  fallbackEmail?: string | null;
}): SyncedTownPulseSession {
  const {
    fallbackEmail,
    fallbackName,
    fallbackPhone,
    firebaseUid,
    idToken,
    payload,
    providerIds,
    syncSource,
  } = args;

  return {
    syncSource,
    user: {
      id: payload._id || firebaseUid,
      firebaseUid,
      name: payload.name || fallbackName || 'TownPulse User',
      email: payload.email || fallbackEmail || '',
      phone: payload.phone || fallbackPhone || '',
      role: payload.role || 'user',
      address: (payload as any).address,
    },
    idToken,
    firebase: {
      uid: firebaseUid,
      providerIds,
    },
  };
}

export async function syncTownPulseUser({
  fallbackEmail,
  fallbackName,
  fallbackPhone,
  firebaseUid,
  idToken,
  providerIds,
}: SyncTownPulseUserArgs): Promise<SyncedTownPulseSession> {
  const checked = await postJson<CheckUserResponse>('/api/auth/check', idToken);

  if (checked.success && checked.isNewUser === false) {
    return normalizeSession({
      firebaseUid,
      providerIds,
      payload: checked,
      syncSource: 'check',
      idToken,
      fallbackName,
      fallbackPhone,
      fallbackEmail,
    });
  }

  const completed = await postJson<CompleteProfileResponse>(
    '/api/auth/complete-profile',
    idToken,
    {
      name: fallbackName?.trim() || 'TownPulse User',
      email: fallbackEmail || `${firebaseUid}@townpulse.local`,
      phone: fallbackPhone || '',
      address: {
        city: appConfig.placeholderAddressCity,
      },
    },
  );

  return normalizeSession({
    firebaseUid,
    providerIds,
    payload: completed,
    syncSource: 'complete-profile',
    idToken,
    fallbackName,
    fallbackPhone,
    fallbackEmail,
  });
}

export async function updateTownPulseUserEmail({
  idToken,
  email,
  name,
  phone,
}: {
  idToken: string;
  email: string;
  name?: string;
  phone?: string;
}): Promise<CompleteProfileResponse> {
  return postJson<CompleteProfileResponse>('/api/auth/complete-profile', idToken, {
    name: name?.trim() || 'TownPulse User',
    email: email.trim(),
    phone: phone || '',
  });
}

export async function deactivateTownPulseAccount(
  idToken: string,
): Promise<{ success?: boolean; message?: string }> {
  return requestJson<{ success?: boolean; message?: string }>(
    'DELETE',
    '/api/auth/deactivate-account',
    idToken,
  );
}


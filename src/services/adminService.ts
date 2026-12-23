import { InvitationAdapterError } from '../types/invitation';
import { invokeEdge } from './edgeClient';
import { getSupabaseClient } from './supabaseClient';

const ADMIN_EMAILS = new Set([
  'andresgvelasquezdev@gmail.com',
  'kathalina.unad@gmail.com',
]);

function authError(message = 'No fue posible completar la autenticación administrativa.'): InvitationAdapterError {
  return new InvitationAdapterError('AUTH_REQUIRED', message);
}

async function requireClientAal2(): Promise<void> {
  const { data, error } = await getSupabaseClient().auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || data.currentLevel !== 'aal2') {
    throw authError('Verificad el segundo factor TOTP antes de continuar.');
  }
}

async function invokeAdmin<T>(functionName: string, body: Record<string, unknown>): Promise<T> {
  await requireClientAal2();
  return invokeEdge<T>(functionName, body);
}

export const adminAuthService = {
  async signIn(email: string, password: string): Promise<{ hasVerifiedTotp: boolean }> {
    const normalizedEmail = email.trim().toLowerCase();
    if (!ADMIN_EMAILS.has(normalizedEmail)) {
      throw new InvitationAdapterError('ACCESS_DENIED', 'La cuenta no está autorizada.');
    }
    if (!password || password.length > 1024) {
      throw authError('Las credenciales no son válidas.');
    }

    const client = getSupabaseClient();
    const { data, error } = await client.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });
    if (error || !data.user?.email_confirmed_at || !data.user.email) {
      await client.auth.signOut();
      throw authError('No fue posible validar la cuenta administrativa.');
    }
    if (!ADMIN_EMAILS.has(data.user.email.trim().toLowerCase())) {
      await client.auth.signOut();
      throw new InvitationAdapterError('ACCESS_DENIED', 'La cuenta no está autorizada.');
    }

    const { data: factors, error: factorError } = await client.auth.mfa.listFactors();
    if (factorError) {
      await client.auth.signOut();
      throw authError();
    }
    return { hasVerifiedTotp: factors.totp.some((factor) => factor.status === 'verified') };
  },

  async enrollTotp(): Promise<{
    factorId: string;
    qrCode: string;
    secret: string;
    uri: string;
  }> {
    const client = getSupabaseClient();
    const { data: userData, error: userError } = await client.auth.getUser();
    const userEmail = userData.user?.email?.trim().toLowerCase();
    if (
      userError
      || !userData.user?.email_confirmed_at
      || !userEmail
      || !ADMIN_EMAILS.has(userEmail)
    ) {
      throw new InvitationAdapterError('ACCESS_DENIED', 'La cuenta no está autorizada.');
    }
    const { data, error } = await client.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: 'Administración de la invitación',
    });
    if (error || data.type !== 'totp') {
      throw authError('No fue posible iniciar la configuración TOTP.');
    }
    return {
      factorId: data.id,
      qrCode: data.totp.qr_code,
      secret: data.totp.secret,
      uri: data.totp.uri,
    };
  },

  async verifyTotpEnrollment(factorId: string, code: string): Promise<void> {
    if (!/^\d{6,8}$/.test(code)) {
      throw authError('El código TOTP no es válido.');
    }
    const client = getSupabaseClient();
    const { data: factors, error: factorError } = await client.auth.mfa.listFactors();
    const pendingFactor = factors?.all.find(
      (factor) =>
        factor.id === factorId
        && factor.factor_type === 'totp'
        && factor.status === 'unverified',
    );
    if (factorError || !pendingFactor) {
      throw authError('No se encontró el factor TOTP pendiente de esta cuenta.');
    }
    const { error } = await client.auth.mfa.challengeAndVerify({ factorId, code });
    if (error) throw authError('El código TOTP no es válido o ha expirado.');
    await requireClientAal2();
  },

  async verifyTotp(code: string): Promise<void> {
    if (!/^\d{6,8}$/.test(code)) {
      throw authError('El código TOTP no es válido.');
    }

    const client = getSupabaseClient();
    const { data: factorData, error: factorError } = await client.auth.mfa.listFactors();
    const factor = factorData?.totp.find((candidate) => candidate.status === 'verified');
    if (factorError || !factor) {
      throw authError('La cuenta no tiene un factor TOTP verificado.');
    }

    const { data: challenge, error: challengeError } = await client.auth.mfa.challenge({
      factorId: factor.id,
    });
    if (challengeError || !challenge.id) {
      throw authError('No fue posible iniciar la verificación TOTP.');
    }

    const { error: verifyError } = await client.auth.mfa.verify({
      factorId: factor.id,
      challengeId: challenge.id,
      code,
    });
    if (verifyError) {
      throw authError('El código TOTP no es válido o ha expirado.');
    }
    await requireClientAal2();
  },

  async claimAccess(): Promise<void> {
    const result = await invokeAdmin<{ authorized: boolean }>('admin-claim', {});
    if (result.authorized !== true) {
      throw new InvitationAdapterError('ACCESS_DENIED', 'La cuenta no está autorizada.');
    }
  },

  async signOut(): Promise<void> {
    const { error } = await getSupabaseClient().auth.signOut();
    if (error) throw authError();
  },
};

export const adminInvitationService = {
  create(displayName: string, maxSeats: number) {
    return invokeAdmin<{
      invitationId: string;
      token: string;
      displayName: string;
      maxSeats: number;
    }>('admin-invitations', { action: 'create', displayName, maxSeats });
  },
  update(invitationId: string, displayName: string, maxSeats: number) {
    return invokeAdmin<{ updated: boolean }>('admin-invitations', {
      action: 'update',
      invitationId,
      displayName,
      maxSeats,
    });
  },
  correctRsvp(input: {
    invitationId: string;
    status: 'confirmed' | 'declined';
    attendingSeats?: number;
    rsvpNote?: string;
    reason: string;
  }) {
    return invokeAdmin('admin-invitations', { action: 'correct-rsvp', ...input });
  },
  regenerateToken(invitationId: string) {
    return invokeAdmin<{ token: string; tokenGeneration: number }>('admin-invitations', {
      action: 'regenerate-token',
      invitationId,
    });
  },
  revokeToken(invitationId: string) {
    return invokeAdmin<{ revoked: boolean }>('admin-invitations', {
      action: 'revoke-token',
      invitationId,
    });
  },
  archive(invitationId: string, reason: string) {
    return invokeAdmin<{ archived: boolean }>('admin-invitations', {
      action: 'archive',
      invitationId,
      reason,
    });
  },
  list(input: {
    status?: 'pending' | 'confirmed' | 'declined';
    search?: string;
    limit?: number;
    offset?: number;
  } = {}) {
    return invokeAdmin('admin-invitations', { action: 'list', ...input });
  },
};

export const adminDataService = {
  letters(invitationId?: string) {
    return invokeAdmin('admin-letters', invitationId ? { invitationId } : {});
  },
  songs(format: 'json' | 'csv' = 'json') {
    return invokeAdmin<unknown>('admin-songs', { format });
  },
  contacts(reason: string, format: 'json' | 'csv' = 'json') {
    return invokeAdmin<unknown>('admin-contacts', { reason, format });
  },
  audit(limit = 100) {
    return invokeAdmin('admin-audit', { limit });
  },
  setContactPurgeDate(deleteAfter: string, reason: string) {
    return invokeAdmin('admin-retention', {
      action: 'set-contact-purge-date',
      deleteAfter,
      reason,
    });
  },
  purgeExpiredData(reason: string) {
    return invokeAdmin('admin-retention', { action: 'purge-expired-data', reason });
  },
};

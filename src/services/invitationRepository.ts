import { localInvitationAdapter } from './invitationAdapter';
import { getSupabaseClient } from './supabaseClient';
import { SupabaseInvitationRepository } from './supabaseInvitationRepository';
import type { InvitationRepository } from '../types/invitation';

const backend = import.meta.env.VITE_INVITATION_BACKEND?.trim() || 'mock';

if (backend !== 'mock' && backend !== 'supabase') {
  throw new Error('VITE_INVITATION_BACKEND debe ser mock o supabase.');
}

let selectedRepository: InvitationRepository = localInvitationAdapter;
if (backend === 'supabase') {
  getSupabaseClient();
  selectedRepository = new SupabaseInvitationRepository();
}

export const invitationRepository = selectedRepository;

/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_INVITATION_BACKEND?: 'mock' | 'supabase';
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

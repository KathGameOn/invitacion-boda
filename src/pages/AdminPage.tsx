import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Gift,
  Headphones,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Mail,
  Music2,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  UserRound,
  X,
} from 'lucide-react';
import { InvitationAdapterError } from '../types/invitation';
import {
  adminAuthService,
  adminDataService,
  adminInvitationService,
} from '../services/adminService';
import { getSupabaseClient } from '../services/supabaseClient';
import {
  ADMIN_DEMO_DATA,
  adminRows,
  adminText,
  adminValue,
  formatAdminDate,
  summarizeInvitations,
  type AdminRow,
  type InvitationSummary,
} from '../services/adminPresentation';
import './AdminPage.css';

type Section = 'dashboard' | 'invitations' | 'rsvp' | 'letters' | 'playlist' | 'contacts' | 'audit';
type AuthStage = 'loading' | 'login' | 'verify' | 'enroll' | 'ready' | 'unavailable';
type InvitationFilter = 'all' | 'pending' | 'confirmed' | 'declined';
type ModalMode = 'edit' | 'correct' | null;

const PAGE_SIZE = 50;
const DASHBOARD_PAGE_SIZE = 100;
const MAX_DASHBOARD_ROWS = 20_000;

const navigation: Array<{
  id: Section;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Resumen', icon: LayoutDashboard },
  { id: 'invitations', label: 'Invitaciones', icon: Users },
  { id: 'rsvp', label: 'Confirmaciones', icon: Check },
  { id: 'letters', label: 'Cartas privadas', icon: BookOpen },
  { id: 'playlist', label: 'Playlist', icon: Music2 },
  { id: 'contacts', label: 'Contactos', icon: Mail },
  { id: 'audit', label: 'Auditoría', icon: ShieldCheck },
];

const columns: Record<Exclude<Section, 'dashboard'>, Array<{ key: string; label: string }>> = {
  invitations: [
    { key: 'display_name', label: 'Invitación / grupo' },
    { key: 'status', label: 'Estado' },
    { key: 'max_seats', label: 'Cupos' },
    { key: 'attending_seats', label: 'Asistentes' },
    { key: 'available_seats', label: 'Cupos disponibles' },
    { key: 'token_active', label: 'Enlace activo' },
    { key: 'token_generation', label: 'Generación' },
    { key: 'responded_at', label: 'Respondida' },
  ],
  rsvp: [
    { key: 'display_name', label: 'Invitación / grupo' },
    { key: 'status', label: 'Estado' },
    { key: 'max_seats', label: 'Cupos' },
    { key: 'attending_seats', label: 'Asistentes' },
    { key: 'available_seats', label: 'Cupos disponibles' },
    { key: 'responded_at', label: 'Respondida' },
  ],
  letters: [
    { key: 'author_name', label: 'Remitente' },
    { key: 'title', label: 'Título' },
    { key: 'message', label: 'Dedicatoria privada' },
    { key: 'created_at', label: 'Recibida' },
  ],
  playlist: [
    { key: 'song_title', label: 'Canción' },
    { key: 'artist', label: 'Artista' },
    { key: 'spotify_url', label: 'Spotify' },
    { key: 'dedication', label: 'Dedicatoria' },
    { key: 'submitted_by', label: 'Remitente (privado)' },
    { key: 'created_at', label: 'Sugerida' },
  ],
  contacts: [
    { key: 'display_name', label: 'Invitación / grupo' },
    { key: 'email', label: 'Correo autorizado' },
    { key: 'phone', label: 'Teléfono autorizado' },
    { key: 'consent_at', label: 'Consentimiento' },
    { key: 'consent_version', label: 'Versión' },
  ],
  audit: [
    { key: 'action', label: 'Acción' },
    { key: 'actor_user_id', label: 'Administrador' },
    { key: 'invitation_id', label: 'Invitación' },
    { key: 'reason', label: 'Motivo' },
    { key: 'details', label: 'Detalles' },
    { key: 'created_at', label: 'Fecha' },
  ],
};

function isRecord(value: unknown): value is AdminRow {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function rowId(row: AdminRow): string {
  return String(adminValue(row, 'invitation_id', 'id') ?? '');
}

function csvFromResponse(value: unknown): string {
  if (typeof value === 'string') return value;
  if (isRecord(value)) {
    for (const key of ['csv', 'content', 'data']) {
      if (typeof value[key] === 'string') return value[key];
    }
  }
  throw new Error('El servidor no devolvió un archivo CSV válido.');
}

function downloadCsv(csv: string, filename: string): void {
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function isAuthFailure(error: unknown): boolean {
  return error instanceof InvitationAdapterError
    && (error.code === 'AUTH_REQUIRED' || error.code === 'ACCESS_DENIED');
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'No fue posible completar la operación.';
}

function formatStatus(value: unknown): string {
  if (value === 'pending') return 'Pendiente';
  if (value === 'confirmed') return 'Confirmada';
  if (value === 'declined') return 'Declinada';
  if (value === true) return 'Sí';
  if (value === false) return 'No';
  return adminText(value);
}

function valueForColumn(row: AdminRow, key: string): unknown {
  if (key !== 'available_seats') return adminValue(row, key);
  const rawMaximum = adminValue(row, 'max_seats', 'maxSeats');
  if (rawMaximum === null) return null;
  const maximum = Number(rawMaximum);
  const attending = Number(adminValue(row, 'attending_seats', 'attendingSeats') ?? 0);
  if (!Number.isFinite(maximum) || !Number.isFinite(attending)) return null;
  return Math.max(0, maximum - attending);
}

function displayCell(key: string, value: unknown): string | JSX.Element {
  if (key.endsWith('_at') || key === 'created_at' || key === 'responded_at') {
    return formatAdminDate(value);
  }
  if (key === 'status' || key === 'token_active') return formatStatus(value);
  if (key === 'spotify_url' && typeof value === 'string') {
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' && url.hostname === 'open.spotify.com') {
        return (
          <a href={url.toString()} target="_blank" rel="noopener noreferrer">
            Abrir enlace
          </a>
        );
      }
    } catch {
      return 'Enlace no válido';
    }
  }
  return adminText(value);
}

function MetricCard({
  label,
  value,
  icon: Icon,
  detail,
}: {
  label: string;
  value: string | number;
  icon: typeof Users;
  detail?: string;
}) {
  return (
    <article className="admin-metric">
      <span className="admin-metric-icon" aria-hidden="true"><Icon size={19} /></span>
      <p>{label}</p>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </article>
  );
}

export function AdminPage() {
  const isDemo = import.meta.env.DEV && import.meta.env.VITE_INVITATION_BACKEND !== 'supabase';
  const backendConfigured = Boolean(
    import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY,
  );
  const [authStage, setAuthStage] = useState<AuthStage>('loading');
  const [section, setSection] = useState<Section>('dashboard');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [sessionExpired, setSessionExpired] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [pendingFactorId, setPendingFactorId] = useState('');
  const [enrollment, setEnrollment] = useState<{
    factorId: string;
    qrCode: string;
    secret: string;
    uri: string;
  } | null>(null);
  const [rows, setRows] = useState<AdminRow[]>([]);
  const [summary, setSummary] = useState<InvitationSummary | null>(null);
  const [partialSummary, setPartialSummary] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [page, setPage] = useState(0);
  const [invitationFilter, setInvitationFilter] = useState<InvitationFilter>('all');
  const [search, setSearch] = useState('');
  const [localSearch, setLocalSearch] = useState('');
  const [sortNewestFirst, setSortNewestFirst] = useState(true);
  const [contactReason, setContactReason] = useState('');
  const [contactReasonForLoad, setContactReasonForLoad] = useState('');
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [selectedInvitation, setSelectedInvitation] = useState<AdminRow | null>(null);
  const [issuedToken, setIssuedToken] = useState('');
  const [createName, setCreateName] = useState('');
  const [createGroupType, setCreateGroupType] = useState<'individual' | 'couple' | 'family'>('individual');
  const [createSeats, setCreateSeats] = useState(1);
  const [editName, setEditName] = useState('');
  const [editSeats, setEditSeats] = useState(1);
  const [correctionStatus, setCorrectionStatus] = useState<'confirmed' | 'declined'>('confirmed');
  const [correctionSeats, setCorrectionSeats] = useState(1);
  const [correctionNote, setCorrectionNote] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [auditReason, setAuditReason] = useState('');

  const finishAuthentication = useCallback(async () => {
    await adminAuthService.claimAccess();
    setSessionExpired(false);
    setError('');
    setAuthStage('ready');
  }, []);

  useEffect(() => {
    if (isDemo) {
      setAuthStage('ready');
      return;
    }

    if (!backendConfigured || import.meta.env.VITE_INVITATION_BACKEND !== 'supabase') {
      setAuthStage('unavailable');
      return;
    }

    let active = true;
    let subscription: { unsubscribe: () => void } | undefined;

    const restoreSession = async () => {
      try {
        const client = getSupabaseClient();
        const { data: authState, error: sessionError } = await client.auth.getSession();
        if (sessionError) throw sessionError;
        const session = authState.session;
        if (!session) {
          if (active) setAuthStage('login');
          return;
        }

        const [{ data: userData, error: userError }, { data: assurance, error: assuranceError }, { data: factorData, error: factorError }] =
          await Promise.all([
            client.auth.getUser(),
            client.auth.mfa.getAuthenticatorAssuranceLevel(),
            client.auth.mfa.listFactors(),
          ]);
        if (userError || assuranceError || factorError) {
          throw userError ?? assuranceError ?? factorError;
        }

        const user = userData.user;
        if (!user?.email || !user.email_confirmed_at) {
          await adminAuthService.signOut();
          if (active) {
            setError('La cuenta debe tener el correo confirmado para acceder.');
            setAuthStage('login');
          }
          return;
        }

        const verifiedTotp = factorData.totp.some((factor) => factor.status === 'verified');
        if (active) {
          if (!verifiedTotp) {
            setAuthStage('enroll');
          } else if (assurance.currentLevel !== 'aal2') {
            setAuthStage('verify');
          } else {
            await finishAuthentication();
          }
        }
      } catch (restoreError) {
        if (active) {
          setError(errorMessage(restoreError));
          setAuthStage('login');
        }
      }
    };

    try {
      const client = getSupabaseClient();
      const authSubscription = client.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_OUT' && active) {
          setAuthStage('login');
          setSessionExpired(true);
          setError('La sesión administrativa terminó. Iniciad sesión de nuevo.');
        }
      });
      subscription = authSubscription.data.subscription;
    } catch (clientError) {
      setError(errorMessage(clientError));
      setAuthStage('unavailable');
    }

    void restoreSession();
    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [backendConfigured, finishAuthentication, isDemo]);

  useEffect(() => {
    if (authStage !== 'ready') return;
    let active = true;
    setLoading(true);
    setError('');
    setNotice('');

    const load = async () => {
      try {
        if (section === 'dashboard') {
          if (isDemo) {
            const contacts = ADMIN_DEMO_DATA.contacts.length;
            if (active) {
              setSummary(summarizeInvitations(ADMIN_DEMO_DATA.invitations, contacts));
              setPartialSummary(false);
            }
            return;
          }

          const allInvitations: AdminRow[] = [];
          let complete = false;
          for (let offset = 0; offset < MAX_DASHBOARD_ROWS; offset += DASHBOARD_PAGE_SIZE) {
            const batch = adminRows(await adminInvitationService.list({
              limit: DASHBOARD_PAGE_SIZE,
              offset,
            }));
            allInvitations.push(...batch);
            if (batch.length < DASHBOARD_PAGE_SIZE) {
              complete = true;
              break;
            }
          }

          if (active) {
            setSummary(summarizeInvitations(allInvitations, null));
            setPartialSummary(!complete);
          }
          return;
        }

        if (section === 'invitations' || section === 'rsvp') {
          const status = section === 'rsvp' && invitationFilter !== 'all'
            ? invitationFilter
            : undefined;
          const result = isDemo
            ? ADMIN_DEMO_DATA.invitations.filter((row) =>
              (!status || row.status === status)
              && (!search || row.display_name.toLowerCase().includes(search.toLowerCase())),
            ).slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
            : adminRows(await adminInvitationService.list({
              status,
              search: search.trim() || undefined,
              limit: PAGE_SIZE,
              offset: page * PAGE_SIZE,
            }));
          if (active) setRows(result);
          return;
        }

        if (section === 'letters') {
          const result = isDemo ? ADMIN_DEMO_DATA.letters : adminRows(await adminDataService.letters());
          if (active) setRows(result);
          return;
        }
        if (section === 'playlist') {
          const result = isDemo ? ADMIN_DEMO_DATA.songs : adminRows(await adminDataService.songs('json'));
          if (active) setRows(result);
          return;
        }
        if (section === 'contacts') {
          if (isDemo) {
            if (active) setRows(ADMIN_DEMO_DATA.contacts);
            return;
          }
          if (contactReasonForLoad.trim().length < 8) {
            if (active) setRows([]);
            return;
          }
          const result = adminRows(await adminDataService.contacts(contactReasonForLoad.trim(), 'json'));
          if (active) setRows(result);
          return;
        }
        const result = isDemo ? ADMIN_DEMO_DATA.audit : adminRows(await adminDataService.audit(100));
        if (active) setRows(result);
      } catch (loadError) {
        if (!active) return;
        setRows([]);
        setSummary(null);
        if (isAuthFailure(loadError)) {
          setSessionExpired(true);
          setAuthStage('login');
          setError('La sesión administrativa ya no es válida. Iniciad sesión de nuevo.');
          try {
            await adminAuthService.signOut();
          } catch {
            setError('La sesión expiró y no se pudo cerrar automáticamente. Iniciad sesión de nuevo.');
          }
        } else {
          setError(errorMessage(loadError));
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => { active = false; };
  }, [
    authStage,
    contactReasonForLoad,
    invitationFilter,
    isDemo,
    page,
    refreshKey,
    search,
    section,
  ]);

  const filteredRows = useMemo(() => {
    let next = rows;
    const query = localSearch.trim().toLowerCase();
    if (query) {
      next = next.filter((row) => JSON.stringify(row).toLowerCase().includes(query));
    }
    if (section === 'letters' || section === 'playlist') {
      next = [...next].sort((a, b) => {
        const left = String(adminValue(a, 'created_at') ?? '');
        const right = String(adminValue(b, 'created_at') ?? '');
        return sortNewestFirst ? right.localeCompare(left) : left.localeCompare(right);
      });
    }
    return next;
  }, [localSearch, rows, section, sortNewestFirst]);

  const localPageRows = useMemo(() => (
    section === 'invitations' || section === 'rsvp'
      ? filteredRows
      : filteredRows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
  ), [filteredRows, page, section]);

  const invokeOperation = async (operation: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await operation();
      setNotice(success);
      setRefreshKey((value) => value + 1);
    } catch (operationError) {
      if (isAuthFailure(operationError)) {
        setAuthStage('login');
        setSessionExpired(true);
        setError('La sesión administrativa ya no es válida. Iniciad sesión de nuevo.');
        try {
          await adminAuthService.signOut();
        } catch {
          setError('La sesión expiró y no se pudo cerrar automáticamente.');
        }
      } else {
        setError(errorMessage(operationError));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await adminAuthService.signIn(email, password);
      setPassword('');
      if (result.hasVerifiedTotp) {
        setAuthStage('verify');
      } else {
        setAuthStage('enroll');
      }
    } catch (loginError) {
      setError(errorMessage(loginError));
    } finally {
      setBusy(false);
    }
  };

  const handleBeginEnrollment = async () => {
    setBusy(true);
    setError('');
    try {
      const setup = await adminAuthService.enrollTotp();
      setEnrollment(setup);
      setPendingFactorId(setup.factorId);
      setAuthStage('enroll');
    } catch (enrollmentError) {
      setError(errorMessage(enrollmentError));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyTotp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (authStage === 'enroll') {
        if (!pendingFactorId) throw new Error('Iniciad la configuración del segundo factor.');
        await adminAuthService.verifyTotpEnrollment(pendingFactorId, totpCode);
      } else {
        await adminAuthService.verifyTotp(totpCode);
      }
      setTotpCode('');
      await finishAuthentication();
    } catch (verificationError) {
      setError(errorMessage(verificationError));
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    try {
      await adminAuthService.signOut();
    } catch (signOutError) {
      setError(errorMessage(signOutError));
    } finally {
      setBusy(false);
      setAuthStage('login');
      setRows([]);
      setSummary(null);
      setIssuedToken('');
    }
  };

  const selectSection = (nextSection: Section) => {
    setIssuedToken('');
    setSection(nextSection);
    setPage(0);
    setLocalSearch('');
    setRows([]);
    setError('');
    setNotice('');
  };

  const submitCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isDemo) {
      setNotice('Demostración: no se crean invitaciones ni enlaces reales en este modo.');
      return;
    }
    void invokeOperation(async () => {
      const created = await adminInvitationService.create(createName.trim(), createSeats);
      if (!created.token) throw new Error('El servidor no devolvió el enlace de invitación.');
      setIssuedToken(created.token);
      setCreateName('');
      setCreateSeats(createGroupType === 'individual' ? 1 : createGroupType === 'couple' ? 2 : 3);
      return created;
    }, 'Invitación creada. Guardad el enlace ahora; solo se muestra una vez.');
  };

  const openEdit = (row: AdminRow, mode: Exclude<ModalMode, null>) => {
    setSelectedInvitation(row);
    setModalMode(mode);
    setEditName(String(adminValue(row, 'display_name') ?? ''));
    setEditSeats(Number(adminValue(row, 'max_seats') ?? 1));
    setCorrectionStatus(adminValue(row, 'status') === 'declined' ? 'declined' : 'confirmed');
    setCorrectionSeats(Number(adminValue(row, 'attending_seats') ?? 1));
    setCorrectionNote('');
    setCorrectionReason('');
  };

  const submitEdit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedInvitation) return;
    const invitationId = rowId(selectedInvitation);
    if (!invitationId || isDemo) {
      setNotice('Las modificaciones solo están disponibles con el backend autenticado.');
      return;
    }
    void invokeOperation(
      () => adminInvitationService.update(invitationId, editName.trim(), editSeats),
      'Invitación actualizada.',
    ).then(() => setModalMode(null));
  };

  const submitCorrection = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedInvitation) return;
    const invitationId = rowId(selectedInvitation);
    if (!invitationId || isDemo) {
      setNotice('Las correcciones solo están disponibles con el backend autenticado.');
      return;
    }
    if (correctionReason.trim().length < 8) {
      setError('El motivo de corrección debe tener al menos 8 caracteres.');
      return;
    }
    void invokeOperation(() => adminInvitationService.correctRsvp({
      invitationId,
      status: correctionStatus,
      attendingSeats: correctionStatus === 'confirmed' ? correctionSeats : undefined,
      rsvpNote: correctionNote.trim() || undefined,
      reason: correctionReason.trim(),
    }), 'Respuesta corregida y registrada en auditoría.').then(() => setModalMode(null));
  };

  const issueToken = async (row: AdminRow) => {
    if (isDemo) {
      setNotice('El modo demostración no genera tokens reales.');
      return;
    }
    if (!window.confirm('El enlace anterior dejará de funcionar. ¿Regenerar el token?')) {
      return;
    }
    setIssuedToken('');
    setBusy(true);
    setError('');
    try {
      const result = await adminInvitationService.regenerateToken(rowId(row));
      if (!result.token) throw new Error('El servidor no devolvió el nuevo enlace.');
      setIssuedToken(result.token);
      setNotice('Nuevo enlace generado. El enlace anterior fue invalidado; guardad este token ahora.');
      setRefreshKey((value) => value + 1);
    } catch (tokenError) {
      if (isAuthFailure(tokenError)) {
        setAuthStage('login');
        setSessionExpired(true);
        setError('La sesión administrativa ya no es válida. Iniciad sesión de nuevo.');
      } else {
        setError(errorMessage(tokenError));
      }
    } finally {
      setBusy(false);
    }
  };

  const revokeInvitation = (row: AdminRow) => {
    if (isDemo) {
      setNotice('La revocación real requiere el backend administrativo.');
      return;
    }
    if (!window.confirm('El enlace dejará de dar acceso a esta invitación. ¿Continuar?')) return;
    void invokeOperation(
      () => adminInvitationService.revokeToken(rowId(row)),
      'Enlace revocado.',
    );
  };

  const archiveInvitation = (row: AdminRow) => {
    if (isDemo) {
      setNotice('El archivado real requiere el backend administrativo.');
      return;
    }
    const reason = window.prompt('Motivo del archivado (mínimo 8 caracteres):')?.trim() ?? '';
    if (reason.length < 8) return;
    void invokeOperation(
      () => adminInvitationService.archive(rowId(row), reason),
      'Invitación archivada y registrada en auditoría.',
    );
  };

  const exportCurrent = async () => {
    setBusy(true);
    setError('');
    try {
      const response = section === 'playlist'
        ? await adminDataService.songs('csv')
        : await adminDataService.contacts(contactReasonForLoad.trim(), 'csv');
      const csv = csvFromResponse(response);
      downloadCsv(csv, section === 'playlist' ? 'playlist-boda.csv' : 'contactos-consentidos.csv');
      setNotice('Exportación descargada.');
    } catch (exportError) {
      setError(errorMessage(exportError));
    } finally {
      setBusy(false);
    }
  };

  const runRetention = async (action: 'set-date' | 'purge') => {
    if (isDemo) {
      setNotice('Las operaciones de retención no están disponibles en el modo demostración.');
      return;
    }
    const reason = auditReason.trim();
    if (reason.length < 8) {
      setError('El motivo debe tener al menos 8 caracteres.');
      return;
    }
    if (action === 'purge' && !window.confirm('Esta operación elimina datos vencidos. ¿Confirmáis la ejecución?')) return;
    await invokeOperation(async () => {
      if (action === 'purge') return adminDataService.purgeExpiredData(reason);
      const date = window.prompt('Fecha ISO para eliminación de contactos (AAAA-MM-DD):')?.trim();
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw new Error('La fecha debe tener formato AAAA-MM-DD.');
      }
      return adminDataService.setContactPurgeDate(date, reason);
    }, action === 'purge' ? 'Purga ejecutada.' : 'Fecha de retención actualizada.');
  };

  const sectionTitle = navigation.find((item) => item.id === section)?.label ?? 'Administración';
  const invitationPageHasNext = rows.length === PAGE_SIZE;
  const displayRows = localPageRows;

  if (authStage === 'loading') {
    return <main className="admin-auth-shell"><p role="status">Verificando sesión administrativa…</p></main>;
  }

  if (authStage === 'unavailable') {
    return (
      <main className="admin-auth-shell">
        <section className="admin-auth-card">
          <LockKeyhole aria-hidden="true" />
          <p className="admin-eyebrow">Acceso restringido</p>
          <h1>Panel administrativo</h1>
          <p>El panel requiere el backend Supabase configurado. El modo de demostración está disponible solo durante desarrollo local.</p>
          {error && <p className="admin-error" role="alert">{error}</p>}
          <a className="admin-link" href="/">Volver a la invitación</a>
        </section>
      </main>
    );
  }

  if (authStage === 'login' || authStage === 'verify' || authStage === 'enroll') {
    return (
      <main className="admin-auth-shell">
        <section className="admin-auth-card">
          <a className="admin-back-link" href="/">← Invitación</a>
          <div className="admin-brand-mark"><Gift size={24} /></div>
          <p className="admin-eyebrow">Acceso privado</p>
          <h1>{authStage === 'login' ? 'Administración' : authStage === 'verify' ? 'Verificación TOTP' : 'Configurar segundo factor'}</h1>
          <p className="admin-auth-copy">
            {authStage === 'login'
              ? 'Solo las cuentas administrativas autorizadas pueden continuar.'
              : authStage === 'verify'
                ? 'Confirmad vuestra identidad con el código de la aplicación autenticadora.'
                : 'Escanead el código QR con una aplicación TOTP y confirmad el código generado.'}
          </p>

          {authStage === 'login' && (
            <form className="admin-form" onSubmit={handleLogin}>
              <label>
                Correo autorizado
                <input
                  autoComplete="username"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  maxLength={254}
                />
              </label>
              <label>
                Contraseña
                <input
                  autoComplete="current-password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  maxLength={1024}
                />
              </label>
              <button className="admin-primary-button" type="submit" disabled={busy}>
                {busy ? 'Validando…' : 'Iniciar sesión'}
              </button>
            </form>
          )}

          {authStage === 'enroll' && !enrollment && (
            <button className="admin-primary-button" type="button" disabled={busy} onClick={() => void handleBeginEnrollment()}>
              Configurar autenticación TOTP
            </button>
          )}

          {authStage === 'enroll' && enrollment && (
            <div className="admin-totp-setup">
              <img src={enrollment.qrCode} alt="Código QR para configurar TOTP" />
              <p>Si no podéis escanear el QR, introducid esta clave manualmente:</p>
              <code>{enrollment.secret}</code>
              <a href={enrollment.uri}>Abrir aplicación autenticadora</a>
            </div>
          )}

          {(authStage === 'verify' || enrollment) && (
            <form className="admin-form" onSubmit={(event) => void handleVerifyTotp(event)}>
              <label>
                Código de verificación
                <input
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6,8}"
                  value={totpCode}
                  onChange={(event) => setTotpCode(event.target.value.replace(/\D/g, '').slice(0, 8))}
                  required
                />
              </label>
              <button className="admin-primary-button" type="submit" disabled={busy || totpCode.length < 6}>
                {busy ? 'Verificando…' : 'Verificar y continuar'}
              </button>
            </form>
          )}

          {error && <p className="admin-error" role="alert">{error}</p>}
          {sessionExpired && <p className="admin-warning" role="status">La sesión expiró; volved a autenticaros.</p>}
          {authStage !== 'login' && (
            <button className="admin-auth-cancel" type="button" onClick={() => void handleSignOut()} disabled={busy}>
              Cerrar sesión
            </button>
          )}
          <p className="admin-auth-footnote"><ShieldCheck size={14} /> MFA TOTP y nivel AAL2 obligatorios</p>
        </section>
      </main>
    );
  }

  return (
    <main className="admin-shell">
      <aside className="admin-sidebar">
        <a className="admin-sidebar-brand" href="/">
          <span className="admin-brand-mark"><Gift size={21} /></span>
          <span><strong>K &amp; A</strong><small>Administración</small></span>
        </a>
        <nav aria-label="Navegación administrativa" className="admin-navigation">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={section === id ? 'is-active' : ''}
              aria-current={section === id ? 'page' : undefined}
              onClick={() => selectSection(id)}
            >
              <Icon size={17} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="admin-sidebar-bottom">
          <span className="admin-auth-state"><ShieldCheck size={15} /> {isDemo ? 'Demo local' : 'Sesión protegida'}</span>
          {!isDemo && (
            <button className="admin-signout" type="button" onClick={() => void handleSignOut()} disabled={busy}>
              <LogOut size={16} /> Cerrar sesión
            </button>
          )}
          <a className="admin-sidebar-home" href="/">Volver a la invitación</a>
        </div>
      </aside>

      <section className="admin-main">
        {isDemo && (
          <div className="admin-demo-banner" role="status">
            <span><ShieldCheck size={17} /> DEMOSTRACIÓN LOCAL — Datos ficticios; no hay sesión real ni conexión de administración.</span>
            <span>Las acciones con efectos reales están deshabilitadas.</span>
          </div>
        )}
        <header className="admin-topbar">
          <div>
            <p className="admin-eyebrow">Kathy &amp; Andrés · Gestión privada</p>
            <h1>{sectionTitle}</h1>
          </div>
          <div className="admin-topbar-actions">
            {!isDemo && <span className="admin-protected-badge"><LockKeyhole size={14} /> Privado · AAL2</span>}
            <button
              type="button"
              className="admin-icon-button"
              aria-label="Actualizar sección"
              title="Actualizar"
              disabled={loading || busy}
              onClick={() => setRefreshKey((value) => value + 1)}
            >
              <RefreshCw size={17} />
            </button>
            {!isDemo && (
              <button className="admin-mobile-signout" type="button" onClick={() => void handleSignOut()} aria-label="Cerrar sesión">
                <LogOut size={17} />
              </button>
            )}
          </div>
        </header>

        {error && <div className="admin-error admin-alert" role="alert">{error}</div>}
        {notice && (
          <div className="admin-success admin-alert" role="status">
            <span>{notice}</span>
            <button type="button" aria-label="Cerrar aviso" onClick={() => { setNotice(''); setIssuedToken(''); }}><X size={16} /></button>
          </div>
        )}
        {issuedToken && (
          <div className="admin-token-notice" role="alert">
            <div>
              <strong>Enlace privado — copiar ahora</strong>
              <p>El token no se guardará. Esta vista es la única oportunidad de copiarlo.</p>
              <code>{window.location.origin}/invitacion/{encodeURIComponent(issuedToken)}</code>
            </div>
            <button
              className="admin-secondary-button"
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(`${window.location.origin}/invitacion/${encodeURIComponent(issuedToken)}`)
                  .then(() => setNotice('Enlace copiado al portapapeles.'))
                  .catch(() => setError('No se pudo copiar; seleccionad el enlace manualmente.'));
              }}
            >
              Copiar enlace
            </button>
            <button className="admin-icon-button" type="button" aria-label="Ocultar token" onClick={() => setIssuedToken('')}><X size={16} /></button>
          </div>
        )}

        {section === 'dashboard' && (
          <DashboardContent
            summary={summary}
            loading={loading}
            partial={partialSummary}
            onNavigate={selectSection}
            onRetention={(action) => void runRetention(action)}
            auditReason={auditReason}
            setAuditReason={setAuditReason}
            isDemo={isDemo}
          />
        )}

        {(section === 'invitations' || section === 'rsvp') && (
          <section className="admin-content">
            {section === 'invitations' && (
              <CreateInvitation
                name={createName}
                setName={setCreateName}
                groupType={createGroupType}
                setGroupType={(value) => {
                  setCreateGroupType(value);
                  setCreateSeats(value === 'individual' ? 1 : value === 'couple' ? 2 : 3);
                }}
                seats={createSeats}
                setSeats={setCreateSeats}
                onSubmit={submitCreate}
                busy={busy}
                isDemo={isDemo}
              />
            )}
            <div className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <h2>{section === 'rsvp' ? 'Respuestas registradas' : 'Invitaciones'}</h2>
                  <p>Los cambios se procesan en las operaciones administrativas autorizadas.</p>
                </div>
              </div>
              <div className="admin-toolbar">
                <label className="admin-search">
                  <Search size={16} aria-hidden="true" />
                  <span className="sr-only">Buscar invitación</span>
                  <input
                    value={search}
                    onChange={(event) => { setSearch(event.target.value); setPage(0); }}
                    placeholder="Buscar por nombre…"
                    maxLength={100}
                  />
                </label>
                {section === 'rsvp' && (
                  <label className="admin-select-label">
                    Estado
                    <select value={invitationFilter} onChange={(event) => {
                      setInvitationFilter(event.target.value as InvitationFilter);
                      setPage(0);
                    }}>
                      <option value="all">Todos</option>
                      <option value="confirmed">Confirmadas</option>
                      <option value="pending">Pendientes</option>
                      <option value="declined">Declinadas</option>
                    </select>
                  </label>
                )}
              </div>
              <RecordTable
                section={section}
                rows={displayRows}
                loading={loading}
                isDemo={isDemo}
                onEdit={(row) => openEdit(row, 'edit')}
                onCorrect={(row) => openEdit(row, 'correct')}
                onRegenerate={(row) => void issueToken(row)}
                onRevoke={revokeInvitation}
                onArchive={archiveInvitation}
              />
              <Pagination
                page={page}
                onPage={setPage}
                hasPrevious={page > 0}
                hasNext={section === 'invitations' || section === 'rsvp'
                  ? invitationPageHasNext
                  : rows.length > 0 && filteredRows.length > (page + 1) * PAGE_SIZE}
              />
            </div>
          </section>
        )}

        {section === 'letters' && (
          <RecordsContent
            title="Dedicatorias privadas"
            description="Solo administradores autorizados pueden consultar estas cartas."
            section={section}
            rows={filteredRows}
            pageRows={displayRows}
            page={page}
            setPage={setPage}
            loading={loading}
            localSearch={localSearch}
            setLocalSearch={setLocalSearch}
            sortNewestFirst={sortNewestFirst}
            setSortNewestFirst={setSortNewestFirst}
          />
        )}

        {section === 'playlist' && (
          <RecordsContent
            title="Playlist colaborativa"
            description="La identidad del remitente se muestra solo en esta vista administrativa."
            section={section}
            rows={filteredRows}
            pageRows={displayRows}
            page={page}
            setPage={setPage}
            loading={loading}
            localSearch={localSearch}
            setLocalSearch={setLocalSearch}
            sortNewestFirst={sortNewestFirst}
            setSortNewestFirst={setSortNewestFirst}
            onExport={isDemo ? undefined : () => void exportCurrent()}
            busy={busy}
          />
        )}

        {section === 'contacts' && (
          <section className="admin-content">
            <div className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <h2>Contactos con consentimiento</h2>
                  <p>Solo grupos confirmados que autorizaron recordatorios manuales.</p>
                </div>
              </div>
              <div className="admin-contact-reason">
                <label>
                  Motivo de consulta (queda auditado; no incluyáis datos personales)
                  <input
                    value={contactReason}
                    onChange={(event) => setContactReason(event.target.value)}
                    minLength={8}
                    maxLength={500}
                    placeholder="Ej.: Preparar coordinación manual del evento"
                  />
                </label>
                <button
                  className="admin-secondary-button"
                  type="button"
                  disabled={loading || contactReason.trim().length < 8}
                  onClick={() => {
                    setContactReasonForLoad(contactReason.trim());
                    setPage(0);
                    setRefreshKey((value) => value + 1);
                  }}
                >
                  Consultar contactos
                </button>
                <button
                  className="admin-secondary-button"
                  type="button"
                  disabled={busy || isDemo || rows.length === 0 || contactReasonForLoad.trim().length < 8}
                  onClick={() => void exportCurrent()}
                >
                  <Download size={15} /> Exportar CSV
                </button>
              </div>
              <div className="admin-toolbar">
                <label className="admin-search">
                  <Search size={16} aria-hidden="true" />
                  <span className="sr-only">Filtrar contactos</span>
                  <input
                    value={localSearch}
                    onChange={(event) => { setLocalSearch(event.target.value); setPage(0); }}
                    placeholder="Filtrar contactos…"
                  />
                </label>
              </div>
              {!isDemo && <p className="admin-inline-note">El CSV contiene todos los contactos autorizados; el filtro solo afecta esta vista.</p>}
              {isDemo && <p className="admin-inline-note">Los datos visibles son ficticios y no se pueden exportar.</p>}
              <RecordsTable section="contacts" rows={displayRows} loading={loading} />
            </div>
          </section>
        )}

        {section === 'audit' && (
          <RecordsContent
            title="Registro de auditoría"
            description="Acciones administrativas devueltas por el RPC de auditoría."
            section={section}
            rows={filteredRows}
            pageRows={displayRows}
            page={page}
            setPage={setPage}
            loading={loading}
            localSearch={localSearch}
            setLocalSearch={setLocalSearch}
          />
        )}
      </section>

      {modalMode && selectedInvitation && (
        <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setModalMode(null);
        }}>
          <section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="admin-modal-title">
            <button type="button" className="admin-modal-close" aria-label="Cerrar" onClick={() => setModalMode(null)}><X size={19} /></button>
            {modalMode === 'edit' ? (
              <>
                <p className="admin-eyebrow">Edición administrativa</p>
                <h2 id="admin-modal-title">Editar invitación</h2>
                <form className="admin-form" onSubmit={submitEdit}>
                  <label>Nombre del grupo
                    <input value={editName} onChange={(event) => setEditName(event.target.value)} maxLength={120} required />
                  </label>
                  <label>Cupos asignados
                    <input type="number" min={1} value={editSeats} onChange={(event) => setEditSeats(Number(event.target.value))} required />
                  </label>
                  {isDemo && <p className="admin-warning">Vista de demostración: no se puede guardar.</p>}
                  <button className="admin-primary-button" type="submit" disabled={busy || isDemo}>Guardar cambios</button>
                </form>
              </>
            ) : (
              <>
                <p className="admin-eyebrow">Acción auditada</p>
                <h2 id="admin-modal-title">Corregir respuesta RSVP</h2>
                <form className="admin-form" onSubmit={submitCorrection}>
                  <label>Respuesta
                    <select value={correctionStatus} onChange={(event) => setCorrectionStatus(event.target.value as 'confirmed' | 'declined')}>
                      <option value="confirmed">Confirmada</option>
                      <option value="declined">Declinada</option>
                    </select>
                  </label>
                  {correctionStatus === 'confirmed' && (
                    <label>Asistentes (máximo {adminText(adminValue(selectedInvitation, 'max_seats'))})
                      <input
                        type="number"
                        min={1}
                        max={Number(adminValue(selectedInvitation, 'max_seats') ?? 1)}
                        value={correctionSeats}
                        onChange={(event) => setCorrectionSeats(Number(event.target.value))}
                        required
                      />
                    </label>
                  )}
                  <label>Nota RSVP (opcional)
                    <textarea value={correctionNote} onChange={(event) => setCorrectionNote(event.target.value)} maxLength={500} rows={2} />
                  </label>
                  <label>Motivo obligatorio
                    <textarea value={correctionReason} onChange={(event) => setCorrectionReason(event.target.value)} minLength={8} maxLength={500} required rows={3} />
                  </label>
                  {isDemo && <p className="admin-warning">Vista de demostración: no se puede guardar.</p>}
                  <button className="admin-primary-button" type="submit" disabled={busy || isDemo}>Guardar corrección</button>
                </form>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

function DashboardContent({
  summary,
  loading,
  partial,
  onNavigate,
  onRetention,
  auditReason,
  setAuditReason,
  isDemo,
}: {
  summary: InvitationSummary | null;
  loading: boolean;
  partial: boolean;
  onNavigate: (section: Section) => void;
  onRetention: (action: 'set-date' | 'purge') => void;
  auditReason: string;
  setAuditReason: (reason: string) => void;
  isDemo: boolean;
}) {
  if (loading && !summary) {
    return <section className="admin-content"><p className="admin-loading" role="status">Cargando datos administrativos…</p></section>;
  }
  if (!summary) {
    return <section className="admin-content"><p className="admin-empty">No se pudo cargar el resumen desde los servicios disponibles.</p></section>;
  }

  const prefix = partial ? '≥ ' : '';
  const metricValue = (value: number | null) => value === null ? '—' : `${prefix}${value.toLocaleString('es-CO')}`;

  return (
    <section className="admin-content">
      {partial && <p className="admin-warning">Resumen parcial: se alcanzó el máximo de registros consultados. No representa el total completo.</p>}
      <div className="admin-metrics-grid">
        <MetricCard label="Invitaciones" value={metricValue(summary.invitations)} icon={Users} detail={partial ? 'mínimo registrado' : 'total consultado'} />
        <MetricCard label="Cupos asignados" value={metricValue(summary.assignedSeats)} icon={UserRound} />
        <MetricCard label="Asistentes confirmados" value={metricValue(summary.confirmedSeats)} icon={Check} />
        <MetricCard label="Confirmadas" value={metricValue(summary.confirmed)} icon={Check} />
        <MetricCard label="Pendientes" value={metricValue(summary.pending)} icon={FileText} />
        <MetricCard label="Declinadas" value={metricValue(summary.declined)} icon={Archive} />
        <MetricCard
          label="Con consentimiento"
          value={metricValue(summary.consentedContacts)}
          icon={Mail}
          detail={isDemo ? 'dato ficticio de demostración' : 'requiere conteo agregado sin datos personales'}
        />
      </div>

      <div className="admin-dashboard-grid">
        <article className="admin-panel admin-quick-panel">
          <div className="admin-panel-heading">
            <div><h2>Accesos rápidos</h2><p>Consultas basadas en los servicios administrativos disponibles.</p></div>
          </div>
          <div className="admin-quick-links">
            <button type="button" onClick={() => onNavigate('invitations')}><Users size={17} /> Gestionar invitaciones <ChevronRight size={16} /></button>
            <button type="button" onClick={() => onNavigate('rsvp')}><Check size={17} /> Revisar respuestas <ChevronRight size={16} /></button>
            <button type="button" onClick={() => onNavigate('letters')}><BookOpen size={17} /> Leer dedicatorias privadas <ChevronRight size={16} /></button>
            <button type="button" onClick={() => onNavigate('playlist')}><Headphones size={17} /> Administrar playlist <ChevronRight size={16} /></button>
          </div>
        </article>

        <article className="admin-panel admin-retention-panel">
          <div className="admin-panel-heading">
            <div><h2>Retención de datos</h2><p>Acciones manuales auditadas; no hay tareas programadas.</p></div>
          </div>
          <label>
            Motivo (mínimo 8 caracteres; sin datos personales)
            <input value={auditReason} onChange={(event) => setAuditReason(event.target.value)} maxLength={500} />
          </label>
          <div className="admin-retention-actions">
            <button type="button" className="admin-secondary-button" disabled={isDemo || auditReason.trim().length < 8} onClick={() => onRetention('set-date')}>Definir retención de contactos</button>
            <button type="button" className="admin-danger-button" disabled={isDemo || auditReason.trim().length < 8} onClick={() => onRetention('purge')}>Ejecutar purga vencida</button>
          </div>
          {isDemo && <small>Disponible únicamente al conectar el servicio administrativo real.</small>}
        </article>
      </div>
    </section>
  );
}

function CreateInvitation({
  name,
  setName,
  groupType,
  setGroupType,
  seats,
  setSeats,
  onSubmit,
  busy,
  isDemo,
}: {
  name: string;
  setName: (value: string) => void;
  groupType: 'individual' | 'couple' | 'family';
  setGroupType: (value: 'individual' | 'couple' | 'family') => void;
  seats: number;
  setSeats: (value: number) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  busy: boolean;
  isDemo: boolean;
}) {
  return (
    <div className="admin-panel admin-create-panel">
      <div className="admin-panel-heading">
        <div><h2>Nueva invitación</h2><p>El backend genera el token seguro y solo lo devuelve una vez.</p></div>
      </div>
      <form className="admin-create-form" onSubmit={onSubmit}>
        <label>Tipo de grupo
          <select value={groupType} onChange={(event) => setGroupType(event.target.value as 'individual' | 'couple' | 'family')}>
            <option value="individual">Individual</option>
            <option value="couple">Pareja</option>
            <option value="family">Grupo familiar</option>
          </select>
        </label>
        <label>Nombre identificativo
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} placeholder="Ej.: Grupo familiar (solo uso interno)" required />
        </label>
        <label>Cupos asignados
          <input type="number" min={1} value={seats} onChange={(event) => setSeats(Number(event.target.value))} required />
        </label>
        <button className="admin-primary-button" type="submit" disabled={busy || !name.trim() || isDemo}>
          Crear invitación segura
        </button>
      </form>
      <p className="admin-inline-note">El tipo solo sugiere los cupos; el registro conserva el nombre y los cupos aceptados por el backend.</p>
      {isDemo && <p className="admin-inline-note">La demostración no crea invitados ni tokens.</p>}
    </div>
  );
}

function RecordTable({
  section,
  rows,
  loading,
  isDemo,
  onEdit,
  onCorrect,
  onRegenerate,
  onRevoke,
  onArchive,
}: {
  section: 'invitations' | 'rsvp';
  rows: AdminRow[];
  loading: boolean;
  isDemo: boolean;
  onEdit: (row: AdminRow) => void;
  onCorrect: (row: AdminRow) => void;
  onRegenerate: (row: AdminRow) => void;
  onRevoke: (row: AdminRow) => void;
  onArchive: (row: AdminRow) => void;
}) {
  const tableColumns = columns[section];
  return (
    <div className="admin-table-wrap" role="region" aria-label="Tabla de resultados desplazable" tabIndex={0}>
      <table className="admin-table">
        <thead><tr>
          {tableColumns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}
          <th scope="col">Acciones</th>
        </tr></thead>
        <tbody>
          {loading && <tr><td colSpan={tableColumns.length + 1} className="admin-table-message">Cargando registros…</td></tr>}
          {!loading && rows.length === 0 && <tr><td colSpan={tableColumns.length + 1} className="admin-table-message">No hay registros para mostrar.</td></tr>}
          {!loading && rows.map((row, index) => (
            <tr key={rowId(row) || String(adminValue(row, 'letter_id', 'song_id', 'audit_id') ?? index)}>
              {tableColumns.map(({ key }) => (
                <td key={key} className={key === 'message' || key === 'reason' ? 'admin-cell-long' : ''}>
                  {key === 'attending_seats' && adminValue(row, key) === null
                    ? '—'
                    : displayCell(key, valueForColumn(row, key))}
                </td>
              ))}
              <td className="admin-row-actions">
                <button type="button" title="Editar datos" aria-label="Editar invitación" disabled={isDemo} onClick={() => onEdit(row)}><FileText size={15} /></button>
                <button type="button" title="Corregir respuesta" aria-label="Corregir respuesta" disabled={isDemo} onClick={() => onCorrect(row)}><Check size={15} /></button>
                <button type="button" title="Regenerar enlace" aria-label="Regenerar token" disabled={isDemo} onClick={() => onRegenerate(row)}><RefreshCw size={15} /></button>
                <button type="button" title="Revocar enlace" aria-label="Revocar invitación" disabled={isDemo} onClick={() => onRevoke(row)}><LockKeyhole size={15} /></button>
                <button type="button" title="Archivar invitación" aria-label="Archivar invitación" disabled={isDemo} onClick={() => onArchive(row)}><Archive size={15} /></button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {isDemo && <p className="admin-inline-note">Acciones de escritura deshabilitadas: no se simulan tokens ni correcciones administrativas.</p>}
    </div>
  );
}

function RecordsContent({
  title,
  description,
  section,
  rows,
  pageRows,
  page,
  setPage,
  loading,
  localSearch,
  setLocalSearch,
  sortNewestFirst,
  setSortNewestFirst,
  onExport,
  busy,
}: {
  title: string;
  description: string;
  section: Exclude<Section, 'dashboard' | 'invitations' | 'rsvp' | 'contacts'>;
  rows: AdminRow[];
  pageRows: AdminRow[];
  page: number;
  setPage: (page: number) => void;
  loading: boolean;
  localSearch: string;
  setLocalSearch: (value: string) => void;
  sortNewestFirst?: boolean;
  setSortNewestFirst?: (value: boolean) => void;
  onExport?: () => void;
  busy?: boolean;
}) {
  return (
    <section className="admin-content">
      <div className="admin-panel">
        <div className="admin-panel-heading">
          <div><h2>{title}</h2><p>{description}</p></div>
          {(section === 'letters' || section === 'playlist') && (
            <label className="admin-sort-control">
              Orden
              <button type="button" className="admin-secondary-button" onClick={() => setSortNewestFirst?.(!sortNewestFirst)}>
                {sortNewestFirst ? <><ArrowDown size={15} /> Más recientes</> : <><ArrowUp size={15} /> Más antiguas</>}
              </button>
            </label>
          )}
        </div>
        <div className="admin-toolbar">
          <label className="admin-search">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Filtrar registros</span>
            <input value={localSearch} onChange={(event) => { setLocalSearch(event.target.value); setPage(0); }} placeholder="Filtrar registros…" />
          </label>
          {onExport && (
            <button type="button" className="admin-secondary-button" disabled={busy || rows.length === 0} onClick={onExport}>
              <Download size={15} /> Exportar CSV
            </button>
          )}
        </div>
        <RecordsTable section={section} rows={pageRows} loading={loading} />
        {onExport && <p className="admin-inline-note">La exportación del servidor incluye todas las canciones, no solo la página o el filtro actual.</p>}
        <Pagination
          page={page}
          onPage={setPage}
          hasPrevious={page > 0}
          hasNext={rows.length > (page + 1) * PAGE_SIZE}
        />
      </div>
    </section>
  );
}

function RecordsTable({
  section,
  rows,
  loading,
}: {
  section: Exclude<Section, 'dashboard' | 'invitations' | 'rsvp'>;
  rows: AdminRow[];
  loading: boolean;
}) {
  const tableColumns = columns[section];
  return (
    <div className="admin-table-wrap" role="region" aria-label="Tabla de resultados desplazable" tabIndex={0}>
      <table className="admin-table">
        <thead><tr>{tableColumns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
        <tbody>
          {loading && <tr><td colSpan={tableColumns.length} className="admin-table-message">Cargando registros…</td></tr>}
          {!loading && rows.length === 0 && <tr><td colSpan={tableColumns.length} className="admin-table-message">No hay registros para mostrar.</td></tr>}
          {!loading && rows.map((row, index) => (
            <tr key={String(adminValue(row, 'letter_id', 'song_id', 'invitation_id', 'audit_id') ?? index)}>
              {tableColumns.map(({ key }) => (
                <td key={key} className={key === 'message' || key === 'reason' || key === 'details' ? 'admin-cell-long' : ''}>
                  {displayCell(key, adminValue(row, key))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Pagination({
  page,
  onPage,
  hasPrevious,
  hasNext,
}: {
  page: number;
  onPage: (page: number) => void;
  hasPrevious: boolean;
  hasNext: boolean;
}) {
  return (
    <div className="admin-pagination">
      <button type="button" className="admin-secondary-button" disabled={!hasPrevious} onClick={() => onPage(Math.max(0, page - 1))}>
        <ChevronLeft size={16} /> Anterior
      </button>
      <span>Página {page + 1}</span>
      <button type="button" className="admin-secondary-button" disabled={!hasNext} onClick={() => onPage(page + 1)}>
        Siguiente <ChevronRight size={16} />
      </button>
    </div>
  );
}

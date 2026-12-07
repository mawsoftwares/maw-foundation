import { randomUUID } from 'node:crypto';

import express from 'express';
import {
  signAccessToken,
  hashToken,
  RefreshTokens,
  DEFAULT_ACCESS_TTL_SECONDS,
  type AuthClaims,
  type IRefreshTokenStore,
  ScryptHasher,
  SessionService,
  EmailVerification,
  RegistrationService,
  PasswordResetService,
  PasswordChangeService,
  OtpService,
  MfaService,
  AuthenticationService,
  type AuthenticateContext,
  type ServerSession,
  type ISessionStore,
  type IEmailVerificationStore,
  type IPasswordResetStore,
  type IOtpSecretStore,
  type ILoginAttemptStore,
  type IMfaChallengeStore,
  AccountPurgeService,
  SocialAuthService,
  type ISocialAccountStore,
  PgSocialAccountStore,
  GoogleAuthProvider,
  GitHubAuthProvider,
  hashPasswordForStorage,
} from '@mawsoftwares/auth-core';
import {
  MasterCache,
  filterVisibleRoles,
  syncModules,
  type ISyncStore,
  type ICacheStore,
} from '@mawsoftwares/rbac-core';
import { createDynamicExpressAuth, createFileUploadHandler, createFileRoutes, createSecurityPipeline, createAuthRoutes, handleAuthError, populateRequestContext, createTenantMiddleware, createTenantRoutes, type DynamicAuthedRequest, type UploadedRequest } from '@mawsoftwares/server-express';
import { AlsTenantContextHolder, StaticTenantResolver, type ITenantResolver } from '@mawsoftwares/tenancy';
import { PgTenantRepository } from '@mawsoftwares/postgres';
import { initializeObservability } from '@mawsoftwares/observability';
import { observabilityContextMiddleware, createRequestLogger as createObsRequestLogger } from '@mawsoftwares/observability/adapters/express';
import { LocalFileStorage, PgFileMetadataStore, validateSecuritySecrets } from '@mawsoftwares/platform/server';
import { AesEncryptionService } from '@mawsoftwares/platform/security/AesEncryptionService';
import { MemoryRateLimiter } from '@mawsoftwares/platform/security/MemoryRateLimiter';
import { redact } from '@mawsoftwares/platform/security/LogRedactor';
import { LoginProtection, MemoryTokenBlacklist, resolvePassword, PREHASH_HEADER } from '@mawsoftwares/auth-core';
import { DEFAULT_SECURITY_CONFIG, parseCorsOrigins } from '@mawsoftwares/sdk/security/SecurityConfig';
import multer from 'multer';
import * as path from 'node:path';
import type { Session } from '@mawsoftwares/sdk/contracts/identity';
import type { IUserRepository, UserRecord } from '@mawsoftwares/sdk/contracts/IUserRepository';
import {
  getEnv,
  getEnvBool,
  getEnvInt,
  createLogger,
  HttpStatus,
  createHealthChecker,
  createConfigEngine,
  APP_CONFIG_DEFAULTS,
  setDefaultPhoneRegion,
  type ConfigEngine,
} from '@mawsoftwares/sdk';
import { DEMO_TENANT } from './repo';
import { registry as defaultRegistry } from './modules/index';
import { createStorageModule, loadStorageConfig, STORAGE_LOCAL_GATEWAY_PATH, STORAGE_ROUTE_PREFIX } from './modules/storage';
import { createReportingService } from './reporting-setup';
import { createReportingRoutes } from './reporting-routes';
import {
  PgAuditStore,
  createAuditMiddleware,
  purgeExpired,
  type IAuditStore,
} from '@mawsoftwares/audit';
import {
  AUTH_EVENTS,
  TrackedSessionService,
  createSessionGuard,
  readMaxConcurrentSessions,
  readSessionId,
  recordAuthEvent,
} from './session-control';
import { createCommunication, SmtpNotificationProvider } from '@mawsoftwares/communication';
import { createAuthEmailSender } from './auth-emails';
import {
  QueueService,
  JobRunner,
  WorkerRegistry,
  PgQueueProvider,
} from '@mawsoftwares/queue';
import { DynamicAccessProvider } from '@mawsoftwares/ui-web';
import { schema } from '@mawsoftwares/database';
import { inArray } from 'drizzle-orm';
import {
  ExportService,
  InMemoryHistoryStore,
  ExportFormat,
  type ExportDefinition,
  type IExportDataProvider,
} from '@mawsoftwares/import-export';

import { createOrdersRouter } from './modules/orders/routes';
import { createUsersRouter } from './users-routes';
import { AuthSchemaUsersRepository } from './users-from-auth-pg';
import { createRbacRouter } from './rbac-routes';
import { createMenuRouter } from './menu-routes';
import { createThemeRouter, PgThemeStore } from './theme-routes';
import { createLayoutRouter } from './layout-routes';
import { createLayoutStore, PgLayoutPersistence } from './layout-store';
import { createMessagingRouter } from './messaging-routes';
import { createDevSandboxRouter } from './dev-sandbox';
import type { ModuleRegistry } from '@mawsoftwares/rbac-core';
import { installModules, mountModuleRoutes, type MawModule, type ModuleSelection, type ServableApp } from '@mawsoftwares/server-express';

interface DataLayer {
  db: import('@mawsoftwares/database').DrizzleDb;
  /** Raw pool for modules that own plain-SQL repositories (e.g. storage). */
  pool: import('@mawsoftwares/database').PgPool;
  syncStore: ISyncStore;
  cacheStore: ICacheStore;
  refreshStore: IRefreshTokenStore;
  auditStore: IAuditStore;
  /** The one user store. Login and every auth service read through this port. */
  userRepository: IUserRepository;
  sessionStore: ISessionStore;
  emailVerificationStore: IEmailVerificationStore;
  passwordResetStore: IPasswordResetStore;
  otpSecretStore: IOtpSecretStore;
  loginAttemptStore: ILoginAttemptStore;
  mfaChallengeStore: IMfaChallengeStore;
  socialAccountStore: ISocialAccountStore;
  /** Closes the underlying pool; set only by the layer `createApp` builds itself. */
  close?: () => Promise<void>;
}

export interface CreateAppOptions {
  readonly databaseUrl: string;
  readonly jwtSecret: string;
  readonly port: number;
  /** Pre-built data layer (tests / hosts). When omitted, a Postgres layer is created and closed by `shutdown`. */
  readonly dataLayer?: DataLayer;
  /** Defaults to the module-level registry in `./modules/index`. */
  readonly registry?: ModuleRegistry;
  /** Pluggable modules (see @mawsoftwares/server-express `MawModule`). Their routes are mounted at `routePrefix`. */
  readonly modules?: readonly MawModule[];
  readonly moduleSelection?: ModuleSelection;
  /**
   * Decides which tenant a request belongs to before anyone is authenticated (login, social callback,
   * register, forgot-password). Default: the one configured tenant (`defaultTenantId`), so a caller can
   * never choose its tenant. Swap in a `SubdomainTenantResolver` / `CompositeTenantResolver` for multi-tenant.
   */
  readonly tenantResolver?: ITenantResolver;
  /** Tenant used by the default resolver. Default: the demo tenant of the seed data. */
  readonly defaultTenantId?: string;
}

export interface MawApp extends ServableApp {
  readonly app: express.Express;
  readonly log: ReturnType<ReturnType<typeof initializeObservability>['logger']['child']>;
  readonly isDev: boolean;
  readonly enabledModules: readonly MawModule[];
}

/**
 * Builds the configured Express application without listening. Startup is in `./start`.
 * Hosts may mount `app` in another Express app; call `shutdown()` when done.
 */
export async function createApp(options: CreateAppOptions): Promise<MawApp> {
const obs = initializeObservability();
const log = obs.logger.child('sample-server');

const JWT_SECRET = options.jwtSecret;
const PORT = options.port;
const DATABASE_URL = options.databaseUrl;
const registry = options.registry ?? defaultRegistry;

// ---------------------------------------------------------------------------
// Data layer — Postgres only (auth + users module share the same users table)
// ---------------------------------------------------------------------------


async function buildDataLayer(): Promise<DataLayer> {
  const { createDatabasePool, createDrizzle, closeDatabasePool } = await import('@mawsoftwares/database');
  const pool = await createDatabasePool({ connectionString: DATABASE_URL });
  const db = createDrizzle(pool);
  const { PgSyncStore, PgCacheStore } = await import('./pg-stores');
  const { PgRefreshStore } = await import('./repo-pg');
  const {
    PgUserRepository, PgSessionStore, PgEmailVerificationStore,
    PgPasswordResetStore, PgOtpSecretStore, PgLoginAttemptStore, PgMfaChallengeStore,
  } = await import('./auth-stores-pg');

  log.info('Using Postgres data layer');
  return {
    db,
    pool,
    syncStore: new PgSyncStore(db),
    cacheStore: new PgCacheStore(db),
    refreshStore: new PgRefreshStore(db),
    auditStore: new PgAuditStore(db),
    userRepository: new PgUserRepository(db),
    sessionStore: new PgSessionStore(db),
    emailVerificationStore: new PgEmailVerificationStore(db),
    passwordResetStore: new PgPasswordResetStore(db),
    otpSecretStore: new PgOtpSecretStore(db),
    loginAttemptStore: new PgLoginAttemptStore(db),
    mfaChallengeStore: new PgMfaChallengeStore(db),
    socialAccountStore: new PgSocialAccountStore(db),
    close: () => closeDatabasePool(pool),
  };
}

const data = options.dataLayer ?? await buildDataLayer();

// ---------------------------------------------------------------------------
// Config Engine — multi-level config with precedence
// ---------------------------------------------------------------------------

const config: ConfigEngine = createConfigEngine();

config.loadLayer('environment', {
  nodeEnv: getEnv('NODE_ENV', 'development')!,
  port: PORT,
  databaseUrl: DATABASE_URL ?? '',
  jwtSecret: '[redacted]',
});

config.loadLayer('app', {
  ...(APP_CONFIG_DEFAULTS as unknown as Record<string, string>),
  appName: 'MAW Sample Server',
  appVersion: '0.1.0',
});

setDefaultPhoneRegion(config.getString('phoneRegion', 'IN') ?? 'IN');

log.info('Config engine ready', {
  layers: ['environment', 'app'],
  appName: config.getString('appName'),
  currency: config.getString('defaultCurrency'),
  phoneRegion: config.getString('phoneRegion'),
});

// ---------------------------------------------------------------------------
// Step 1: Registry is already populated (see ./modules/index.ts)
// ---------------------------------------------------------------------------

log.info('Registry loaded', { modules: registry.getAll().length, permissions: registry.getAllPermissions().length });

// ---------------------------------------------------------------------------
// Step 2: Sync engine — auto-upsert permissions to the store on boot
// ---------------------------------------------------------------------------

const syncLog = log.child('sync');

// Pluggable modules: registered once per registry (a duplicate is an error), so tests and hosts that build
// several apps in one process pass their own `registry`. Built-in modules registered at import time are only
// enabled/disabled according to the selection.
const extraModules = await installModules(registry, options.modules ?? [], options.moduleSelection);

/** Modules that are not disabled: what clients may see as entitlements / available modules. */
const activeModules = () => registry.getAll().filter((m) => registry.getStatus(m.key) !== 'disabled');

await syncModules(data.syncStore, registry, syncLog);

// ---------------------------------------------------------------------------
// Step 3: Master cache — loads roles/permissions, auto-refreshes every 5 min
// ---------------------------------------------------------------------------

const cache = new MasterCache(data.cacheStore, 5 * 60 * 1000, syncLog);
await cache.load();
cache.startAutoRefresh();

log.info('Cache loaded', { roles: cache.getCache()!.roles.length, permissions: cache.getCache()!.permissions.length });

// ---------------------------------------------------------------------------
// Step 4: Tenancy — resolve tenant from request headers
// ---------------------------------------------------------------------------

const tenantRepository = new PgTenantRepository(data.db);
const tenantContextHolder = new AlsTenantContextHolder();
const tenantResolver: ITenantResolver = options.tenantResolver
  ?? new StaticTenantResolver({ tenantId: options.defaultTenantId ?? DEMO_TENANT, tenantStatus: 'active' });

// ---------------------------------------------------------------------------
// Step 5: Dynamic auth middleware — uses cache for permission checks
// ---------------------------------------------------------------------------

const tokenBlacklist = new MemoryTokenBlacklist();

const auth = createDynamicExpressAuth({
  jwtSecret: JWT_SECRET,
  cache,
  blacklist: tokenBlacklist,
  loadUserContext: async (claims) => {
    const role = cache.getRoleByCode(claims.role);
    return { roleId: role?.id };
  },
});

// ---------------------------------------------------------------------------
// Refresh tokens
// ---------------------------------------------------------------------------

const refreshTokens = new RefreshTokens(data.refreshStore, 60 * 60 * 24 * 30);

// ---------------------------------------------------------------------------
// New auth services (registration, password reset/change, sessions, MFA)
// ---------------------------------------------------------------------------

const hasher = ScryptHasher;
const userRepository = data.userRepository;
// One active login per user: a new login signs the older ones out. MAX_CONCURRENT_SESSIONS raises the limit.
const sessionService = new TrackedSessionService({
  store: data.sessionStore,
  config: {
    ...DEFAULT_SECURITY_CONFIG.session,
    maxConcurrentSessions: readMaxConcurrentSessions(process.env['MAX_CONCURRENT_SESSIONS']),
  },
});
sessionService.onReplaced = async ({ newSession, replaced }) => {
  for (const old of replaced) {
    await recordAuthEvent(data.auditStore, {
      tenantId: old.tenantId,
      userId: old.userId,
      event: AUTH_EVENTS.replaced,
      session: old,
      details: { replacedBySessionId: newSession.id, newIp: newSession.ipAddress, newUserAgent: newSession.userAgent },
    });
  }
};

const emailVerification = new EmailVerification({
  store: data.emailVerificationStore,
  ttlSeconds: DEFAULT_SECURITY_CONFIG.registration.emailVerificationTtlSeconds,
});

// ---------------------------------------------------------------------------
// Communication — registers SmtpNotificationProvider if env vars are present
// ---------------------------------------------------------------------------

const smtpHost = getEnv('SMTP_HOST');
const smtpPort = getEnvInt('SMTP_PORT', 587);
const smtpUser = getEnv('SMTP_USER');
const smtpPass = getEnv('SMTP_PASS');
const smtpFrom = getEnv('SMTP_FROM') || getEnv('SMTP_USER') || 'no-reply@example.com';
// Mailpit (local sandbox) has no auth — host alone is enough to leave console fallback.
const hasSmtp = Boolean(smtpHost);
const smtpAuth = smtpUser && smtpPass ? { user: smtpUser, pass: smtpPass } : undefined;

const communication = createCommunication({
  logger: log.child('communication'),
  defaultFromEmail: smtpFrom,
  useConsoleProviders: !hasSmtp,
});

if (hasSmtp && smtpHost) {
  log.info('Registering real SMTP email provider', { host: smtpHost, port: smtpPort, auth: Boolean(smtpAuth) });
  communication.registry.register(
    new SmtpNotificationProvider({
      host: smtpHost,
      port: smtpPort,
      ...(smtpAuth !== undefined ? { auth: smtpAuth } : {}),
    })
  );
} else {
  log.warn('SMTP_HOST not set; falling back to Console log provider. For a local inbox run `pnpm mailpit` and set SMTP_HOST=127.0.0.1 SMTP_PORT=1025');
}

const authEmails = createAuthEmailSender({
  emailService: communication.emailService,
  tenantId: DEMO_TENANT,
  webOrigin: getEnv('PUBLIC_WEB_URL', 'http://localhost:5173')!,
  from: smtpFrom,
  logger: log.child('auth-email'),
});

const registrationService = new RegistrationService({
  userRepository,
  hasher,
  passwordPolicy: DEFAULT_SECURITY_CONFIG.passwordPolicy,
  registrationConfig: DEFAULT_SECURITY_CONFIG.registration,
  emailVerification,
  sendVerificationEmail: authEmails.sendVerificationEmail,
});

const passwordResetService = new PasswordResetService({
  userRepository,
  hasher,
  passwordPolicy: DEFAULT_SECURITY_CONFIG.passwordPolicy,
  resetConfig: DEFAULT_SECURITY_CONFIG.passwordReset,
  store: data.passwordResetStore,
  sendResetEmail: authEmails.sendResetEmail,
  sessionService,
  logger: log.child('password-reset'),
});

const passwordChangeService = new PasswordChangeService({
  userRepository,
  hasher,
  passwordPolicy: DEFAULT_SECURITY_CONFIG.passwordPolicy,
});

// TOTP secrets are stored encrypted at rest, so MFA needs a real key in production.
const MFA_ENCRYPTION_KEY = getEnv('MFA_ENCRYPTION_KEY', '0'.repeat(64))!;

validateSecuritySecrets({ jwtSecret: JWT_SECRET, mfaEncryptionKey: MFA_ENCRYPTION_KEY });

const otpService = new OtpService(DEFAULT_SECURITY_CONFIG.otp);
const mfaService = new MfaService({
  otpService,
  store: data.otpSecretStore,
  encryptionService: new AesEncryptionService(MFA_ENCRYPTION_KEY),
  userRepository,
  hasher: {
    hash: async (value) => hasher.hash(value),
    verify: async (value, hash) => hasher.verify(value, hash),
  },
});

const accountPurgeService = new AccountPurgeService({
  userRepository,
  hasher,
  sessionService,
  otpSecretStore: data.otpSecretStore,
});

const socialAuthProviders = new Map<string, import('@mawsoftwares/auth-core').ISocialAuthProvider>();
const googleClientId = getEnv('GOOGLE_CLIENT_ID');
const googleClientSecret = getEnv('GOOGLE_CLIENT_SECRET');
if (googleClientId && googleClientSecret) {
  socialAuthProviders.set('google', new GoogleAuthProvider({ clientId: googleClientId, clientSecret: googleClientSecret }));
}
const githubClientId = getEnv('GITHUB_CLIENT_ID');
const githubClientSecret = getEnv('GITHUB_CLIENT_SECRET');
if (githubClientId && githubClientSecret) {
  socialAuthProviders.set('github', new GitHubAuthProvider({ clientId: githubClientId, clientSecret: githubClientSecret }));
}

const socialAuthService = new SocialAuthService({
  providers: socialAuthProviders,
  socialAccountStore: data.socialAccountStore,
  userRepository,
  hasher,
});

const loginProtection = new LoginProtection(DEFAULT_SECURITY_CONFIG.loginProtection);

const authService = new AuthenticationService({
  userRepository,
  hasher,
  sessionService,
  loginProtection,
  loginAttemptStore: data.loginAttemptStore,
  mfaService,
  mfaChallengeStore: data.mfaChallengeStore,
});

// ---------------------------------------------------------------------------
// Queue — background job processing (Postgres)
// ---------------------------------------------------------------------------

const queueProvider = new PgQueueProvider(data.db);
const queueService = new QueueService({ provider: queueProvider, logger: log.child('queue') });
const workerRegistry = new WorkerRegistry();

workerRegistry.register('audit.cleanup', async (job) => {
  const retentionDays = getEnvInt('AUDIT_RETENTION_DAYS', 365);
  const keepResources = (getEnv('AUDIT_KEEP_RESOURCES') ?? '').split(',').map((r) => r.trim()).filter((r) => r !== '');
  const deleted = await purgeExpired(data.auditStore, { retentionDays, keepResources });
  log.info('Audit cleanup finished', { retentionDays, deleted });
  return { success: true, result: { retentionDays, deleted } };
});

workerRegistry.register('notification.send', async (job) => {
  const { email: emailAddr, subject, body } = job.data as {
    email: string; subject: string; body: string;
  };
  await communication.emailService.send({
    tenantId: job.context.tenantId,
    email: { to: emailAddr, subject, body },
    metadata: { source: 'queue' },
  });
  return { success: true };
});

const jobRunner = new JobRunner({
  provider: queueProvider,
  registry: workerRegistry,
  options: { pollIntervalMs: 5000 },
  logger: log.child('job-runner'),
});
jobRunner.start();

// ---------------------------------------------------------------------------
// Import/Export — CSV order exports
// ---------------------------------------------------------------------------

const exportHistory = new InMemoryHistoryStore();
const exportService = new ExportService({ history: exportHistory, logger: log.child('export') });

const ordersExportDefinition: ExportDefinition = {
  name: 'orders',
  format: ExportFormat.CSV,
  fields: [
    { name: 'id', label: 'Order ID' },
    { name: 'item', label: 'Item' },
    { name: 'qty', label: 'Quantity' },
    { name: 'status', label: 'Status' },
  ],
};

const ordersExportProvider: IExportDataProvider = {
  async count() { return 2; },
  async fetch() {
    return [
      { id: 'o1', item: 'Widget A', qty: 5, status: 'pending' },
      { id: 'o2', item: 'Widget B', qty: 3, status: 'delivered' },
    ];
  },
};

// ---------------------------------------------------------------------------
// Express app
// ---------------------------------------------------------------------------

const rateLimiter = new MemoryRateLimiter();

function corsAllowedOrigins(): string[] {
  const origins = parseCorsOrigins(
    getEnv('CORS_ORIGINS') ?? 'http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173,http://127.0.0.1:3000',
  );
  // Vite falls through to 5174+ when 5173 is taken; browsers treat that as a new origin.
  if (getEnv('NODE_ENV', 'development') === 'development') {
    for (const extra of ['http://localhost:*', 'http://127.0.0.1:*'] as const) {
      if (!origins.includes(extra)) origins.push(extra);
    }
  }
  return origins;
}

const isDev = getEnv('NODE_ENV', 'development') === 'development';

const loginRateLimitDefault = isDev
  ? { windowMs: 60_000, maxRequests: 60 }
  : DEFAULT_SECURITY_CONFIG.rateLimit.login;

const securityConfig = {
  ...DEFAULT_SECURITY_CONFIG,
  cors: {
    ...DEFAULT_SECURITY_CONFIG.cors,
    allowedOrigins: corsAllowedOrigins(),
  },
  // CSRF guards cookie-authenticated sessions. This app authenticates with Authorization:
  // Bearer tokens (nothing is auto-attached by the browser), and the web client does not
  // send the CSRF header, so enforcing it breaks every same-origin POST (e.g. behind nginx).
  csrf: {
    ...DEFAULT_SECURITY_CONFIG.csrf,
    enabled: getEnvBool('CSRF_ENABLED', DEFAULT_SECURITY_CONFIG.csrf.enabled),
  },
  // Login is 5/min in production. Local retries (CORS, wrong password, Strict Mode)
  // burn that budget immediately. Override per environment with
  // RATE_LIMIT_LOGIN_MAX / RATE_LIMIT_LOGIN_WINDOW_MS (e.g. a looser limit on staging).
  rateLimit: {
    ...DEFAULT_SECURITY_CONFIG.rateLimit,
    login: {
      windowMs: getEnvInt('RATE_LIMIT_LOGIN_WINDOW_MS', loginRateLimitDefault.windowMs),
      maxRequests: getEnvInt('RATE_LIMIT_LOGIN_MAX', loginRateLimitDefault.maxRequests),
    },
    auth: {
      windowMs: DEFAULT_SECURITY_CONFIG.rateLimit.auth.windowMs,
      maxRequests: getEnvInt('RATE_LIMIT_AUTH_MAX', DEFAULT_SECURITY_CONFIG.rateLimit.auth.maxRequests),
    },
  },
};

const { middleware: securityMiddleware, errorHandler: securityErrorHandler } = createSecurityPipeline(
  securityConfig,
  { rateLimiter, redact, logger: log },
);

// --- Storage module (provider-agnostic files: local disk / S3) ---
// Credentials for tenant storage configs are encrypted at rest with STORAGE_ENCRYPTION_KEY
// (falls back to MFA_ENCRYPTION_KEY, so production must set a real key for one of them).
const STORAGE_ENCRYPTION_KEY = getEnv('STORAGE_ENCRYPTION_KEY') ?? MFA_ENCRYPTION_KEY;
if (getEnv('NODE_ENV') === 'production' && /^0+$/.test(STORAGE_ENCRYPTION_KEY)) {
  throw new Error('STORAGE_ENCRYPTION_KEY (or MFA_ENCRYPTION_KEY) must not be the all-zero development key in production');
}
const storage = createStorageModule({
  pool: data.pool,
  encryption: new AesEncryptionService(STORAGE_ENCRYPTION_KEY),
  config: loadStorageConfig((name) => getEnv(name), {
    signingSecretFallback: JWT_SECRET,
    publicBaseUrl: getEnv('PUBLIC_URL', `http://localhost:${PORT}`)!,
  }),
  requireAuth: auth.requireAuth,
  requirePermission: (perm) => auth.requirePermission(perm),
});

// Storage maintenance (abandoned uploads, interrupted deletions) runs as a queue job, enqueued on
// an interval. STORAGE_CLEANUP_INTERVAL_MINUTES=0 disables the schedule; the job can still be
// enqueued by hand via POST /api/v1/jobs {"type":"storage.cleanup"}.
workerRegistry.register('storage.cleanup', async () => {
  const report = await storage.services.cleanup.run({
    pendingOlderThanHours: getEnvInt('STORAGE_PENDING_UPLOAD_MAX_AGE_HOURS', 24),
    batchSize: 200,
  });
  return { success: true, result: { ...report } };
});
const storageCleanupMinutes = getEnvInt('STORAGE_CLEANUP_INTERVAL_MINUTES', 60);
// Audit retention: AUDIT_RETENTION_DAYS (default 365) is applied once a day; 0 disables the schedule.
const auditCleanupHours = getEnvInt('AUDIT_CLEANUP_INTERVAL_HOURS', 24);
let auditCleanupTimer: ReturnType<typeof setInterval> | undefined;
if (auditCleanupHours > 0) {
  auditCleanupTimer = setInterval(() => {
    void queueService
      .enqueue({ type: 'audit.cleanup', data: {}, context: { tenantId: 'system', userId: 'system' } })
      .catch(() => log.error('Could not enqueue audit cleanup'));
  }, auditCleanupHours * 60 * 60_000);
  auditCleanupTimer.unref();
}
let storageCleanupTimer: ReturnType<typeof setInterval> | undefined;
if (storageCleanupMinutes > 0) {
  storageCleanupTimer = setInterval(() => {
    void queueService
      .enqueue({ type: 'storage.cleanup', data: {}, context: { tenantId: 'system', userId: 'system' } })
      .catch(() => log.error('Could not enqueue storage cleanup'));
  }, storageCleanupMinutes * 60_000);
  storageCleanupTimer.unref();
}

const app = express();
// Hops of reverse proxy (nginx) in front of the app. Rate limiting keys on req.ip, so this
// must match the deployment; 0 means "not behind a proxy" and X-Forwarded-For is ignored.
app.set('trust proxy', getEnvInt('TRUST_PROXY_HOPS', 0));
// The local storage gateway streams raw upload bodies, so the JSON parser must skip it
// (a JSON file upload would otherwise be consumed before the gateway can stream it to disk).
const jsonBody = express.json();
app.use((req, res, next) => (req.path.startsWith(`${STORAGE_LOCAL_GATEWAY_PATH}/`) ? next() : jsonBody(req, res, next)));
for (const mw of securityMiddleware) app.use(mw);
app.use(STORAGE_LOCAL_GATEWAY_PATH, storage.localGatewayRouter);
app.use(observabilityContextMiddleware());
app.use(createObsRequestLogger({ logger: log, ignorePaths: ['/health'] }));
app.use(populateRequestContext());
app.use(createTenantMiddleware({
  resolver: tenantResolver,
  contextHolder: tenantContextHolder,
  logger: log,
  rejectOnMissing: false,
}));

// Signs out requests whose session was replaced by a newer login (see session-control.ts).
app.use(createSessionGuard(sessionService));

// --- Auth routes ---

/**
 * Turns an authenticated user + server session into the payload this product's clients
 * expect. `AuthenticationService` deliberately stops at the session, because claims,
 * entitlements and the permission matrix are product decisions, not foundation ones.
 */
async function buildLoginResponse(user: UserRecord, session: ServerSession) {
  const claims: AuthClaims = {
    tenantId: user.tenantId, userId: user.id, role: user.role,
    audience: user.audience, scopeId: user.scopeId,
  };
  // `sid` ties the access token to its server session so a replaced session stops working at once.
  const accessToken = signAccessToken(Object.assign({}, claims, { sid: session.id }), JWT_SECRET, { ttlSeconds: DEFAULT_ACCESS_TTL_SECONDS, issueJti: true });
  const refreshToken = await refreshTokens.issue(user.tenantId, user.id);
  await sessionService.updateRefreshTokenHash(session.id, hashToken(refreshToken));
  await recordAuthEvent(data.auditStore, { tenantId: user.tenantId, userId: user.id, event: AUTH_EVENTS.login, session });

  const role = cache.getRoleByCode(user.role);
  const permissions = role ? await cache.getUserPermissions(role.id) : [];

  return {
    session: {
      userId: user.id, tenantId: user.tenantId, role: user.role,
      accountStatus: user.accountStatus,
      audience: user.audience, entitlements: activeModules().map((m) => m.key),
      capabilities: [], rolePermissions: {},
      scopeId: user.scopeId,
    } satisfies Session,
    sessionId: session.id,
    tokens: { accessToken, refreshToken },
    permissions,
    modules: activeModules().map((m) => ({ key: m.key, name: m.name, audience: m.audience ?? 'admin' })),
  };
}

function requestContext(req: express.Request): AuthenticateContext {
  const deviceId = req.get('x-device-id');
  return {
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
    deviceInfo: deviceId !== undefined ? { deviceId, deviceName: req.get('x-device-name') } : undefined,
  };
}

/**
 * Tenant for endpoints reached before authentication (login, social callback). It always comes from the
 * server's tenant resolver; a `tenantId` sent by the client is never used to choose a tenant and, when it
 * differs from the resolved one, the request is rejected. Responds and returns null on failure.
 */
async function resolveAuthTenant(req: express.Request, res: express.Response, clientTenantId: unknown): Promise<string | null> {
  const resolved = await tenantResolver.resolve({ hostname: req.hostname });
  if (resolved === null) {
    res.status(HttpStatus.FORBIDDEN).json({ error: { code: 'TENANT_NOT_RESOLVED', message: 'Tenant could not be resolved' } });
    return null;
  }
  if (resolved.tenantStatus !== undefined && resolved.tenantStatus !== 'active') {
    res.status(HttpStatus.FORBIDDEN).json({ error: { code: 'TENANT_INACTIVE', message: 'Tenant is not active' } });
    return null;
  }
  if (clientTenantId !== undefined && clientTenantId !== resolved.tenantId) {
    log.warn('Rejected a client-supplied tenantId', { path: req.path });
    res.status(HttpStatus.BAD_REQUEST).json({ error: { code: 'FORBIDDEN_FIELD', message: 'tenantId cannot be supplied by the client' } });
    return null;
  }
  return resolved.tenantId;
}

app.post('/auth/login', (req, res) => {
  void (async () => {
    try {
      const { email, password, tenantId: clientTenantId, rememberMe } = req.body as {
        email?: string; password?: string; tenantId?: unknown; rememberMe?: boolean;
      };
      if (email === undefined || password === undefined) {
        res.status(HttpStatus.BAD_REQUEST).json({ error: 'email and password are required' });
        return;
      }

      const prehashHeader = req.headers[PREHASH_HEADER] as string | undefined;
      const resolvedPassword = resolvePassword(password, prehashHeader, isProduction && DEFAULT_SECURITY_CONFIG.auth.requirePrehash);

      const tenantId = await resolveAuthTenant(req, res, clientTenantId);
      if (tenantId === null) return;

      console.log('Calling authService.authenticate...');
      const result = await authService.authenticate({
        tenantId,
        email,
        password: resolvedPassword,
        rememberMe,
        ...requestContext(req),
      });

      if (result.outcome === 'mfa_required') {
        res.status(HttpStatus.OK).json({
          mfaRequired: true,
          challengeToken: result.challengeToken,
          expiresAt: result.expiresAt,
        });
        return;
      }

      res.json(await buildLoginResponse(result.user, result.session));
    } catch (err) {
      handleAuthError(res, err);
    }
  })();
});

/** Second leg of an MFA login: exchange the challenge token for real tokens. */
app.post('/auth/mfa/challenge', (req, res) => {
  void (async () => {
    try {
      const { challengeToken, code } = req.body as { challengeToken?: string; code?: string };
      if (challengeToken === undefined || code === undefined) {
        res.status(HttpStatus.BAD_REQUEST).json({ error: 'challengeToken and code are required' });
        return;
      }
      const result = await authService.completeMfaChallenge(challengeToken, code, requestContext(req));
      res.json(await buildLoginResponse(result.user, result.session));
    } catch (err) {
      handleAuthError(res, err);
    }
  })();
});

app.post('/auth/refresh', (req, res) => {
  void (async () => {
    const { refreshToken } = req.body as { refreshToken?: string };
    if (refreshToken === undefined) { res.status(HttpStatus.UNAUTHORIZED).json({ error: 'invalid refresh token' }); return; }
    const presentedHash = hashToken(refreshToken);
    const rotated = await refreshTokens.rotate(refreshToken);
    if (rotated === null) { res.status(HttpStatus.UNAUTHORIZED).json({ error: 'invalid refresh token' }); return; }
    // The refresh token must belong to a live session; a replaced one is dead even if the token itself is valid.
    const session = (await sessionService.listForUser(rotated.tenantId, rotated.userId))
      .find((s) => s.refreshTokenHash === presentedHash);
    if (session === undefined) {
      await refreshTokens.revoke(rotated.token);
      await recordAuthEvent(data.auditStore, { tenantId: rotated.tenantId, userId: rotated.userId, event: AUTH_EVENTS.refreshDenied });
      res.status(HttpStatus.UNAUTHORIZED).json({ error: { code: 'SESSION_REPLACED', message: 'You were signed out because this account signed in somewhere else.' } });
      return;
    }
    const user = await userRepository.findById(rotated.userId);
    if (user === null) { res.status(HttpStatus.UNAUTHORIZED).json({ error: 'unknown user' }); return; }
    await sessionService.updateRefreshTokenHash(session.id, hashToken(rotated.token));
    await sessionService.touchLastActive(session.id);
    const claims: AuthClaims = {
      tenantId: user.tenantId, userId: user.id, role: user.role,
      audience: user.audience, scopeId: user.scopeId,
    };
    const accessToken = signAccessToken(Object.assign({}, claims, { sid: session.id }), JWT_SECRET, { issueJti: true });
    res.json({ tokens: { accessToken, refreshToken: rotated.token } });
  })();
});

app.post('/auth/logout', (req, res) => {
  void (async () => {
    const { refreshToken, sessionId } = req.body as { refreshToken?: string; sessionId?: string };
    if (refreshToken !== undefined) await refreshTokens.revoke(refreshToken);
    const sid = sessionId ?? readSessionId(req.headers.authorization);
    if (sid !== undefined) {
      const session = await sessionService.findById(sid);
      await sessionService.revoke(sid);
      if (session !== null && session.revokedAt === null) {
        await recordAuthEvent(data.auditStore, { tenantId: session.tenantId, userId: session.userId, event: AUTH_EVENTS.logout, session });
      }
    }
    res.json({ ok: true });
  })();
});

// --- New auth routes (registration, password, sessions, MFA) ---

const isProduction = process.env.NODE_ENV === 'production';
app.use('/auth', createAuthRoutes({
  requireAuth: auth.requireAuth,
  registrationService,
  passwordResetService,
  passwordChangeService,
  sessionService,
  mfaService,
  accountPurgeService,
  requirePrehash: isProduction && DEFAULT_SECURITY_CONFIG.auth.requirePrehash,
  logger: log,
  tenantResolver,
}));

// --- Social auth routes ---

app.get('/auth/social/:provider', (req, res) => {
  const provider = req.params.provider as string;
  const p = socialAuthProviders.get(provider) as (GoogleAuthProvider | GitHubAuthProvider) | undefined;
  if (!p) { res.status(404).json({ error: `Unknown provider: ${provider}` }); return; }
  const redirectUri = `${req.protocol}://${req.get('host')}/auth/social/${provider}/callback`;
  const state = randomUUID();
  const url = p.getAuthorizationUrl(redirectUri, state);
  res.json({ url, state });
});

app.get('/auth/social/:provider/callback', async (req, res) => {
  try {
    const provider = req.params.provider as string;
    const code = req.query.code as string | undefined;
    const tenantId = await resolveAuthTenant(req, res, req.query.tenantId);
    if (tenantId === null) return;
    if (!code) { res.status(400).json({ error: 'code is required' }); return; }
    const redirectUri = `${req.protocol}://${req.get('host')}/auth/social/${provider}/callback`;
    const result = await socialAuthService.authenticate(provider, code, redirectUri, tenantId);
    const claims: AuthClaims = { userId: result.user.id, tenantId: result.user.tenantId, role: result.user.role, audience: result.user.audience ?? 'admin', scopeId: result.user.scopeId ?? undefined };
    const session = await sessionService.create(result.user.tenantId, result.user.id, requestContext(req));
    const accessToken = signAccessToken(Object.assign({}, claims, { sid: session.id }), JWT_SECRET, { ttlSeconds: DEFAULT_ACCESS_TTL_SECONDS, issueJti: true });
    await recordAuthEvent(data.auditStore, { tenantId: result.user.tenantId, userId: result.user.id, event: AUTH_EVENTS.login, session, details: { provider } });
    res.json({ accessToken, user: { id: result.user.id, email: result.user.email, role: result.user.role }, isNewUser: result.isNewUser, linkedProviders: result.linkedProviders });
  } catch (err) {
    handleAuthError(res, err);
  }
});

// --- Reporting routes ---

const reportService = createReportingService();
app.use('/reporting', createReportingRoutes(reportService, auth.requireAuth));

// --- Audit trail middleware — auto-logs every authenticated action ---

app.use(createAuditMiddleware({
  store: data.auditStore,
  extractUser: (req) => {
    const maw = (req as DynamicAuthedRequest).maw;
    return maw ? { tenantId: maw.claims.tenantId, userId: maw.claims.userId } : undefined;
  },
  ignorePaths: ['/health', '/auth'],
  // Writes only (reads are request-log material). RBAC and layout record their own, richer events.
  skipPaths: ['/api/v1/rbac', '/api/v1/layout'],
}) as express.RequestHandler);

// --- Protected resources (dynamic RBAC) ---

app.get('/me', auth.requireAuth, (req, res) => {
  void (async () => {
    const { claims } = (req as DynamicAuthedRequest).maw!;
    const role = cache.getRoleByCode(claims.role);
    const permissions = role ? await cache.getUserPermissions(role.id) : [];
    res.json({
      userId: claims.userId, tenantId: claims.tenantId, role: claims.role,
      audience: claims.audience, permissions,
    });
  })();
});

app.get('/reports', auth.requireAuth, auth.requirePermission('Read_Reports'), (_req, res) => {
  res.json({ report: 'Q3 numbers', rows: [{ label: 'Revenue', value: 128000 }] });
});

app.get('/orders', auth.requireAuth, auth.requirePermission('Read_Orders'), (_req, res) => {
  res.json({ orders: [{ id: 'o1', item: 'Widget A', qty: 5 }, { id: 'o2', item: 'Widget B', qty: 3 }] });
});

app.post('/orders', auth.requireAuth, auth.requirePermission('Create_Orders'), (req, res) => {
  res.json({ created: true, order: req.body });
});

app.get('/inventory', auth.requireAuth, auth.requirePermission('Read_Inventory'), (_req, res) => {
  res.json({ items: [{ sku: 'W-001', name: 'Widget A', stock: 150 }] });
});

app.get('/admin/users', auth.requireAuth, auth.audienceGuard('admin'), auth.requirePermission('Read_Users'), (req, res) => {
  void (async () => {
    const maw = (req as DynamicAuthedRequest).maw!;
    const users = await userRepository.listByTenant(maw.claims.tenantId);
    res.json({
      users: users.map((u) => ({
        id: u.id,
        email: u.email,
        role: u.role,
        name: u.name,
        audience: u.audience,
        accountStatus: u.accountStatus,
        emailVerified: u.emailVerified,
        mfaEnabled: u.mfaEnabled,
        lastLoginAt: u.lastLoginAt,
        createdAt: u.createdAt,
      })),
    });
  })();
});

app.get('/billing', auth.requireAuth, auth.requirePermission('Read_Billing'), (_req, res) => {
  res.json({ bills: [{ id: 'b1', amount: 4200, status: 'paid' }] });
});

app.post('/billing', auth.requireAuth, auth.requirePermission('Create_Billing'), (req, res) => {
  res.json({ created: true, bill: req.body });
});

// --- Audit Logs module ---

app.get('/audit-logs', auth.requireAuth, auth.audienceGuard('admin'), auth.requirePermission('Read_AuditLogs'), (req, res) => {
  void (async () => {
    try {
      const { userId, resource, action, resourceId, from, to, limit, page } = req.query as { userId?: string; resource?: string; action?: string; resourceId?: string; from?: string; to?: string; limit?: string; page?: string };
      const maw = (req as DynamicAuthedRequest).maw!;
      
      const parsedLimit = limit ? parseInt(limit, 10) : 50;
      const parsedPage = page ? parseInt(page, 10) : 1;
      const offset = (parsedPage - 1) * parsedLimit;
      
      const [logs, total] = await Promise.all([
        data.auditStore.query({
          tenantId: maw.claims.tenantId,
          userId,
          resource,
          action,
          resourceId,
          from,
          to,
          limit: parsedLimit,
          offset,
        }),
        data.auditStore.count({
          tenantId: maw.claims.tenantId,
          userId,
          resource,
          action,
          resourceId,
          from,
          to,
        })
      ]);

      const userIds = [...new Set(logs.map(l => l.userId))];
      let userMap = new Map<string, string>();
      if (userIds.length > 0) {
        const usersRows = await data.db.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email })
          .from(schema.users)
          .where(inArray(schema.users.id, userIds));
        userMap = new Map(usersRows.map(u => [u.id, u.name || u.email]));
      }

      const enrichedLogs = logs.map(l => ({
        ...l,
        userName: userMap.get(l.userId) || l.userId
      }));

      res.json({ logs: enrichedLogs, total });
    } catch (e) {
      res.status(500).json({ error: (e as Error).message });
    }
  })();
});

app.get('/audit-logs/export', auth.requireAuth, auth.audienceGuard('admin'), auth.requirePermission('Export_AuditLogs'), (req, res) => {
  void (async () => {
    const maw = (req as DynamicAuthedRequest).maw!;
    const logs = await data.auditStore.query({ tenantId: maw.claims.tenantId });
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="audit-logs.csv"');
    const header = 'id,timestamp,userId,action,resource,resourceId,statusCode,ip\n';
    const rows = logs.map((l) =>
      `${l.id},${l.timestamp},${l.userId},${l.action},${l.resource},${l.resourceId ?? ''},${(l.details as Record<string, unknown>)?.statusCode ?? ''},${l.ip ?? ''}`
    ).join('\n');
    res.send(header + rows);
  })();
});

// --- File Upload routes ---

const uploadsDir = path.resolve(process.cwd(), 'uploads');
const fileStorage = new LocalFileStorage({
  rootDir: uploadsDir,
  publicUrlPrefix: `${getEnv('PUBLIC_URL', `http://localhost:${PORT}`)}/files`,
});

const multerUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const uploadHandler = createFileUploadHandler({
  storage: fileStorage,
  maxSize: 10 * 1024 * 1024,
  allowedTypes: ['image/*', 'application/pdf', 'text/csv'],
  keyPrefix: 'uploads',
});
const fileRoutes = createFileRoutes(fileStorage);

const fileMetadataStore = new PgFileMetadataStore(data.db);

app.post('/files/upload', auth.requireAuth, multerUpload.array('files', 10), uploadHandler, async (req, res) => {
  const uploaded = (req as UploadedRequest).uploadedFiles ?? [];
  if (fileMetadataStore) {
    const maw = (req as DynamicAuthedRequest).maw;
    for (const f of uploaded) {
      await fileMetadataStore.record({
        tenantId: maw?.claims.tenantId ?? 'unknown',
        storageKey: f.key,
        originalName: f.originalName,
        mimeType: f.mimeType,
        sizeBytes: f.size,
        uploadedBy: maw?.claims.userId,
        url: f.url,
      });
    }
  }
  res.json({ files: uploaded });
});

app.get('/files', auth.requireAuth, fileRoutes.list);
app.get('/files/url/*key', auth.requireAuth, fileRoutes.getUrl);
app.delete('/files/*key', auth.requireAuth, async (req, res, next) => {
  if (fileMetadataStore) {
    const key = Array.isArray(req.params.key) ? req.params.key.join('/') : req.params.key;
    if (key) await fileMetadataStore.softDelete(key);
  }
  fileRoutes.deleteFile(req, res, next);
});

app.use('/files', express.static(uploadsDir));

// --- Info routes ---

app.get('/modules', (_req, res) => {
  res.json({
    modules: registry.getAll().map((m) => ({
      key: m.key,
      name: m.name,
      level: m.level,
      audience: m.audience ?? 'admin',
      status: registry.getStatus(m.key),
      dependencies: registry.getDependencies(m.key),
      permissions: (m.permissions ?? []).map((p) => p.code),
      menus: m.menus ?? [],
      events: (m.events ?? []).map((e) => e.name),
      feature: m.featureSync?.code,
    })),
    initOrder: registry.getInitOrder(),
    menus: registry.getAllMenus(),
    events: registry.getAllEvents(),
  });
});

app.get('/config', (_req, res) => {
  res.json({
    resolved: config.resolve(),
    layers: ['environment', 'app', 'tenant', 'module', 'user'],
  });
});

app.get('/config/:path', (req, res) => {
  const path = req.params.path;
  if (!config.has(path)) {
    res.status(HttpStatus.NOT_FOUND).json({ error: `Config key "${path}" not found` });
    return;
  }
  res.json({ path, value: config.get(path) });
});

// --- API v1 (standard envelope) ---

app.use('/api/v1/orders', createOrdersRouter({
  requireAuth: auth.requireAuth,
  requirePermission: (perm) => auth.requirePermission(perm),
}));

// --- Users routes (User module — same Postgres users table as auth) ---

const usersRepo = new AuthSchemaUsersRepository(data.db);
app.use('/api/v1/users', createUsersRouter(usersRepo, {
  requireAuth: auth.requireAuth,
  requirePermission: (perm) => auth.requirePermission(perm),
  // Admin-set passwords must be hashed the same way login verifies them: scrypt(sha256(plaintext)),
  // i.e. as if the client had prehashed it - see resolvePassword()/hashPasswordForStorage().
  hashPassword: (plain) => Promise.resolve(hashPasswordForStorage(plain)),
  roleSource: () => Promise.resolve(cache.getCache()?.roles ?? []),
}));
app.use(STORAGE_ROUTE_PREFIX, storage.router);
app.use('/api/v1/rbac', auth.requireAuth, createRbacRouter(data.db, cache, (perm) => auth.requirePermission(perm), {
  systemModuleCodes: registry.getAll().map((m) => m.key),
  systemPermissionCodes: registry.getAllPermissions().map((p) => p.code),
  auditStore: data.auditStore,
}));
app.use('/api/v1/menus', createMenuRouter(data.db, {
  requireAuth: auth.requireAuth,
  requirePermission: (perm) => auth.requirePermission(perm),
  scaffoldEnabled: getEnv('NODE_ENV', 'development') === 'development',
}));
// Application-wide theme: stored here, loaded by every client, instead of living in each browser's localStorage.
app.use('/api/v1/theme', createThemeRouter(new PgThemeStore(data.db), {
  requireAuth: auth.requireAuth,
  requirePermission: (perm) => auth.requirePermission(perm),
  defaultTenantId: DEMO_TENANT,
}));
// Project layout (draft / published / history). Live config is readable by any signed-in user; Studio access, editing and
// publishing are separate permissions (Read_Layout / Update_Layout / Publish_Layout), enforced here on the server.
app.use('/api/v1/layout', createLayoutRouter(createLayoutStore(new PgLayoutPersistence(data.db)), {
  requireAuth: auth.requireAuth,
  requirePermission: (perm) => auth.requirePermission(perm),
  auditStore: data.auditStore,
}));
app.use('/api/v1/messaging', createMessagingRouter(data.db, {
  requireAuth: auth.requireAuth,
  requirePermission: (perm) => auth.requirePermission(perm),
  encryption: new AesEncryptionService(MFA_ENCRYPTION_KEY),
  fallbackEmailService: communication.emailService,
  defaultFromEmail: smtpFrom,
  defaultTenantId: DEMO_TENANT,
}));
if (isDev) {
  app.use('/api/v1/dev/sms-sandbox', createDevSandboxRouter());
  log.info('SMS sandbox enabled', { url: `http://127.0.0.1:${PORT}/api/v1/dev/sms-sandbox` });
}
app.use('/api/v1/tenants', createTenantRoutes({
  tenantRepository,
  requireAuth: auth.requireAuth,
}));

app.get('/api/v1/roles', auth.requireAuth, (req, res) => {
  const master = cache.getCache();
  // Strict ladder + apex peers: roles below the caller, and the apex role itself when the caller
  // is super_admin (so only a superadmin can assign/manage other superadmins).
  const roles = filterVisibleRoles(master?.roles ?? [], (req as DynamicAuthedRequest).maw?.claims.role)
    .filter((r) => r.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((r) => ({ code: r.code, name: r.name, id: r.id }));
  res.json({ data: roles });
});




// --- Export routes (import-export package) ---

app.get('/api/v1/orders/export', auth.requireAuth, auth.requirePermission('Read_Orders'), (req, res) => {
  void (async () => {
    const maw = (req as DynamicAuthedRequest).maw!;
    const record = await exportService.createExport(ordersExportDefinition, {
      tenantId: maw.claims.tenantId,
      userId: maw.claims.userId,
    });
    const result = await exportService.processExport(record.id, ordersExportDefinition, ordersExportProvider);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="orders-export.csv"');
    res.send(result.content);
  })();
});

app.get('/api/v1/exports/:id/status', auth.requireAuth, (req, res) => {
  void (async () => {
    const record = await exportService.getStatus(req.params.id as string);
    res.json({ data: record });
  })();
});

// --- Queue routes (background jobs) ---

app.post('/api/v1/jobs', auth.requireAuth, (req, res) => {
  void (async () => {
    const maw = (req as DynamicAuthedRequest).maw!;
    const { type, data: jobData } = req.body as { type: string; data?: unknown };
    const job = await queueService.enqueue({
      type,
      data: jobData ?? {},
      context: { tenantId: maw.claims.tenantId, userId: maw.claims.userId },
    });
    res.status(HttpStatus.CREATED).json({ data: { jobId: job.id, type: job.type, status: job.status } });
  })();
});

app.get('/api/v1/jobs', auth.requireAuth, (req, res) => {
  void (async () => {
    const type = req.query.type as string | undefined;
    const status = req.query.status as string | undefined;
    const limit = req.query.limit ? Number(req.query.limit) : 50;
    const jobs = await queueProvider.listJobs(type ?? 'audit.cleanup', status as import('@mawsoftwares/sdk').JobStatusValue | undefined, limit);
    res.json({ data: jobs });
  })();
});

app.get('/api/v1/jobs/:id', auth.requireAuth, (req, res) => {
  void (async () => {
    const job = await queueService.getJob(req.params.id as string);
    if (!job) { res.status(HttpStatus.NOT_FOUND).json({ error: 'Job not found' }); return; }
    res.json({ data: job });
  })();
});

app.get('/api/v1/notifications/in-app', auth.requireAuth, (req, res) => {
  void (async () => {
    const maw = (req as DynamicAuthedRequest).maw!;
    const unreadOnly = req.query.unreadOnly === 'true';
    const notifications = await communication.inAppNotificationService.list(
      maw.claims.userId,
      maw.claims.tenantId,
      { unreadOnly },
    );
    const unreadCount = await communication.inAppNotificationService.unreadCount(
      maw.claims.userId,
      maw.claims.tenantId,
    );
    res.json({ data: { notifications, unreadCount } });
  })();
});

// --- Health check (composable) ---

const health = createHealthChecker();
health.register('cache', () => {
  if (cache.getCache() === null) throw new Error('Cache not loaded');
});
const { drizzleHealthCheck } = await import('@mawsoftwares/database');
health.register('postgres', async () => {
  const result = await drizzleHealthCheck(data.db);
  if (!result.healthy) throw new Error(result.message);
});

app.get('/health', (_req, res) => {
  void (async () => {
    const report = await health.run();
    const statusCode = report.status === 'healthy' ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE;
    res.status(statusCode).json({ ...report, mode: 'postgres' });
  })();
});

mountModuleRoutes(app, registry, extraModules, {
  log: createLogger('modules'),
  requireAuth: auth.requireAuth,
  requirePermission: (perm) => auth.requirePermission(perm),
});

app.use(securityErrorHandler);

let closed = false;
async function shutdown(): Promise<void> {
  if (closed) return;
  closed = true;
  if (storageCleanupTimer !== undefined) clearInterval(storageCleanupTimer);
  if (auditCleanupTimer !== undefined) clearInterval(auditCleanupTimer);
  cache.stopAutoRefresh();
  tokenBlacklist.destroy();
  rateLimiter.destroy();
  await jobRunner.stop();
  if (options.dataLayer === undefined) await data.close?.();
}

return { app, log, isDev, port: PORT, enabledModules: extraModules, shutdown };
}

import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyBaseLogger, FastifyReply, FastifyRequest } from "fastify";

import {
  authSchema,
  consumeSetupToken,
  countUsers,
  findUserByAuthUserId,
  isAuthUserUnconfirmed,
  previewInvitation,
  insertInstallationAuditEvent,
  provisionDomainUser,
  recordEmailSend,
  recordSetupOwner,
  type Database,
} from "@netrics/database";
import {
  localeFromAcceptLanguage,
  resolveLocale,
  type Locale,
} from "@netrics/domain";

import { TERMS_ACCEPTED_HEADER } from "@netrics/contracts";

import type { Config } from "../env.js";
import { SETUP_TOKEN_HEADER, hashSetupToken } from "../setup.js";
import { hashToken } from "../tokens.js";
import { CLOSED_AUTH_PATHS, isClosedAuthPath } from "./closed-paths.js";
import { EMAIL_SENDS_KEPT_MS } from "./email-budget.js";
import {
  EmailDeliveryError,
  confirmEmailUrl,
  readConfirmationClaims,
} from "./email-confirmation.js";
import {
  AUTH_RATE_LIMIT_RULES,
  CLIENT_IP_HEADER,
  DEFAULT_AUTH_RATE_LIMIT,
} from "./rate-limit.js";
import { termsAccepted } from "./terms.js";

/** The endpoint context the library hands to the user create hooks. */
type HookContext = { headers?: Headers | null } | null | undefined;

/** Header carrying an invitation token on sign-up (see routes/invitations.ts). */
export const INVITATION_TOKEN_HEADER = "x-netrics-invitation-token";
import {
  PASSWORD_RESET_TTL_SECONDS,
  VERIFICATION_TTL_SECONDS,
} from "../link-lifetimes.js";
import { recipientEmailLocale } from "../mail/locale.js";
import { createMailer, type Mailer } from "../mail/mailer.js";

export interface SessionIdentity {
  authUserId: string;
  email: string;
  domainUserId: string;
  /**
   * The language to answer in (ADR 0016 section 3, web signed in): the
   * user's setting, else the instance default, else the request's
   * Accept-Language, else English.
   */
  locale: Locale;
  /**
   * The login record's address is confirmed (`emailVerified`), read from
   * the session the library loads. Gates creating a workspace while
   * `emailConfirmation` is "required".
   */
  emailConfirmed: boolean;
}

/**
 * A confirmation link pressed: the address it proved, and whether the
 * caller's session is that account ("same"), another one ("other") or none.
 */
export type ConfirmEmailResult = {
  confirmedEmail: string;
  session: "same" | "other" | "none";
};

/**
 * The isolation boundary for the auth subsystem: everything better-auth is
 * encapsulated here, and the rest of the server only ever sees this narrow
 * surface (mounting /api/auth/* and resolving a session identity).
 */
export interface AuthService {
  /** The /api/auth/* bridge; the closed paths answer like an unknown route. */
  handle(request: FastifyRequest, reply: FastifyReply): Promise<void>;
  getSessionIdentity(
    headers: FastifyRequest["headers"],
  ): Promise<SessionIdentity | null>;
  /**
   * "required" exactly when the installation delivers mail: a new account
   * then confirms its address before it creates a workspace. Without mail
   * nobody could get the link, so the gate is off.
   */
  readonly emailConfirmation: "required" | "off";
  /**
   * Confirms the account a confirmation token names. Signs nobody in and
   * touches no session. Null is the one failure: a forged, truncated,
   * expired or unknown token, one whose account or address no longer
   * matches, and an address confirmed already.
   */
  confirmEmail(
    token: string,
    headers: FastifyRequest["headers"],
  ): Promise<ConfirmEmailResult | null>;
  /**
   * Mails a confirmation link to the session's own address (never one a
   * caller names), through the library's send with the session's headers;
   * the mail hook builds the link. "already_confirmed": nothing is sent.
   * "signed_out": the session ended meanwhile; nothing is sent. A delivery
   * failure throws EmailDeliveryError. The budget is the caller's.
   */
  sendConfirmation(
    headers: FastifyRequest["headers"],
  ): Promise<"sent" | "already_confirmed" | "signed_out">;
}

export interface AuthServiceDeps {
  logger: FastifyBaseLogger;
  mailer?: Mailer;
}

export function createAuthService(
  config: Config,
  db: Database,
  deps: AuthServiceDeps,
): AuthService {
  const logger = deps.logger.child({ module: "auth" });
  const mailer = deps.mailer ?? createMailer(config, logger);

  // The recipient's language for an auth email (ADR 0016 section 3); the
  // domain user may not exist yet in the middle of sign-up.
  const emailLocaleFor = async (authUserId: string) =>
    recipientEmailLocale({
      recipientLocale: (await findUserByAuthUserId(db, authUserId))?.locale,
      defaultLocale: config.defaultLocale,
    });

  // Terms acceptance (milestone 18). What the checked branches below put
  // on the new login record, in the same insert that creates it: the
  // configured addresses the header was proven equal to, and the server's
  // time. Every other creation gets the three fields null, whatever its
  // body said (the library refuses them in a body anyway: input: false).
  const NO_TERMS = {
    termsAcceptedAt: null,
    termsUrl: null,
    privacyUrl: null,
  } as const;

  /**
   * With terms configured, the sign-up must carry `x-netrics-terms-accepted`
   * equal to the configured addresses, else no account is created. The
   * header is compared, never stored, logged or queried.
   */
  const acceptTerms = (
    context: HookContext,
  ): {
    termsAcceptedAt: Date | null;
    termsUrl: string | null;
    privacyUrl: string | null;
  } => {
    const terms = config.terms;
    if (!terms) {
      return NO_TERMS;
    }
    if (!termsAccepted(terms, context?.headers?.get(TERMS_ACCEPTED_HEADER))) {
      throw new APIError("BAD_REQUEST", {
        message: "The terms were not accepted.",
        code: "TERMS_NOT_ACCEPTED",
      });
    }
    return {
      termsAcceptedAt: new Date(),
      termsUrl: terms.termsUrl,
      privacyUrl: terms.privacyUrl,
    };
  };

  const auth = betterAuth({
    baseURL: config.betterAuthUrl,
    secret: config.betterAuthSecret,
    trustedOrigins: [config.webOrigin],
    logger: { disabled: config.logLevel === "silent" },
    rateLimit: {
      enabled: config.authRateLimit,
      storage: "database",
      ...DEFAULT_AUTH_RATE_LIMIT,
      customRules: AUTH_RATE_LIMIT_RULES,
    },
    advanced: {
      // better-auth skips its origin and callback URL checks when NODE_ENV
      // is "test"; keep them on so the test suite exercises what production
      // runs (a reset link may only lead back to WEB_ORIGIN, for instance).
      disableOriginCheck: false,
      // Only the IP the bridge below resolved (see ./rate-limit.ts); also
      // what session.ipAddress and the auth.login audit event record.
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },
    database: drizzleAdapter(db, {
      provider: "pg",
      schemaName: "auth",
      schema: authSchema,
    }),
    // The library's resend, verify and change-of-address routes. The bridge
    // below refuses them from outside in every spelling; this is a second
    // lock behind it. It is applied in the library's router only, so the
    // server's own calls (auth.api.verifyEmail in confirmEmail) still work.
    disabledPaths: [...CLOSED_AUTH_PATHS],
    emailAndPassword: {
      enabled: true,
      // The session is not refused for an unconfirmed address: the gate is
      // on creating a workspace (routes/session.ts requireConfirmedEmail,
      // milestone 18), so an unconfirmed account can still sign in, fix a
      // mistyped address and ask for a new link. This replaces the old note
      // on #27 (invitations now confirm the address they were mailed to).
      requireEmailVerification: false,
      // Stated as "1 hour" in the reset email and on the web pages, and the
      // same minimum the web forms enforce; keep them in step.
      minPasswordLength: 8,
      resetPasswordTokenExpiresIn: PASSWORD_RESET_TTL_SECONDS,
      revokeSessionsOnPasswordReset: true,
      // The request's answer must not wait for the mail: an address with
      // an account would otherwise answer later than one without (the
      // SMTP round trip), and the timing would tell which addresses have
      // accounts. The send runs after the answer; a failure is logged
      // here without the address, the link or its token (the mailer logs
      // its own failure without the mail's body). Only this hook: the
      // library's global backgroundTasks handler would also run the rate
      // limiter's counter writes unawaited.
      sendResetPassword: async ({ user, url }) => {
        void (async () => {
          await mailer.sendPasswordResetEmail({
            to: user.email,
            url,
            locale: await emailLocaleFor(user.id),
          });
        })().catch((error: unknown) => {
          logger.error(
            { errorName: error instanceof Error ? error.name : typeof error },
            "password reset email not sent",
          );
        });
      },
    },
    user: {
      // Terms acceptance (milestone 18): written only by the create hook
      // below, in the same insert as the login record. input: false makes
      // the library refuse them in a sign-up or update-user body (400
      // FIELD_NOT_ALLOWED for a value that is set); returned: false keeps
      // them out of every answer of the library (session, sign-up).
      additionalFields: {
        termsAcceptedAt: {
          type: "date",
          required: false,
          input: false,
          returned: false,
        },
        termsUrl: {
          type: "string",
          required: false,
          input: false,
          returned: false,
        },
        privacyUrl: {
          type: "string",
          required: false,
          input: false,
          returned: false,
        },
      },
    },
    // user.changeEmail stays unset: the library's change of address (and
    // its own flow for confirmed accounts) is closed. autoSignInAfter-
    // Verification stays unset: confirming signs nobody in.
    emailVerification: {
      // The confirmation mail on sign-up, only when it can be delivered
      // (the gate applies exactly then).
      sendOnSignUp: mailer.delivers,
      expiresIn: VERIFICATION_TTL_SECONDS,
      // The library calls this as ({ user, url, token }, request). `url` is
      // its own verify route on the API: never mailed, never logged.
      sendVerificationEmail: async ({ user, token }) => {
        // The library mails on sign-up without reading the new account's
        // flag: an account confirmed at creation (an emailed invitation,
        // first setup) must get no confirmation mail.
        if (user.emailVerified === true) {
          return;
        }
        const locale = await emailLocaleFor(user.id);
        try {
          await mailer.sendVerificationEmail({
            to: user.email,
            url: confirmEmailUrl(config.webOrigin, token),
            locale,
          });
        } catch {
          // The mailer logged it without the mail's body (the link). No
          // cause: on sign-up the library logs a thrown error with its
          // whole chain, and the transport's error names the recipient
          // and quotes the server's reply.
          throw new EmailDeliveryError();
        }
      },
    },
    databaseHooks: {
      user: {
        create: {
          // Every account creation path (email sign-up today, social and
          // SSO later) passes here. With closed sign-up, only the first
          // account may be created, and only with the one-time setup token;
          // consuming it is atomic, so concurrent attempts cannot both win.
          before: async (user, context) => {
            // An open invitation for exactly this address authorizes the
            // account even while sign-up is closed. When the link was
            // emailed, holding it proves the mailbox: the address counts as
            // verified.
            const invitationToken = context?.headers?.get(
              INVITATION_TOKEN_HEADER,
            );
            if (invitationToken) {
              const invitation = await previewInvitation(
                db,
                hashToken(invitationToken),
              );
              if (
                invitation?.status === "pending" &&
                invitation.email === user.email.toLowerCase()
              ) {
                return {
                  data: {
                    ...user,
                    ...acceptTerms(context),
                    ...(invitation.delivery === "email"
                      ? { emailVerified: true }
                      : {}),
                  },
                };
              }
            }
            if (config.signup === "open") {
              return { data: { ...user, ...acceptTerms(context) } };
            }
            const token = context?.headers?.get(SETUP_TOKEN_HEADER);
            const allowed =
              typeof token === "string" &&
              token.length > 0 &&
              (await countUsers(db)) === 0 &&
              (await consumeSetupToken(db, hashSetupToken(token)));
            if (!allowed) {
              throw new APIError("FORBIDDEN", {
                message: "Sign-up is disabled on this installation.",
                code: "SIGNUP_DISABLED",
              });
            }
            // The operator who holds the setup token is trusted with the
            // address they chose for the owner account, and is the one who
            // publishes the terms: exempt from them, by this branch having
            // consumed the token (never by the header's presence), and
            // nothing is recorded.
            return { data: { ...user, ...NO_TERMS, emailVerified: true } };
          },
          // Mirror every auth user into the installation-level domain users
          // table (the row tenants reference via memberships).
          // The account keeps the language its sign-up page was shown in:
          // the instance default, else the browser's (ADR 0016).
          after: async (user, context) => {
            const domainUser = await provisionDomainUser(db, {
              authUserId: user.id,
              email: user.email,
              name: user.name,
              locale: resolveLocale([
                config.defaultLocale,
                localeFromAcceptLanguage(
                  context?.headers?.get("accept-language"),
                ),
              ]),
            });
            if (config.signup === "closed") {
              await recordSetupOwner(db, domainUser.id);
            }
            // Sign-up's own confirmation mail is the first send of the
            // budget (auth/email-budget.ts), from the client address the
            // bridge resolved (the header is the bridge's, never the
            // client's).
            if (mailer.delivers && user.emailVerified !== true) {
              await recordEmailSend(db, {
                userId: domainUser.id,
                clientAddress:
                  context?.headers?.get(CLIENT_IP_HEADER) ?? "unknown",
                now: new Date(),
                keepMs: EMAIL_SENDS_KEPT_MS,
              });
            }
          },
        },
      },
      session: {
        create: {
          // Records an installation-level auth.login audit event (also fires
          // for the session created on sign-up, which is correct). Failures
          // must not block sign-in, so they are logged and swallowed.
          after: async (session) => {
            try {
              const domainUser = await findUserByAuthUserId(db, session.userId);
              if (!domainUser) {
                logger.warn(
                  { authUserId: session.userId },
                  "skipping auth.login audit: no domain user for auth user",
                );
                return;
              }
              await insertInstallationAuditEvent(db, {
                actorUserId: domainUser.id,
                action: "auth.login",
                target: domainUser.id,
                metadata: {
                  ...(session.ipAddress
                    ? { ipAddress: session.ipAddress }
                    : {}),
                  ...(session.userAgent
                    ? { userAgent: session.userAgent }
                    : {}),
                },
              });
            } catch (error) {
              logger.error(
                { err: error, authUserId: session.userId },
                "failed to write auth.login audit event",
              );
            }
          },
        },
      },
    },
  });

  return {
    emailConfirmation: mailer.delivers ? "required" : "off",

    // Fetch-style bridge between Fastify and the better-auth handler.
    async handle(request, reply) {
      // Never derive the URL from the client-controlled Host header.
      const url = new URL(request.url, config.betterAuthUrl);
      // The library's resend, verify and change-of-address routes are the
      // server's to call, never a caller's: one answer, that of an unknown
      // route, whatever the method, session or body, before the library
      // sees the request. Both the path as sent and as the library would
      // read it are checked.
      if (isClosedAuthPath(request.url) || isClosedAuthPath(url.pathname)) {
        return reply.callNotFound();
      }
      const headers = fromNodeHeaders(request.headers);
      // request.clientIp honours only trusted proxy hops and, with a valid
      // proxy secret, the frontend's forwarded address (client-address.ts);
      // a client-sent value of this header is replaced.
      headers.set(CLIENT_IP_HEADER, request.clientIp);
      const req = new Request(url.toString(), {
        method: request.method,
        headers,
        ...(request.body ? { body: JSON.stringify(request.body) } : {}),
      });
      const response = await auth.handler(req);
      reply.status(response.status);
      response.headers.forEach((value, key) => reply.header(key, value));
      return reply.send(response.body ? await response.text() : null);
    },

    async getSessionIdentity(headers) {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(headers),
      });
      if (!session) {
        return null;
      }
      let domainUser = await findUserByAuthUserId(db, session.user.id);
      if (!domainUser) {
        // Self-heal: the provisioning hook should have created the row, but
        // if it ever failed the session would otherwise be unusable forever.
        logger.warn(
          { authUserId: session.user.id },
          "domain user missing for valid session; provisioning as fallback",
        );
        domainUser = await provisionDomainUser(db, {
          authUserId: session.user.id,
          email: session.user.email,
          name: session.user.name,
        });
      }
      // A second line, not the mechanism (the address change writes both
      // rows in one transaction): a login record and a domain user that
      // disagree on the address are logged, by id only, and the domain
      // user's address is the one answered.
      if (domainUser.email !== session.user.email.toLowerCase()) {
        logger.warn(
          { authUserId: session.user.id, domainUserId: domainUser.id },
          "login record and domain user hold different addresses",
        );
      }
      const acceptLanguage = headers["accept-language"];
      return {
        authUserId: session.user.id,
        emailConfirmed: session.user.emailVerified === true,
        email: domainUser.email,
        domainUserId: domainUser.id,
        locale: resolveLocale([
          domainUser.locale,
          config.defaultLocale,
          localeFromAcceptLanguage(
            Array.isArray(acceptLanguage)
              ? acceptLanguage.join(",")
              : acceptLanguage,
          ),
        ]),
      };
    },

    async confirmEmail(token, headers) {
      // (1) The token's claims, not trusted yet.
      const claims = readConfirmationClaims(token);
      if (!claims) {
        return null;
      }
      // (2) The library answers a used link like a fresh one (its token is
      // stateless): an address confirmed already, or an account that no
      // longer has this address, gets the one failure. Nothing answered
      // depends on this read unless (3) succeeds, so a forged token learns
      // nothing from it.
      if (!(await isAuthUserUnconfirmed(db, claims.userId, claims.email))) {
        return null;
      }
      // (3) The library checks signature, expiry and account and sets the
      // flag. It gets no cookie, so it can touch no session.
      try {
        await auth.api.verifyEmail({
          query: { token },
          headers: new Headers(),
        });
      } catch (error) {
        if (error instanceof APIError) {
          return null;
        }
        throw error;
      }
      // (4) Whose browser pressed the button.
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(headers),
      });
      return {
        confirmedEmail: claims.email,
        session: !session
          ? "none"
          : session.user.id === claims.userId
            ? "same"
            : "other",
      };
    },

    async sendConfirmation(nodeHeaders) {
      const headers = fromNodeHeaders(nodeHeaders);
      const session = await auth.api.getSession({ headers });
      if (!session) {
        return "signed_out";
      }
      if (session.user.emailVerified === true) {
        return "already_confirmed";
      }
      // The session's own address: the library compares it with the
      // session's again and mails through the hook above.
      try {
        await auth.api.sendVerificationEmail({
          body: { email: session.user.email },
          headers,
        });
      } catch (error) {
        // Confirmed between the read above and the library's own.
        if (
          error instanceof APIError &&
          error.body?.code === "EMAIL_ALREADY_VERIFIED"
        ) {
          return "already_confirmed";
        }
        throw error;
      }
      return "sent";
    },
  };
}

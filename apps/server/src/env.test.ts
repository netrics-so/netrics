import { randomBytes } from "node:crypto";
import { inspect } from "node:util";

import { privateHostEntryError } from "@netrics/connector-runtime";
import { describe, expect, it } from "vitest";

import { ConfigError, loadConfig, loadMigrationConfig } from "./env.js";

const validEnv = {
  DATABASE_URL: "postgres://netrics:netrics@localhost:5432/netrics",
};

const productionUrls = {
  BETTER_AUTH_URL: "https://app.example.com",
  WEB_ORIGIN: "https://app.example.com",
};

describe("loadConfig", () => {
  it("configures the connector staging admission budget independently of raw storage", () => {
    expect(loadConfig({}).dataPolicy.maxConnectorStagingBytes).toBe(
      134_217_728,
    );
    for (const budget of [0, 2_097_152, null])
      expect(
        loadConfig({
          NETRICS_DATA_POLICY: JSON.stringify({
            maxWorkspaceBytes: 4096,
            maxConnectorStagingBytes: budget,
          }),
        }).dataPolicy,
      ).toMatchObject({
        maxWorkspaceBytes: 4096,
        maxConnectorStagingBytes: budget,
      });
    expect(() =>
      loadConfig({
        NETRICS_DATA_POLICY: JSON.stringify({ maxConnectorStagingBytes: -1 }),
      }),
    ).toThrow("NETRICS_DATA_POLICY");
  });

  it("configures caller page-session limits independently of aggregate query snapshots", () => {
    expect(loadConfig({}).dataPolicy.queryPageSessionsPerCaller).toBe(10);
    for (const limit of [0, 3, null])
      expect(
        loadConfig({
          NETRICS_DATA_POLICY: JSON.stringify({
            querySnapshotCount: 100,
            queryPageSessionsPerCaller: limit,
          }),
        }).dataPolicy,
      ).toMatchObject({
        querySnapshotCount: 100,
        queryPageSessionsPerCaller: limit,
      });
    for (const invalid of [-1, 0.5])
      expect(() =>
        loadConfig({
          NETRICS_DATA_POLICY: JSON.stringify({
            queryPageSessionsPerCaller: invalid,
          }),
        }),
      ).toThrow("NETRICS_DATA_POLICY");
  });

  it("allows self-hosters to raise or remove data and execution policy ceilings", () => {
    const config = loadConfig({
      NETRICS_DATA_POLICY: JSON.stringify({
        maxGenerationRows: 10000000,
        maxWorkspaceBytes: null,
        queryRows: null,
        queryOperations: null,
        queryTimeoutMs: null,
        syncPagesPerRun: null,
      }),
    });
    expect(config.dataPolicy).toMatchObject({
      maxGenerationRows: 10000000,
      maxWorkspaceBytes: null,
      queryRows: null,
      queryOperations: null,
      queryTimeoutMs: null,
      syncPagesPerRun: null,
    });
    for (const input of [
      '{"queryRows":-1}',
      '{"unknownLimit":1}',
      "invalid-json",
    ])
      expect(() => loadConfig({ NETRICS_DATA_POLICY: input })).toThrow(
        "NETRICS_DATA_POLICY",
      );
  });
  it("applies defaults", () => {
    const config = loadConfig({});
    expect(config.port).toBe(3001);
    expect(config.host).toBe("0.0.0.0");
    expect(config.logLevel).toBe("info");
    expect(config.role).toBe("api");
    expect(config.databaseUrl).toContain("localhost:5433");
    expect(config.databaseUrl).toContain("netrics_app");
    expect(config.databaseMigrationUrl).toBe(config.databaseUrl);
    expect(config.betterAuthUrl).toBe("http://localhost:3001");
    expect(config.webOrigin).toBe("http://localhost:3000");
    expect(config.betterAuthSecret.length).toBeGreaterThanOrEqual(32);
    expect(config.version).toBe("0.0.0-dev");
    expect(config.commit).toBe("dev");
  });

  it("turns on no preview connector unless listed (#378)", () => {
    expect([...loadConfig({}).previewConnectors]).toEqual([]);
    expect([
      ...loadConfig({ NETRICS_PREVIEW_CONNECTORS: "" }).previewConnectors,
    ]).toEqual([]);
    expect([...loadMigrationConfig({}).previewConnectors]).toEqual([]);
  });

  it("refuses IDs that are no connector of this release (#378)", () => {
    for (const value of ["apple-adz", "apple-ads,vercl"]) {
      for (const load of [loadConfig, loadMigrationConfig]) {
        expect(() => load({ NETRICS_PREVIEW_CONNECTORS: value })).toThrow(
          ConfigError,
        );
      }
    }
    expect(() =>
      loadConfig({ NETRICS_PREVIEW_CONNECTORS: "apple-adz" }),
    ).toThrow(
      /"apple-adz" is not a connector of this release \(preview connectors: railway, posthog, hetzner-cloud, http-check\)/,
    );
  });

  it("ignores finished connectors, so a preview's graduation never stops an instance (#378)", () => {
    for (const load of [loadConfig, loadMigrationConfig]) {
      const config = load({
        NETRICS_PREVIEW_CONNECTORS: "demo,apple-ads,demo",
      });
      expect([...config.previewConnectors]).toEqual([]);
      expect(config.previewConnectorsIgnored).toEqual(["demo", "apple-ads"]);
    }
    // Apple Ads left the previews (#378): a leftover opt-in still loads.
    for (const load of [loadConfig, loadMigrationConfig]) {
      const config = load({ NETRICS_PREVIEW_CONNECTORS: " apple-ads , " });
      expect([...config.previewConnectors]).toEqual([]);
      expect(config.previewConnectorsIgnored).toEqual(["apple-ads"]);
    }
    expect(loadConfig({}).previewConnectorsIgnored).toEqual([]);
  });

  it("turns on Railway, a preview of milestone 13.1, when listed (#870)", () => {
    for (const load of [loadConfig, loadMigrationConfig]) {
      const config = load({ NETRICS_PREVIEW_CONNECTORS: "railway" });
      expect([...config.previewConnectors]).toEqual(["railway"]);
      expect(config.previewConnectorsIgnored).toEqual([]);
    }
  });

  it("trusts private proxy hops by default", () => {
    expect(loadConfig({}).trustedProxies).toEqual([
      "loopback",
      "linklocal",
      "uniquelocal",
    ]);
  });

  it("reads trusted proxies as IPs and CIDR ranges, or none", () => {
    expect(
      loadConfig({
        NETRICS_TRUSTED_PROXIES: " 10.1.0.0/16, 192.0.2.4 ,fd12::/16",
      }).trustedProxies,
    ).toEqual(["10.1.0.0/16", "192.0.2.4", "fd12::/16"]);
    expect(
      loadConfig({ NETRICS_TRUSTED_PROXIES: "none" }).trustedProxies,
    ).toEqual([]);
  });

  it.each(["10.0.0.0/33", "example.com", "10.0.0.1/8/1", "any", "::1/129"])(
    "rejects the trusted proxy entry %s",
    (entry) => {
      expect(() => loadConfig({ NETRICS_TRUSTED_PROXIES: entry })).toThrow(
        /NETRICS_TRUSTED_PROXIES/,
      );
    },
  );

  it("rate-limits auth in production unless switched off", () => {
    expect(loadConfig({}).authRateLimit).toBe(false);
    expect(loadConfig({ NETRICS_AUTH_RATE_LIMIT: "on" }).authRateLimit).toBe(
      true,
    );
    const production = {
      ...validEnv,
      ...productionUrls,
      NODE_ENV: "production",
      BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
      APP_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    };
    expect(loadConfig(production).authRateLimit).toBe(true);
    expect(
      loadConfig({ ...production, NETRICS_AUTH_RATE_LIMIT: "off" })
        .authRateLimit,
    ).toBe(false);
  });

  it("reads version and commit from the environment", () => {
    const config = loadConfig({
      ...validEnv,
      APP_VERSION: "0.1.0",
      GIT_SHA: "abc1234",
    });
    expect(config.version).toBe("0.1.0");
    expect(config.commit).toBe("abc1234");
  });

  it("coerces PORT from a string", () => {
    const config = loadConfig({ ...validEnv, PORT: "4010" });
    expect(config.port).toBe(4010);
  });

  it("uses DATABASE_MIGRATION_URL when provided", () => {
    const config = loadConfig({
      ...validEnv,
      DATABASE_MIGRATION_URL:
        "postgres://netrics:netrics@localhost:5433/netrics",
    });
    expect(config.databaseMigrationUrl).toBe(
      "postgres://netrics:netrics@localhost:5433/netrics",
    );
    expect(config.databaseMigrationUrl).not.toBe(config.databaseUrl);
  });

  it("fails with a readable error when DATABASE_URL is invalid", () => {
    expect(() => loadConfig({ DATABASE_URL: "not-a-url" })).toThrowError(
      ConfigError,
    );
    try {
      loadConfig({ DATABASE_URL: "not-a-url" });
    } catch (error) {
      expect((error as Error).message).toContain("DATABASE_URL");
    }
  });

  it("rejects an invalid role", () => {
    expect(() =>
      loadConfig({ ...validEnv, NETRICS_ROLE: "wizard" }),
    ).toThrowError(/NETRICS_ROLE/);
  });

  it("requires BETTER_AUTH_SECRET in production", () => {
    expect(() =>
      loadConfig({ ...validEnv, NODE_ENV: "production" }),
    ).toThrowError(/BETTER_AUTH_SECRET/);
  });

  it("accepts a production BETTER_AUTH_SECRET of at least 32 chars", () => {
    const config = loadConfig({
      ...validEnv,
      ...productionUrls,
      NODE_ENV: "production",
      BETTER_AUTH_SECRET: "a".repeat(32),
      APP_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    });
    expect(config.betterAuthSecret).toBe("a".repeat(32));
  });

  it("requires APP_ENCRYPTION_KEY in production", () => {
    expect(() =>
      loadConfig({
        ...validEnv,
        NODE_ENV: "production",
        BETTER_AUTH_SECRET: "a".repeat(32),
      }),
    ).toThrowError(/APP_ENCRYPTION_KEY/);
  });

  it("requires APP_ENCRYPTION_KEY to be base64 of exactly 32 bytes", () => {
    const config = loadConfig({
      APP_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    });
    expect(Buffer.from(config.appEncryptionKey, "base64")).toHaveLength(32);

    expect(() =>
      loadConfig({ APP_ENCRYPTION_KEY: randomBytes(16).toString("base64") }),
    ).toThrowError(/APP_ENCRYPTION_KEY/);
    expect(() =>
      loadConfig({ APP_ENCRYPTION_KEY: "not base64!!!" }),
    ).toThrowError(/APP_ENCRYPTION_KEY/);
  });

  it("falls back to a documented insecure dev key outside production", () => {
    const config = loadConfig({});
    expect(Buffer.from(config.appEncryptionKey, "base64")).toHaveLength(32);
  });

  it("rejects a BETTER_AUTH_SECRET shorter than 32 chars", () => {
    expect(() =>
      loadConfig({ ...validEnv, BETTER_AUTH_SECRET: "too-short" }),
    ).toThrowError(/BETTER_AUTH_SECRET/);
  });

  it("reads BETTER_AUTH_URL and WEB_ORIGIN from the environment", () => {
    const config = loadConfig({
      ...validEnv,
      BETTER_AUTH_URL: "https://api.example.com",
      WEB_ORIGIN: "https://app.example.com",
    });
    expect(config.betterAuthUrl).toBe("https://api.example.com");
    expect(config.webOrigin).toBe("https://app.example.com");
  });

  it("applies worker/scheduler defaults", () => {
    const config = loadConfig({});
    expect(config.databaseSchedulerUrl).toContain("netrics_scheduler");
    expect(config.databaseSchedulerUrl).toContain("localhost:5433");
    expect(config.schedulerPollMs).toBe(5000);
    expect(config.workerPollMs).toBe(1000);
    expect(config.workerConcurrency).toBe(4);
  });

  it("requires DATABASE_SCHEDULER_URL in production for worker/scheduler roles", () => {
    const prod = {
      ...validEnv,
      ...productionUrls,
      NODE_ENV: "production",
      BETTER_AUTH_SECRET: "a".repeat(32),
      APP_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    };
    expect(() => loadConfig({ ...prod, NETRICS_ROLE: "worker" })).toThrowError(
      /DATABASE_SCHEDULER_URL/,
    );
    expect(() =>
      loadConfig({ ...prod, NETRICS_ROLE: "scheduler" }),
    ).toThrowError(/DATABASE_SCHEDULER_URL/);
    // The api role never opens a scheduler connection.
    expect(() => loadConfig({ ...prod, NETRICS_ROLE: "api" })).not.toThrow();
    const config = loadConfig({
      ...prod,
      NETRICS_ROLE: "worker",
      DATABASE_SCHEDULER_URL:
        "postgres://scheduler:secret@db.example.com/netrics",
    });
    expect(config.databaseSchedulerUrl).toContain("db.example.com");
  });
});

describe("privileged database escape hatch", () => {
  it("is off by default and can be enabled outside production", () => {
    expect(loadConfig({}).allowPrivilegedDb).toBe(false);
    expect(
      loadConfig({ NETRICS_ALLOW_PRIVILEGED_DB: "true" }).allowPrivilegedDb,
    ).toBe(true);
  });

  it("is refused in production", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        NETRICS_ALLOW_PRIVILEGED_DB: "true",
        BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
        APP_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
      }),
    ).toThrow(/NETRICS_ALLOW_PRIVILEGED_DB/);
  });
});

describe("loadMigrationConfig", () => {
  it("provisions development role passwords outside production", () => {
    const config = loadMigrationConfig({});
    expect(config.databaseMigrationUrl).toContain("netrics:netrics@");
    expect(config.rolePasswords).toEqual({
      netrics_app: "netrics_app",
      netrics_scheduler: "netrics_scheduler",
    });
  });

  it("needs no runtime secrets in production and leaves roles unprovisioned without passwords", () => {
    const config = loadMigrationConfig({
      NODE_ENV: "production",
      DATABASE_MIGRATION_URL: "postgres://owner:secret@db.example.com/netrics",
    });
    expect(config.rolePasswords).toEqual({
      netrics_app: undefined,
      netrics_scheduler: undefined,
    });
  });

  it("uses provided role passwords and rejects short ones in production", () => {
    const strong = randomBytes(24).toString("base64");
    expect(
      loadMigrationConfig({
        NODE_ENV: "production",
        NETRICS_APP_DB_PASSWORD: strong,
        NETRICS_SCHEDULER_DB_PASSWORD: strong,
      }).rolePasswords,
    ).toEqual({ netrics_app: strong, netrics_scheduler: strong });
    expect(() =>
      loadMigrationConfig({
        NODE_ENV: "production",
        NETRICS_APP_DB_PASSWORD: "short",
      }),
    ).toThrow(ConfigError);
  });
});

describe("production hardening", () => {
  const prod = {
    ...validEnv,
    NODE_ENV: "production",
    BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
    APP_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  };

  it("requires https BETTER_AUTH_URL and WEB_ORIGIN for the api", () => {
    expect(() => loadConfig(prod)).toThrowError(/BETTER_AUTH_URL/);
    expect(() =>
      loadConfig({
        ...prod,
        BETTER_AUTH_URL: "http://app.example.com",
        WEB_ORIGIN: "https://app.example.com",
      }),
    ).toThrowError(/BETTER_AUTH_URL must be set to an https/);
    const config = loadConfig({ ...prod, ...productionUrls });
    expect(config.betterAuthUrl).toBe("https://app.example.com");
    // Background roles serve no browser traffic.
    expect(() =>
      loadConfig({
        ...prod,
        NETRICS_ROLE: "scheduler",
        DATABASE_SCHEDULER_URL: "postgres://s:s@db.example.com/netrics",
      }),
    ).not.toThrow();
  });

  it("rejects the public development secrets", () => {
    const dev = loadConfig({});
    expect(() =>
      loadConfig({
        ...prod,
        ...productionUrls,
        BETTER_AUTH_SECRET: dev.betterAuthSecret,
      }),
    ).toThrowError(/BETTER_AUTH_SECRET is the public development value/);
    expect(() =>
      loadConfig({
        ...prod,
        ...productionUrls,
        APP_ENCRYPTION_KEY: dev.appEncryptionKey,
      }),
    ).toThrowError(/APP_ENCRYPTION_KEY is the public development value/);
  });

  it("configures SMTP only together with MAIL_FROM", () => {
    expect(loadConfig({}).smtp).toBeNull();
    expect(() =>
      loadConfig({ SMTP_URL: "smtps://u:p@smtp.example.com:465" }),
    ).toThrowError(/MAIL_FROM/);
    expect(() =>
      loadConfig({ SMTP_URL: "https://smtp.example.com", MAIL_FROM: "a@b.c" }),
    ).toThrowError(/SMTP_URL/);
    expect(
      loadConfig({
        SMTP_URL: "smtps://u:p@smtp.example.com:465",
        MAIL_FROM: "netrics <no-reply@example.com>",
      }).smtp,
    ).toEqual({
      url: "smtps://u:p@smtp.example.com:465",
      from: "netrics <no-reply@example.com>",
    });
  });
});

describe("empty values", () => {
  it("treat empty optional settings as unset (Compose ${VAR:-})", () => {
    const config = loadConfig({
      SMTP_URL: "",
      MAIL_FROM: "",
      NETRICS_SETUP_TOKEN: "",
      APP_ENCRYPTION_KEYS_PREVIOUS: "",
    });
    expect(config.smtp).toBeNull();
    expect(config.setupToken).toBeNull();
    expect(config.appEncryptionKeysPrevious).toEqual([]);
    expect(
      loadMigrationConfig({ NETRICS_APP_DB_PASSWORD: "" }).rolePasswords
        .netrics_app,
    ).toBe("netrics_app");
  });
});

describe("OAuth client configuration (ADR 0012)", () => {
  const clientId = "1234-abc.apps.googleusercontent.com";
  const clientSecret = "GOCSPX-super-secret-value";

  it("leaves Google unconfigured when neither variable is set", () => {
    expect(loadConfig({}).oauthClients.google).toBeNull();
    // Empty values count as unset (Compose `${VAR:-}`).
    expect(
      loadConfig({
        NETRICS_OAUTH_GOOGLE_CLIENT_ID: "",
        NETRICS_OAUTH_GOOGLE_CLIENT_SECRET: "",
      }).oauthClients.google,
    ).toBeNull();
  });

  it("configures Google when both variables are set", () => {
    const google = loadConfig({
      NETRICS_OAUTH_GOOGLE_CLIENT_ID: clientId,
      NETRICS_OAUTH_GOOGLE_CLIENT_SECRET: clientSecret,
    }).oauthClients.google;
    expect(google?.clientId).toBe(clientId);
    expect(google?.clientSecret.reveal()).toBe(clientSecret);
  });

  it.each([
    [
      { NETRICS_OAUTH_GOOGLE_CLIENT_ID: clientId },
      "NETRICS_OAUTH_GOOGLE_CLIENT_SECRET",
    ],
    [
      { NETRICS_OAUTH_GOOGLE_CLIENT_SECRET: clientSecret },
      "NETRICS_OAUTH_GOOGLE_CLIENT_ID",
    ],
  ])("refuses half a client and names the missing variable", (env, missing) => {
    let message = "";
    try {
      loadConfig(env);
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      message = (error as Error).message;
    }
    expect(message).toContain(`${missing}: ${missing} is required`);
    expect(message).not.toContain(clientId);
    expect(message).not.toContain(clientSecret);
  });

  it("never prints the client secret", () => {
    const config = loadConfig({
      NETRICS_OAUTH_GOOGLE_CLIENT_ID: clientId,
      NETRICS_OAUTH_GOOGLE_CLIENT_SECRET: clientSecret,
    });
    expect(JSON.stringify(config)).not.toContain(clientSecret);
    expect(String(config.oauthClients.google?.clientSecret)).toBe("[redacted]");
    expect(inspect(config, { depth: 10 })).not.toContain(clientSecret);
  });
});

describe("custom API private hosts (#801)", () => {
  it("reads private hosts for custom APIs and defaults to none", () => {
    expect(loadConfig({}).customApiPrivateHosts).toEqual([]);
    expect(
      loadConfig({
        NETRICS_CUSTOM_API_PRIVATE_HOSTS: " intranet.example,10.20.0.0/16 ",
      }).customApiPrivateHosts,
    ).toEqual(["intranet.example", "10.20.0.0/16"]);
    expect(
      loadConfig({
        NETRICS_CUSTOM_API_PRIVATE_HOSTS: "Intranet.Example,,*.corp.example",
      }).customApiPrivateHosts,
    ).toEqual(["intranet.example", "*.corp.example"]);
  });

  it.each(["*", "0.0.0.0/0", "::/0", "http://intranet"])(
    "refuses the private host entry %s",
    (entry) => {
      expect(() =>
        loadConfig({ NETRICS_CUSTOM_API_PRIVATE_HOSTS: entry }),
      ).toThrow(ConfigError);
      expect(() =>
        loadConfig({ NETRICS_CUSTOM_API_PRIVATE_HOSTS: entry }),
      ).toThrow(
        `NETRICS_CUSTOM_API_PRIVATE_HOSTS: ${privateHostEntryError(1)}`,
      );
    },
  );
});

describe("connector private hosts (#892)", () => {
  it("reads private hosts for configured-host connectors and defaults to none", () => {
    // Unset, as on the hosted service: no private host for any connector.
    expect(loadConfig({}).connectorPrivateHosts).toEqual([]);
    expect(
      loadConfig({ NETRICS_CONNECTOR_PRIVATE_HOSTS: "" }).connectorPrivateHosts,
    ).toEqual([]);
    const config = loadConfig({
      NETRICS_CONNECTOR_PRIVATE_HOSTS:
        " PostHog.Internal.Example,,10.20.0.0/16 ",
    });
    expect(config.connectorPrivateHosts).toEqual([
      "posthog.internal.example",
      "10.20.0.0/16",
    ]);
    // Separate from the custom API list, in both directions.
    expect(config.customApiPrivateHosts).toEqual([]);
    expect(
      loadConfig({ NETRICS_CUSTOM_API_PRIVATE_HOSTS: "intranet.example" })
        .connectorPrivateHosts,
    ).toEqual([]);
  });

  it.each([
    "*",
    "0.0.0.0/0",
    "https://posthog.internal",
    "posthog.internal:8443",
  ])("refuses the private host entry %s", (entry) => {
    expect(() =>
      loadConfig({ NETRICS_CONNECTOR_PRIVATE_HOSTS: entry }),
    ).toThrow(`NETRICS_CONNECTOR_PRIVATE_HOSTS: ${privateHostEntryError(1)}`);
  });

  it("names the variable and position of a refused entry, never its value (#892 review)", () => {
    const pasted = "https://user:hunter2-secret@posthog.internal.example/";
    for (const name of [
      "NETRICS_CONNECTOR_PRIVATE_HOSTS",
      "NETRICS_CUSTOM_API_PRIVATE_HOSTS",
    ]) {
      let message = "";
      try {
        loadConfig({ [name]: `posthog.internal.example,${pasted}` });
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigError);
        message = (error as Error).message;
      }
      expect(message).toContain(`${name}: ${privateHostEntryError(2)}`);
      expect(message).not.toContain("hunter2");
      expect(message).not.toContain("posthog.internal.example");
    }
  });
});

describe("custom API limits (#803)", () => {
  it("gives the worker and migrate the same refresh minimum as the api (#962)", () => {
    const env = {
      NETRICS_ROLE: "worker",
      NETRICS_CUSTOM_API_MIN_REFRESH_MINUTES: "45",
    };
    expect(loadConfig(env).customApi.minRefreshMinutes).toBe(45);
    expect(loadMigrationConfig(env).customApiMinRefreshMinutes).toBe(45);
    expect(loadMigrationConfig({}).customApiMinRefreshMinutes).toBe(15);
    expect(() =>
      loadMigrationConfig({ NETRICS_CUSTOM_API_MIN_REFRESH_MINUTES: "0" }),
    ).toThrow(/NETRICS_CUSTOM_API_MIN_REFRESH_MINUTES/);
  });

  it("reads the custom API limits with defaults and refuses NETRICS_CUSTOM_API_MAX_STREAMS=21", () => {
    expect(loadConfig({}).customApi).toEqual({
      maxDefinitions: 50,
      maxStreams: 20,
      maxConnections: 100,
      minRefreshMinutes: 15,
    });
    expect(
      loadConfig({
        NETRICS_CUSTOM_API_MAX_DEFINITIONS: "5",
        NETRICS_CUSTOM_API_MAX_STREAMS: "3",
        NETRICS_CUSTOM_API_MAX_CONNECTIONS: "7",
        NETRICS_CUSTOM_API_MIN_REFRESH_MINUTES: "60",
      }).customApi,
    ).toEqual({
      maxDefinitions: 5,
      maxStreams: 3,
      maxConnections: 7,
      minRefreshMinutes: 60,
    });
    expect(() => loadConfig({ NETRICS_CUSTOM_API_MAX_STREAMS: "21" })).toThrow(
      /NETRICS_CUSTOM_API_MAX_STREAMS/,
    );
    expect(() =>
      loadConfig({ NETRICS_CUSTOM_API_MAX_DEFINITIONS: "0" }),
    ).toThrow(/NETRICS_CUSTOM_API_MAX_DEFINITIONS/);
    expect(() =>
      loadConfig({ NETRICS_CUSTOM_API_MAX_CONNECTIONS: "0" }),
    ).toThrow(/NETRICS_CUSTOM_API_MAX_CONNECTIONS/);
    expect(() =>
      loadConfig({ NETRICS_CUSTOM_API_MIN_REFRESH_MINUTES: "1441" }),
    ).toThrow(/NETRICS_CUSTOM_API_MIN_REFRESH_MINUTES/);
  });
});

describe("custom API image quota (#809)", () => {
  it("defaults to 500 images and 200 MiB per workspace", () => {
    expect(loadConfig({}).customApiImageQuota).toEqual({
      maxCount: 500,
      maxBytes: 200 * 1_048_576,
    });
  });

  it("reads the quota from the environment, apart from uploads", () => {
    const config = loadConfig({
      NETRICS_CUSTOM_API_IMAGE_QUOTA_COUNT: "20",
      NETRICS_CUSTOM_API_IMAGE_QUOTA_MIB: "8",
    });
    expect(config.customApiImageQuota).toEqual({
      maxCount: 20,
      maxBytes: 8 * 1_048_576,
    });
    expect(config.imageQuota).toEqual({
      maxCount: 100,
      maxBytes: 50 * 1_048_576,
    });
  });

  it("refuses a quota that is not a whole, non-negative number", () => {
    for (const value of ["-1", "1.5", "lots"]) {
      expect(() =>
        loadConfig({ NETRICS_CUSTOM_API_IMAGE_QUOTA_MIB: value }),
      ).toThrow(ConfigError);
    }
  });
});

describe("image quota (#217)", () => {
  it("defaults to 100 images and 50 MiB per workspace", () => {
    expect(loadConfig({}).imageQuota).toEqual({
      maxCount: 100,
      maxBytes: 50 * 1_048_576,
    });
  });

  it("reads the quota from the environment at runtime", () => {
    expect(
      loadConfig({
        NETRICS_IMAGE_QUOTA_COUNT: "250",
        NETRICS_IMAGE_QUOTA_MIB: "200",
      }).imageQuota,
    ).toEqual({ maxCount: 250, maxBytes: 200 * 1_048_576 });
  });

  it("refuses a quota that is not a whole, non-negative number", () => {
    for (const value of ["-1", "1.5", "lots"]) {
      expect(() => loadConfig({ NETRICS_IMAGE_QUOTA_COUNT: value })).toThrow(
        ConfigError,
      );
    }
  });
});

describe("terms and privacy addresses (milestone 18)", () => {
  const terms = "https://example.org/legal/terms-2026-12";
  const privacy = "https://example.org/legal/privacy-2026-12";

  it("both values set parse", () => {
    expect(
      loadConfig({ NETRICS_TERMS_URL: terms, NETRICS_PRIVACY_URL: privacy })
        .terms,
    ).toEqual({ termsUrl: terms, privacyUrl: privacy });
    expect(loadConfig({}).terms).toBeNull();
    // An empty value counts as unset, like every other value.
    expect(
      loadConfig({ NETRICS_TERMS_URL: "", NETRICS_PRIVACY_URL: "" }).terms,
    ).toBeNull();
  });

  it("one without the other fails and the message names both", () => {
    for (const env of [
      { NETRICS_TERMS_URL: terms },
      { NETRICS_PRIVACY_URL: privacy },
      { NETRICS_TERMS_URL: terms, NETRICS_PRIVACY_URL: "" },
    ]) {
      let message = "";
      try {
        loadConfig(env);
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigError);
        message = (error as Error).message;
      }
      expect(message).toContain("NETRICS_TERMS_URL");
      expect(message).toContain("NETRICS_PRIVACY_URL");
      // Names the variables, never the value.
      expect(message).not.toContain("example.org");
    }
  });

  it("an http address fails", () => {
    for (const [key, other] of [
      ["NETRICS_TERMS_URL", { NETRICS_PRIVACY_URL: privacy }],
      ["NETRICS_PRIVACY_URL", { NETRICS_TERMS_URL: terms }],
    ] as const) {
      expect(() =>
        loadConfig({ ...other, [key]: "http://example.org/legal" }),
      ).toThrowError(new RegExp(`${key} must be an https:// address`));
    }
  });

  it("an address with a space, a non-ASCII character, or over 2,048 characters fails", () => {
    for (const value of [
      "https://example.org/legal terms",
      "https://example.org/legal\tterms",
      "https://example.org/datenschutzerklärung",
      ` ${terms}`,
      `https://example.org/${"a".repeat(2048)}`,
      "not an address",
    ]) {
      expect(() =>
        loadConfig({ NETRICS_TERMS_URL: value, NETRICS_PRIVACY_URL: privacy }),
      ).toThrowError(/NETRICS_TERMS_URL/);
    }
    expect(
      loadConfig({
        NETRICS_TERMS_URL: `https://example.org/${"a".repeat(2048 - 20)}`,
        NETRICS_PRIVACY_URL: privacy,
      }).terms?.termsUrl,
    ).toHaveLength(2048);
  });
});

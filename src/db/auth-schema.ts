import { boolean, index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Tables du cœur de Better Auth (user, session, account, verification).
// À garder alignées sur `pnpm dlx @better-auth/cli generate` lors des montées de version
// (les colonnes propres à WattsUp de `user` sont à reporter).

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
  // Hors Better Auth (SPEC §5) : administrateur de l'instance, désigné par migration et
  // jamais modifiable depuis l'interface ; compte désactivé par l'administrateur.
  isAdmin: boolean("is_admin").default(false).notNull(),
  disabledAt: timestamp("disabled_at", { withTimezone: true }),
  /** Compte coupé « en veille » : comme désactivé, mais la prochaine connexion le réactive. */
  sleeping: boolean("sleeping").default(false).notNull(),
  /** Dernière visite de l'interface (à l'heure près) ; null tant qu'aucune n'est connue. */
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  /** Thème de l'interface (T43) : clair par défaut, sombre ou celui de l'appareil. */
  theme: text("theme", { enum: ["light", "dark", "auto"] })
    .default("light")
    .notNull(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_userId_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index("account_userId_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

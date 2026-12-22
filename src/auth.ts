import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Discord from "next-auth/providers/discord";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { drizzle } from "drizzle-orm/postgres-js";
import { pgTable, text, timestamp, uuid, integer } from "drizzle-orm/pg-core";
import { remote, q, demo } from "@/lib/db";
import { cookies } from "next/headers";
const ref = () => uuid("userId").notNull();
const date = (n: string) => timestamp(n, { withTimezone: true });
export const { handlers, auth, signIn, signOut } = NextAuth({
  // Discord includes the RFC 9207 issuer in its OAuth callback.
  providers: [Google, Discord({ issuer: "https://discord.com" })],
  adapter: remote
    ? DrizzleAdapter(drizzle(remote), {
        usersTable: pgTable("users", {
          id: uuid("id").primaryKey().defaultRandom(),
          name: text("name"),
          email: text("email"),
          emailVerified: date("emailVerified"),
          image: text("image"),
        }),
        sessionsTable: pgTable("sessions", {
          sessionToken: text("sessionToken").primaryKey(),
          userId: ref(),
          expires: date("expires").notNull(),
        }),
        accountsTable: pgTable("accounts", {
          userId: ref(),
          type: text("type")
            .notNull()
            .$type<import("next-auth/adapters").AdapterAccountType>(),
          provider: text("provider").notNull(),
          providerAccountId: text("providerAccountId").notNull(),
          access_token: text("access_token"),
          refresh_token: text("refresh_token"),
          expires_at: integer("expires_at"),
          token_type: text("token_type"),
          scope: text("scope"),
          id_token: text("id_token"),
          session_state: text("session_state"),
        }),
      })
    : undefined,
  session: { strategy: "database" },
  callbacks: {
    session({ session, user }) {
      session.user.id = user.id;
      return session;
    },
  },
});
export async function viewer() {
  const id = demo
    ? (
        await q(
          'select "userId" from sessions where "sessionToken"=$1 and expires>now()',
          (await cookies()).get("local")?.value || "",
        )
      )[0]?.userId
    : (await auth())?.user?.id;
  return id
    ? (
        await q(
          "select id,username,role,created_at from users where id=$1 and not is_deleted",
          id,
        )
      )[0]
    : undefined;
}

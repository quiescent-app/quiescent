import { eq, getTableColumns, sql } from "drizzle-orm";

import { database } from "../db/client.js";
import { readerResources } from "../schema/readerResource.schema.js";
import { users, type User } from "../schema/user.schema.js";

export class UserModel {
  async create(input: { email: string; password: string }): Promise<User> {
    const [user] = await database
      .insert(users)
      .values({ email: input.email, password: input.password })
      .returning();

    if (!user) throw new Error("User insert did not return a record");
    return user;
  }

  async createWithArticle(
    input: { email: string; password: string },
    article: { title: string; url: string; sourceDomain: string; content: string },
  ): Promise<User> {
    // Keep both inserts in one PostgreSQL statement for the Neon HTTP driver.
    const newUser = database.$with("new_user", getTableColumns(users)).as(
      database.insert(users).values({ email: input.email, password: input.password }).returning().getSQL(),
    );
    const seedArticle = database.$with("seed_article", {}).as(sql`
      INSERT INTO ${readerResources} (user_id, source_type, url, title, content, source_domain, created_at, updated_at)
      SELECT ${newUser.id}, 'url', ${article.url}, ${article.title}, ${article.content}, ${article.sourceDomain},
        ${newUser.createdAt}, ${newUser.createdAt}
      FROM ${newUser}
    `);
    const [user] = await database.with(newUser, seedArticle).select().from(newUser);

    if (!user) throw new Error("User insert did not return a record");
    return user;
  }

  async findByEmail(email: string): Promise<User | null> {
    const [user] = await database
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    return user ?? null;
  }

  async findById(id: string): Promise<User | null> {
    const [user] = await database
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    return user ?? null;
  }

  async updateDisplayName(id: string, displayName: string): Promise<User | null> {
    const [user] = await database
      .update(users)
      .set({ displayName, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();

    return user ?? null;
  }
}

export const userModel = new UserModel();

import * as schema from "./schema";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";

// Define o tipo do banco de dados para o TypeScript não reclamar
export type Db = NeonHttpDatabase<typeof schema>;

let dbInstance: Db | null = null;

export function getDb(): Db {
  if (dbInstance) {
    return dbInstance;
  }

  const connectionString = process.env.DATABASE_URL;

  if (!connectionString || connectionString.trim() === "") {
    throw new Error(
      "DATABASE_URL is not set. Add it to .env.local for local builds and to Vercel Environment Variables for production."
    );
  }

  // 👇 A CORREÇÃO DO ERRO ESTÁ AQUI: Os <boolean, boolean>
  const client = neon<boolean, boolean>(connectionString);
  
  // Cria a instância do Drizzle
  dbInstance = drizzle(client, { schema, logger: true }) as Db;
  
  return dbInstance;
}
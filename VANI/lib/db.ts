import { prisma } from "./prisma";



export async function query<T>(sql: string, ...params: unknown[]): Promise<T[]> {
  return prisma.$queryRawUnsafe<T[]>(sql, ...params);
}

export async function queryOne<T>(sql: string, ...params: unknown[]): Promise<T | null> {
  const rows = await prisma.$queryRawUnsafe<T[]>(sql, ...params);
  return rows[0] ?? null;
}

export async function execute(sql: string, ...params: unknown[]): Promise<void> {
  await prisma.$executeRawUnsafe(sql, ...params);
}

/** The only thing the repositories know about the database engine. */
export type SqlValue = string | number | null;

export interface SqlDriver {
  execute(sql: string, params?: SqlValue[]): Promise<{ lastInsertId?: number; rowsAffected: number }>;
  select<T = Record<string, SqlValue>>(sql: string, params?: SqlValue[]): Promise<T[]>;
}

type Cursor = SqlStorageCursor<Record<string, SqlStorageValue>>

/**
 * SQL that keeps count of the rows it writes. Cloudflare's free day allows
 * 100,000 rows written, counted per statement (index entries and deletes too),
 * so the meter is told what the statements report rather than an estimate.
 */
export class Ledger {
  private cursors: Cursor[] = []

  constructor(private readonly sql: SqlStorage) {}

  exec<T extends Record<string, SqlStorageValue>>(query: string, ...bindings: SqlStorageValue[]) {
    const cursor = this.sql.exec<T>(query, ...bindings)
    this.cursors.push(cursor as unknown as Cursor)
    return cursor
  }

  /** Rows written since the last call. Writing statements are read to the end where they run. */
  written() {
    let rows = 0
    for (const cursor of this.cursors) rows += cursor.rowsWritten
    this.cursors = []
    return rows
  }
}

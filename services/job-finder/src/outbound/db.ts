import type { QueryResult, QueryResultRow } from 'pg';
// @ts-ignore: the existing database layer is untyped CommonJS
import base from '../db/index.js';

/** Typed doorway onto the app's existing pg pool. */
const db = {
  query<T extends QueryResultRow = any>(text: string, params?: unknown[]): Promise<QueryResult<T>> {
    return (base as any).query(text, params);
  }
};
export default db;

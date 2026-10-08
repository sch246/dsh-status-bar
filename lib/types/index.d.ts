/** Host model/usage projections and the local token-only usage ledger API. */
import type { Context } from '@deepseek-ai/cordis';
export declare const name = "@bananiceee/dsh-status-bar";
export declare const inject: string[];
/**
 * Register durable model/usage projections and the local usage chart API.
 * @param ctx - plugin context owning registrations and ledger notifications.
 */
export declare function apply(ctx: Context): void;

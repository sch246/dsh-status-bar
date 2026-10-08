/**
 * dsh-status-bar client entry: installs the bar's stylesheet and locale, then
 * registers three surfaces —
 *  1. `conversation.composer.dock` activity/usage entries: lifecycle-owned
 *     replacement of the shipped statistics (restored on unload).
 *  2. `conversation.input.right`: the quick-toggle gear menu.
 *  3. `settings.section`: the management page.
 */
import type { Context } from '@deepseek-ai/cordis';
/** Client services required by this plugin. */
export declare const inject: string[];
/** Register the bar, the quick menu, and the management page. */
export declare function apply(ctx: Context): void;

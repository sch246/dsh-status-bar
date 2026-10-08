/**
 * The status bar itself: a composer-dock entry that shadows the shipped
 * `activity` cell (lower priority) and renders the configurable
 * segment line. Unloading the plugin restores the built-in stats line.
 *
 * Layout mirrors the shipped row: block, centered, 12/20 tertiary text,
 * bounded to the composer input card's width, with the ellipsis + delayed
 * hover tooltip as the narrow-column fallback. With `wrap` enabled the bar
 * becomes a flex-wrap line that reflows inside that same width and never
 * truncates — it never runs past the input box's edges in either mode.
 */
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots';
import type { JobsSnapshot } from '@deepseek-ai/dsh-api-job-controller/client';
import { NS } from './locales.ts';
import './projections.ts';
/** Full props for the composer-dock entry (owner InputZone + standard kit + locale). */
export type StatusBarDockEntryProps = PropsRuntime<'conversation.composer.dock'> & PropsLocale<typeof NS> & InjectFace<StatusBarInjected>;
/** Native jobs mirror and lifecycle-owned roster watch. */
export interface StatusBarInjected {
    hooks: {
        jobs: {
            getSnapshot(): JobsSnapshot;
            subscribe(listener: () => void): () => void;
        };
    };
    watchRows: (sessionId: StatusBarDockEntryProps['sessionId']) => () => void;
}
export declare const StatusBarDockEntry: import("react").MemoExoticComponent<(props: StatusBarDockEntryProps) => import("react").JSX.Element | null>;

import { ALERTS, type ScamAlert } from '../content/alerts';
import { isOn, PREVIEW } from '../config';
import { hasServer, supabase } from '../lib/supabase';
import { SOURCES, type SourceId } from '../content/sources';
import { setState } from './store';
import type { State } from './types';

const isLive = (alert: ScamAlert): boolean => alert.writtenBy !== null && alert.published !== null;

/** Newest first. Only alerts a named person wrote, unless this is a preview. */
export const liveAlerts = (state: Pick<State, 'alerts'>): ScamAlert[] => {
  if (!isOn('scamAlerts')) return [];
  const all = [...state.alerts, ...ALERTS.filter((alert) => !state.alerts.some((a) => a.id === alert.id))];
  return all
    .filter((alert) => PREVIEW || isLive(alert))
    .sort((a, b) => (b.published ?? '').localeCompare(a.published ?? ''));
};

interface AlertRow {
  id: string;
  title: string;
  happening: string;
  spot: string[];
  todo: string[];
  source: string;
  source_date: string;
  written_by: string;
  published: string;
}

/** Quietly keeps the last alerts when there's no internet. */
export const refreshAlerts = async (): Promise<void> => {
  if (!hasServer() || !isOn('scamAlerts')) return;
  const { data } = await supabase()
    .from('scam_alerts')
    .select('id, title, happening, spot, todo, source, source_date, written_by, published')
    .order('published', { ascending: false })
    .limit(10);
  if (!data) return;
  setState({
    alerts: (data as AlertRow[])
      .filter((row) => row.source in SOURCES)
      .map((row) => ({
        id: row.id,
        title: row.title,
        happening: row.happening,
        spot: row.spot,
        todo: row.todo,
        source: row.source as SourceId,
        sourceDate: row.source_date,
        writtenBy: row.written_by,
        published: row.published,
      })),
  });
};
